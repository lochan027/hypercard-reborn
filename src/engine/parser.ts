import { type Result, ok, err } from './result';
import type { EngineError } from './result';
import type { Token, TokenKind } from './tokenizer';
import type {
  Expr,
  Stmt,
  Container,
  HandlerDecl,
  PutStmt,
  GetStmt,
  IfStmt,
  RepeatStmt,
  GoToCardStmt,
  GoToNextStmt,
  GoPrevStmt,
  AnswerStmt,
  AskStmt,
  WaitStmt,
  VisibilityStmt,
  RandomExpr,
  CardCountExpr,
  NumberLit,
  StringLit,
  VarRef,
  FieldRef,
  ButtonRef,
  BinOp,
} from './ast';

class Parser {
  tokens: Token[];
  pos: number;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
    this.pos = 0;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private advance(): Token {
    const token = this.tokens[this.pos];
    this.pos++;
    return token;
  }

  private check(kind: TokenKind): boolean {
    return this.peek().kind === kind;
  }

  /** First sentence of an error: says what the parser met, in plain words. */
  private describe(token: Token): string {
    if (token.kind === 'NEWLINE') return 'The line ended too soon.';
    if (token.kind === 'EOF') return 'The script ended too soon.';
    const shown = token.kind === 'STRING' ? `"${token.value}"` : token.value;
    return `I didn't understand '${shown}'.`;
  }

  /** Text of the token just before the current one, for use as error context. */
  private prevContext(): string {
    const prev = this.pos > 0 ? this.tokens[this.pos - 1] : undefined;
    if (!prev || prev.kind === 'NEWLINE') return 'the previous line';
    return prev.kind === 'STRING' ? `"${prev.value}"` : prev.value;
  }

  /**
   * Build the standard "unexpected token" error:
   * `I didn't understand 'x'. After 'context', expect 'a', 'b' or 'c'.`
   * Options are quoted, except descriptions that start with "a " or "an "
   * (for example "a number"), which are shown as written.
   */
  private unexpected(token: Token, context: string, options: string[]): Result<never, EngineError> {
    const shown = options.map((o) => (/^an? /.test(o) ? o : `'${o}'`));
    let list: string;
    if (shown.length <= 1) list = shown.join('');
    else list = `${shown.slice(0, -1).join(', ')} or ${shown[shown.length - 1]}`;
    return err(`${this.describe(token)} After '${context}', expect ${list}.`, token.line);
  }

  /** Used only where the kind is guaranteed (first token of a statement). */
  private expect(kind: TokenKind): Result<Token, EngineError> {
    const token = this.peek();
    if (token.kind === kind) {
      this.advance();
      return ok(token);
    }
    return err(`${this.describe(token)} I expected a different word here.`, token.line);
  }

  /** Accept NEWLINE or EOF — scripts need not end with a trailing newline. */
  private expectNewlineOrEof(): Result<Token, EngineError> {
    const token = this.peek();
    if (token.kind === 'NEWLINE' || token.kind === 'EOF') {
      if (token.kind === 'NEWLINE') this.advance();
      return ok(token);
    }
    return this.unexpected(token, this.prevContext(), ['a new line']);
  }

  private skipNewlines(): void {
    while (this.check('NEWLINE')) {
      this.advance();
    }
  }

  parseProgram(): Result<HandlerDecl[], EngineError> {
    const handlers: HandlerDecl[] = [];
    this.skipNewlines();

    while (!this.check('EOF')) {
      const result = this.parseHandler();
      if (!result.ok) return result;
      handlers.push(result.value);
      this.skipNewlines();
    }

    return ok(handlers);
  }

