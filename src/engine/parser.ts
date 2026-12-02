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

  /** Low-level helper used only where no user-readable context is available. */
  private expect(kind: TokenKind): Result<Token, EngineError> {
    const token = this.peek();
    if (token.kind === kind) {
      this.advance();
      return ok(token);
    }
    return err(`Expected ${kind} but got ${token.kind}`, token.line);
  }

  /** Accept NEWLINE or EOF — scripts need not end with a trailing newline. */
  private expectNewlineOrEof(): Result<Token, EngineError> {
    const token = this.peek();
    if (token.kind === 'NEWLINE' || token.kind === 'EOF') {
      if (token.kind === 'NEWLINE') this.advance();
      return ok(token);
    }
    return err(`Expected end of line but found '${token.value}'`, token.line);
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
      return err(`Expected a handler starting with 'on <name>' but found '${onToken.value}'`, onToken.line);
    }
    this.advance();
    const line = onToken.line;

    const nameToken = this.peek();
    if (nameToken.kind !== 'IDENT') {
      return err(`Expected a handler name after 'on' but found '${nameToken.value}'`, nameToken.line);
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
      return err(`Missing 'end ${name}' — reached end of script without closing the handler`, endToken.line);
    }
    this.advance();

    const endName = this.peek();
    if (endName.kind !== 'IDENT') {
      return err(`Expected 'end ${name}' but found 'end ${endName.value}'`, endName.line);
    }
    this.advance();

    if (endName.value !== name) {
      return err(
        `Expected 'end ${name}' but got 'end ${endName.value}'`,
        endName.line,
      );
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
      default:
        return err(`I didn't understand '${token.value}'. Expected a statement like 'put', 'get', 'if', 'repeat', 'go', 'answer', or 'ask agent'`, token.line);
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
      return err(`Expected 'into' after the value in a 'put' statement but found '${intoToken.value}'`, intoToken.line);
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
      return err(`Expected 'agent' after 'ask' but found '${agentToken.value}'`, agentToken.line);
    }
    this.advance();

    const expr = this.parseExpr();
    if (!expr.ok) return expr;

    const intoToken = this.peek();
    if (intoToken.kind !== 'INTO') {
      return err(`Expected 'into' after the prompt in an 'ask agent' statement but found '${intoToken.value}'`, intoToken.line);
    }
    this.advance();

    const container = this.parseContainer();
    if (!container.ok) return container;

    const nl = this.expectNewlineOrEof();
    if (!nl.ok) return nl;

    return ok<AskStmt>({ kind: 'AskStmt', expr: expr.value, container: container.value, line });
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
      return err(`Expected 'then' after the condition in an 'if' statement but found '${thenToken.value}'`, thenToken.line);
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
      return err(`Missing 'end if' — reached end of script without closing the 'if' block`, endIfToken.line);
    }
    this.advance();

    const ifIdent = this.peek();
    if (ifIdent.kind !== 'IF') {
      return err(`Expected 'end if' to close the 'if' block but found 'end ${ifIdent.value}'`, ifIdent.line);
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
      return err(`Expected 'times' after the count in a 'repeat' statement but found '${timesToken.value}'`, timesToken.line);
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
      return err(`Missing 'end repeat' — reached end of script without closing the 'repeat' block`, endRepeatToken.line);
    }
    this.advance();

    const repeatIdent = this.peek();
    if (repeatIdent.kind !== 'REPEAT') {
      return err(`Expected 'end repeat' to close the 'repeat' block but found 'end ${repeatIdent.value}'`, repeatIdent.line);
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
    if (this.check('TO')) {
      this.advance();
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
    return err(
      `I didn't understand '${bad.value}'. After 'go', expect 'to', 'next', 'previous', or 'card'`,
      bad.line,
    );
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
        return err(`Expected a quoted field name after 'field' but found '${nameToken.value}'`, nameToken.line);
      }
      this.advance();
      return ok<FieldRef>({ kind: 'FieldRef', name: nameToken.value });
    }

    if (token.kind === 'BUTTON') {
      this.advance();
      const nameToken = this.peek();
      if (nameToken.kind !== 'STRING') {
        return err(`Expected a quoted button name after 'button' but found '${nameToken.value}'`, nameToken.line);
      }
      this.advance();
      return ok<ButtonRef>({ kind: 'ButtonRef', name: nameToken.value });
    }

    if (token.kind === 'IDENT') {
      this.advance();
      return ok<VarRef>({ kind: 'VarRef', name: token.value });
    }

    return err(`Expected a variable name, 'field "…"', or 'button "…"' as the target but found '${token.value}'`, token.line);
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
        return err(`Expected ')' to close the opening '(' but found '${rparen.value}'`, rparen.line);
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
      this.advance();
      return ok<VarRef>({ kind: 'VarRef', name: token.value });
    }

    if (token.kind === 'FIELD') {
      this.advance();
      const nameToken = this.peek();
      if (nameToken.kind !== 'STRING') {
        return err(`Expected a quoted field name after 'field' but found '${nameToken.value}'`, nameToken.line);
      }
      this.advance();
      return ok<FieldRef>({ kind: 'FieldRef', name: nameToken.value });
    }

    if (token.kind === 'BUTTON') {
      this.advance();
      const nameToken = this.peek();
      if (nameToken.kind !== 'STRING') {
        return err(`Expected a quoted button name after 'button' but found '${nameToken.value}'`, nameToken.line);
      }
      this.advance();
      return ok<ButtonRef>({ kind: 'ButtonRef', name: nameToken.value });
    }

    return err(`I didn't understand '${token.value}' — expected a number, a string in quotes, a variable name, or 'field'/'button' followed by a name`, token.line);
  }
}

export function parse(tokens: Token[]): Result<HandlerDecl[], EngineError> {
  const parser = new Parser(tokens);
  return parser.parseProgram();
}