  parseHandler(): Result<HandlerDecl, EngineError> {
    const onToken = this.peek();
    if (onToken.kind !== 'ON') {
      return this.unexpected(onToken, 'the start of a handler', ['on']);
    }
    this.advance();
    const line = onToken.line;

    const nameToken = this.peek();
    if (nameToken.kind !== 'IDENT') {
      return this.unexpected(nameToken, 'on', ['a handler name']);
    }
    this.advance();
    const name = nameToken.value;

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    const body: Stmt[] = [];
    this.skipNewlines();

    while (!this.check('END') && !this.check('EOF')) {
      const stmt = this.parseStmt();
      if (!stmt.ok) return stmt;
      body.push(stmt.value);
      this.skipNewlines();
    }

    const endToken = this.peek();
    if (endToken.kind !== 'END') {
      return this.unexpected(endToken, `on ${name}`, [`end ${name}`]);
    }
    this.advance();

    const endName = this.peek();
    if (endName.kind !== 'IDENT') {
      return this.unexpected(endName, 'end', [name]);
    }
    this.advance();

    if (endName.value !== name) {
      return this.unexpected(endName, 'end', [name]);
    }

    const endNl = this.expectNewlineOrEof();
    if (!endNl.ok) return endNl;

    const handler: HandlerDecl = { kind: 'HandlerDecl', name, body, line };
    return ok(handler);
  }

  parseStmt(): Result<Stmt, EngineError> {
    this.skipNewlines();
    const token = this.peek();

    switch (token.kind) {
      case 'PUT':
        return this.parsePut();
      case 'GET':
        return this.parseGet();
      case 'IF':
        return this.parseIf();
      case 'REPEAT':
        return this.parseRepeat();
      case 'GO':
        return this.parseGo();
      case 'ANSWER':
        return this.parseAnswer();
      case 'ASK':
        return this.parseAskAgent();
      case 'WAIT':
        return this.parseWait();
      case 'SHOW':
      case 'HIDE':
        return this.parseVisibility();
      default:
        return this.unexpected(token, this.prevContext(), ['put', 'get', 'if', 'repeat', 'go', 'answer', 'ask', 'wait', 'show', 'hide']);
    }
  }

  private parsePut(): Result<PutStmt, EngineError> {
    const putToken = this.expect('PUT');
    if (!putToken.ok) return putToken;
    const line = putToken.value.line;

    const expr = this.parseExpr();
    if (!expr.ok) return expr;

    const intoToken = this.peek();
    if (intoToken.kind !== 'INTO') {
      return this.unexpected(intoToken, 'put <value>', ['into']);
    }
    this.advance();

    const container = this.parseContainer();
    if (!container.ok) return container;

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    return ok<PutStmt>({ kind: 'PutStmt', expr: expr.value, container: container.value, line });
  }

  private parseAskAgent(): Result<AskStmt, EngineError> {
    const askToken = this.expect('ASK');
    if (!askToken.ok) return askToken;
    const line = askToken.value.line;

    const agentToken = this.peek();
    if (agentToken.kind !== 'AGENT') {
      return this.unexpected(agentToken, 'ask', ['agent']);
    }
    this.advance();

    const expr = this.parseExpr();
    if (!expr.ok) return expr;

    const intoToken = this.peek();
    if (intoToken.kind !== 'INTO') {
      return this.unexpected(intoToken, 'ask agent <prompt>', ['into']);
    }
    this.advance();

    const container = this.parseContainer();
    if (!container.ok) return container;

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    return ok<AskStmt>({ kind: 'AskStmt', expr: expr.value, container: container.value, line });
  }

  private parseWait(): Result<WaitStmt, EngineError> {
    const waitToken = this.expect('WAIT');
    if (!waitToken.ok) return waitToken;
    const line = waitToken.value.line;

    const seconds = this.parseExpr();
    if (!seconds.ok) return seconds;

    const unitToken = this.peek();
    const unit = unitToken.value.toLowerCase();
    if (unitToken.kind !== 'IDENT' || (unit !== 'second' && unit !== 'seconds')) {
      return this.unexpected(unitToken, 'wait <value>', ['seconds']);
    }
    this.advance();

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    return ok<WaitStmt>({ kind: 'WaitStmt', seconds: seconds.value, line });
  }

  private parseVisibility(): Result<VisibilityStmt, EngineError> {
    const verbToken = this.advance(); // SHOW or HIDE, guaranteed by parseStmt
    const line = verbToken.line;
    const verb = verbToken.kind === 'SHOW' ? 'show' : 'hide';

    const kindToken = this.peek();
    if (kindToken.kind !== 'BUTTON' && kindToken.kind !== 'FIELD') {
      return this.unexpected(kindToken, verb, ['button', 'field']);
    }
    this.advance();
    const kindWord = kindToken.kind === 'BUTTON' ? 'button' : 'field';

    const nameToken = this.peek();
    if (nameToken.kind !== 'STRING') {
      return this.unexpected(nameToken, `${verb} ${kindWord}`, ['a name in quotes']);
    }
    this.advance();

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    const target: ButtonRef | FieldRef =
      kindToken.kind === 'BUTTON'
        ? { kind: 'ButtonRef', name: nameToken.value }
        : { kind: 'FieldRef', name: nameToken.value };

    return ok<VisibilityStmt>({ kind: 'VisibilityStmt', visible: verb === 'show', target, line });
  }

  private parseGet(): Result<GetStmt, EngineError> {
    const getToken = this.expect('GET');
    if (!getToken.ok) return getToken;
    const line = getToken.value.line;

    const expr = this.parseExpr();
    if (!expr.ok) return expr;

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    return ok<GetStmt>({ kind: 'GetStmt', expr: expr.value, line });
  }

  private parseIf(): Result<IfStmt, EngineError> {
    const ifToken = this.expect('IF');
    if (!ifToken.ok) return ifToken;
    const line = ifToken.value.line;

    const cond = this.parseExpr();
    if (!cond.ok) return cond;

    const thenToken = this.peek();
    if (thenToken.kind !== 'THEN') {
      return this.unexpected(thenToken, 'if <condition>', ['then']);
    }
    this.advance();

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    this.skipNewlines();

    const thenBody: Stmt[] = [];
    while (!this.check('ELSE') && !this.check('END') && !this.check('EOF')) {
      const stmt = this.parseStmt();
      if (!stmt.ok) return stmt;
      thenBody.push(stmt.value);
      this.skipNewlines();
    }

    const elseBody: Stmt[] = [];
    if (this.check('ELSE')) {
      this.advance(); // consume ELSE
      const elseNl = this.expectNewlineOrEof();
      if (!elseNl.ok) return elseNl;
      this.skipNewlines();

      while (!this.check('END') && !this.check('EOF')) {
        const stmt = this.parseStmt();
        if (!stmt.ok) return stmt;
        elseBody.push(stmt.value);
        this.skipNewlines();
      }
    }

    const endIfToken = this.peek();
    if (endIfToken.kind !== 'END') {
      return this.unexpected(endIfToken, 'if', ['end if']);
    }
    this.advance();

    const ifIdent = this.peek();
    if (ifIdent.kind !== 'IF') {
      return this.unexpected(ifIdent, 'end', ['if']);
    }
    this.advance();

    const endNl = this.expectNewlineOrEof();
    if (!endNl.ok) return endNl;

    return ok<IfStmt>({ kind: 'IfStmt', cond: cond.value, then: thenBody, else_: elseBody, line });
  }

  private parseRepeat(): Result<RepeatStmt, EngineError> {
    const repeatToken = this.expect('REPEAT');
    if (!repeatToken.ok) return repeatToken;
    const line = repeatToken.value.line;

    const count = this.parseExpr();
    if (!count.ok) return count;

    const timesToken = this.peek();
    if (timesToken.kind !== 'TIMES') {
      return this.unexpected(timesToken, 'repeat <count>', ['times']);
    }
    this.advance();

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    this.skipNewlines();

    const body: Stmt[] = [];
    while (!this.check('END') && !this.check('EOF')) {
      const stmt = this.parseStmt();
      if (!stmt.ok) return stmt;
      body.push(stmt.value);
      this.skipNewlines();
    }

    const endRepeatToken = this.peek();
    if (endRepeatToken.kind !== 'END') {
      return this.unexpected(endRepeatToken, 'repeat', ['end repeat']);
    }
    this.advance();

    const repeatIdent = this.peek();
    if (repeatIdent.kind !== 'REPEAT') {
      return this.unexpected(repeatIdent, 'end', ['repeat']);
    }
    this.advance();

    const endNl = this.expectNewlineOrEof();
    if (!endNl.ok) return endNl;

    return ok<RepeatStmt>({ kind: 'RepeatStmt', count: count.value, body, line });
  }

  private parseGo(): Result<GoToCardStmt | GoToNextStmt | GoPrevStmt, EngineError> {
    const goToken = this.expect('GO');
    if (!goToken.ok) return goToken;
    const line = goToken.value.line;

    // `to` is optional: "go next card" and "go to next card" are both valid.
    let sawTo = false;
    if (this.check('TO')) {
      this.advance();
      sawTo = true;
    }

    if (this.check('NEXT')) {
      this.advance();
      // optional trailing `card` keyword: "go next card", "go to next card"
      if (this.check('CARD')) {
        this.advance();
      }
      const nl = this.expectNewlineOrEof();
      if (!nl.ok) return nl;
      return ok<GoToNextStmt>({ kind: 'GoToNextStmt', line });
    }

    if (this.check('PREVIOUS')) {
      this.advance();
      // optional trailing `card` keyword: "go previous card", "go to previous card"
      if (this.check('CARD')) {
        this.advance();
      }
      const nl = this.expectNewlineOrEof();
      if (!nl.ok) return nl;
      return ok<GoPrevStmt>({ kind: 'GoPrevStmt', line });
    }

    if (this.check('CARD')) {
      this.advance();

      const target = this.parseExpr();
      if (!target.ok) return target;

      const nl = this.expectNewlineOrEof();
      if (!nl.ok) return nl;

      return ok<GoToCardStmt>({ kind: 'GoToCardStmt', target: target.value, line });
    }

    // Nothing recognisable after 'go [to]'
    const bad = this.peek();
    return sawTo
      ? this.unexpected(bad, 'go to', ['next', 'previous', 'card'])
      : this.unexpected(bad, 'go', ['to', 'next', 'previous', 'card']);
  }

  private parseAnswer(): Result<AnswerStmt, EngineError> {
    const answerToken = this.expect('ANSWER');
    if (!answerToken.ok) return answerToken;
    const line = answerToken.value.line;

    const expr = this.parseExpr();
    if (!expr.ok) return expr;

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    return ok<AnswerStmt>({ kind: 'AnswerStmt', expr: expr.value, line });
  }

  parseContainer(): Result<Container, EngineError> {
    const token = this.peek();

    if (token.kind === 'FIELD') {
      this.advance();
      const nameToken = this.peek();
      if (nameToken.kind !== 'STRING') {
        return this.unexpected(nameToken, 'field', ['a quoted name']);
      }
      this.advance();
      return ok<FieldRef>({ kind: 'FieldRef', name: nameToken.value });
    }

    if (token.kind === 'BUTTON') {
      this.advance();
      const nameToken = this.peek();
      if (nameToken.kind !== 'STRING') {
        return this.unexpected(nameToken, 'button', ['a quoted name']);
      }
      this.advance();
      return ok<ButtonRef>({ kind: 'ButtonRef', name: nameToken.value });
    }

    if (token.kind === 'IDENT') {
      this.advance();
      return ok<VarRef>({ kind: 'VarRef', name: token.value });
    }

    return this.unexpected(token, this.prevContext(), ['a variable name', 'field', 'button']);
  }

  // Level 1: comparison operators (=, <, >)
  parseExpr(): Result<Expr, EngineError> {
    return this.parseLevel1();
  }

  private parseLevel1(): Result<Expr, EngineError> {
    const left = this.parseLevel2();
    if (!left.ok) return left;

    let result: Expr = left.value;

    while (this.check('EQ') || this.check('LT') || this.check('GT')) {
      const opToken = this.advance();
      const op = opToken.kind === 'EQ' ? '=' : opToken.kind === 'LT' ? '<' : '>';
      const right = this.parseLevel2();
      if (!right.ok) return right;
      result = { kind: 'BinOp', op, left: result, right: right.value } as BinOp;
    }

    return ok(result);
  }

  // Level 2: additive operators (+, -, &)
  private parseLevel2(): Result<Expr, EngineError> {
    const left = this.parseLevel3();
    if (!left.ok) return left;

    let result: Expr = left.value;

    while (this.check('PLUS') || this.check('MINUS') || this.check('AMP')) {
      const opToken = this.advance();
      const op = opToken.kind === 'PLUS' ? '+' : opToken.kind === 'MINUS' ? '-' : '&';
      const right = this.parseLevel3();
      if (!right.ok) return right;
      result = { kind: 'BinOp', op, left: result, right: right.value } as BinOp;
    }

    return ok(result);
  }

  // Level 3: multiplicative operators (*, /)
  private parseLevel3(): Result<Expr, EngineError> {
    const left = this.parsePrimary();
    if (!left.ok) return left;

    let result: Expr = left.value;

    while (this.check('STAR') || this.check('SLASH')) {
      const opToken = this.advance();
      const op = opToken.kind === 'STAR' ? '*' : '/';
      const right = this.parsePrimary();
      if (!right.ok) return right;
      result = { kind: 'BinOp', op, left: result, right: right.value } as BinOp;
    }

    return ok(result);
  }

  private parsePrimary(): Result<Expr, EngineError> {
    const token = this.peek();

    if (token.kind === 'LPAREN') {
      this.advance(); // consume (
      const expr = this.parseExpr();
      if (!expr.ok) return expr;
      const rparen = this.peek();
      if (rparen.kind !== 'RPAREN') {
        return this.unexpected(rparen, this.prevContext(), [')']);
      }
      this.advance();
      return ok(expr.value);
    }

    if (token.kind === 'NUMBER') {
      this.advance();
      return ok<NumberLit>({ kind: 'NumberLit', value: parseFloat(token.value) });
    }

    if (token.kind === 'STRING') {
      this.advance();
      return ok<StringLit>({ kind: 'StringLit', value: token.value });
    }

    if (token.kind === 'IDENT') {
      const word = token.value.toLowerCase();
      const next = this.tokens[this.pos + 1];

      // random( <expr> ): only when `random` is directly followed by '('
      if (word === 'random' && next && next.kind === 'LPAREN') {
        this.advance(); // random
        this.advance(); // (
        const max = this.parseExpr();
        if (!max.ok) return max;
        const rparen = this.peek();
        if (rparen.kind !== 'RPAREN') {
          return this.unexpected(rparen, 'random(', [')']);
        }
        this.advance();
        return ok<RandomExpr>({ kind: 'RandomExpr', max: max.value });
      }

      // the number of cards: only when `the number of` appears in sequence
      if (word === 'the') {
        const second = next;
        const third = this.tokens[this.pos + 2];
        if (
          second && second.kind === 'IDENT' && second.value.toLowerCase() === 'number' &&
          third && third.kind === 'IDENT' && third.value.toLowerCase() === 'of'
        ) {
          this.pos += 3;
          const cards = this.peek();
          if (cards.kind !== 'IDENT' || cards.value.toLowerCase() !== 'cards') {
            return this.unexpected(cards, 'the number of', ['cards']);
          }
          this.advance();
          return ok<CardCountExpr>({ kind: 'CardCountExpr' });
        }
      }

      this.advance();
      return ok<VarRef>({ kind: 'VarRef', name: token.value });
    }

    if (token.kind === 'FIELD') {
      this.advance();
      const nameToken = this.peek();
      if (nameToken.kind !== 'STRING') {
        return this.unexpected(nameToken, 'field', ['a quoted name']);
      }
      this.advance();
      return ok<FieldRef>({ kind: 'FieldRef', name: nameToken.value });
    }

    if (token.kind === 'BUTTON') {
      this.advance();
      const nameToken = this.peek();
      if (nameToken.kind !== 'STRING') {
        return this.unexpected(nameToken, 'button', ['a quoted name']);
      }
      this.advance();
      return ok<ButtonRef>({ kind: 'ButtonRef', name: nameToken.value });
    }

    return this.unexpected(token, this.prevContext(), ['a number', 'a quoted string', 'a variable name', 'field', 'button']);
  }
}

export function parse(tokens: Token[]): Result<HandlerDecl[], EngineError> {
  const parser = new Parser(tokens);
  return parser.parseProgram();
}
