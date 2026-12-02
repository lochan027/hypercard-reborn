import type {
  Expr,
  Stmt,
  HandlerDecl,
  PutStmt,
  GetStmt,
  IfStmt,
  RepeatStmt,
  GoToCardStmt,
  AnswerStmt,
  AskStmt,
  Container,
} from './ast';
import type { Result, EngineError } from './result';
import { ok, err } from './result';

// ── Environment interface ─────────────────────────────────────────────────────

export interface Environment {
  getField(name: string): string;
  setField(name: string, value: string): void;
  getButton(name: string): string;
  setButton(name: string, value: string): void;
  goToCard(target: number | string): void;
  goToNext(): void;
  goToPrev(): void;
  showDialog(message: string): void;
}

// ── Interpreter result ────────────────────────────────────────────────────────

export type InterpreterResult =
  | { kind: 'ok' }
  | { kind: 'error'; error: EngineError }
  | { kind: 'stepLimitExceeded'; error: EngineError };

// ── Shared helpers (used by sync and async interpreters) ──────────────────────

/** Returns a step-limit result when `steps` (already incremented) exceeds the limit. */
export function checkLimit(steps: number, stepLimit: number, line: number | null): InterpreterResult | null {
  if (steps > stepLimit) {
    return { kind: 'stepLimitExceeded', error: { message: 'Step limit exceeded', line } };
  }
  return null;
}

export function evalExpr(
expr: Expr,
env: Pick<Environment, 'getField' | 'getButton'>,
locals: Map<string, string>,
): Result<string, EngineError> {
  switch (expr.kind) {
    case 'NumberLit':
      return ok(String(expr.value));

    case 'StringLit':
      return ok(expr.value);

    case 'VarRef':
      return ok(locals.get(expr.name) ?? '');

    case 'FieldRef':
      return ok(env.getField(expr.name));

    case 'ButtonRef':
      return ok(env.getButton(expr.name));

    case 'BinOp': {
      const leftResult = evalExpr(expr.left, env, locals);
      if (!leftResult.ok) return leftResult;
      const rightResult = evalExpr(expr.right, env, locals);
      if (!rightResult.ok) return rightResult;

      const lv = leftResult.value;
      const rv = rightResult.value;

      switch (expr.op) {
        case '&':
          return ok(lv + rv);

        case '=':
          return ok(lv === rv ? 'true' : 'false');

        case '<':
          return ok(parseFloat(lv) < parseFloat(rv) ? 'true' : 'false');

        case '>':
          return ok(parseFloat(lv) > parseFloat(rv) ? 'true' : 'false');

        case '+': {
          const result = parseFloat(lv) + parseFloat(rv);
          if (isNaN(result)) return err('Not a number in arithmetic expression', null);
          return ok(String(result));
        }

        case '-': {
          const result = parseFloat(lv) - parseFloat(rv);
          if (isNaN(result)) return err('Not a number in arithmetic expression', null);
          return ok(String(result));
        }

        case '*': {
          const result = parseFloat(lv) * parseFloat(rv);
          if (isNaN(result)) return err('Not a number in arithmetic expression', null);
          return ok(String(result));
        }

        case '/': {
          const divisor = parseFloat(rv);
          if (isNaN(parseFloat(lv))) return err('Not a number in arithmetic expression', null);
          if (divisor === 0) return err('Division by zero', null);
          const result = parseFloat(lv) / divisor;
          if (isNaN(result)) return err('Not a number in arithmetic expression', null);
          return ok(String(result));
        }
      }
    }
  }
}

/** Writes a value to a PutStmt/AskStmt container. */
export function setContainer(
  container: Container,
  value: string,
  env: Pick<Environment, 'setField' | 'setButton'>,
  locals: Map<string, string>,
): void {
  if (container.kind === 'VarRef') {
    locals.set(container.name, value);
  } else if (container.kind === 'FieldRef') {
    env.setField(container.name, value);
  } else {
    env.setButton(container.name, value);
  }
}

// ── Interpreter class ─────────────────────────────────────────────────────────

class Interpreter {
  private steps = 0;
  private locals = new Map<string, string>();
  private it = '';

  private readonly env: Environment;
  private readonly stepLimit: number;
  constructor(env: Environment, stepLimit: number = 10000) {
    this.env = env;
    this.stepLimit = stepLimit;
  }

  private checkLimit(line: number | null): InterpreterResult | null {
    this.steps++;
    return checkLimit(this.steps, this.stepLimit, line);
  }

  private evalExpr(expr: Expr): Result<string, EngineError> {
    return evalExpr(expr, this.env, this.locals);
  }

  private execStmt(stmt: Stmt): InterpreterResult {
    const limitResult = this.checkLimit('line' in stmt ? stmt.line : null);
    if (limitResult !== null) return limitResult;

    switch (stmt.kind) {
      case 'HandlerDecl': {
        // Nested handler declarations are treated as no-ops during execution
        return { kind: 'ok' };
      }

      case 'PutStmt': {
        const s = stmt as PutStmt;
        const valResult = this.evalExpr(s.expr);
        if (!valResult.ok) return { kind: 'error', error: valResult.error };
        const val = valResult.value;

        setContainer(s.container, val, this.env, this.locals);
        return { kind: 'ok' };
      }

      case 'GetStmt': {
        const s = stmt as GetStmt;
        const valResult = this.evalExpr(s.expr);
        if (!valResult.ok) return { kind: 'error', error: valResult.error };
        this.it = valResult.value;
        this.locals.set('it', this.it);
        return { kind: 'ok' };
      }

      case 'IfStmt': {
        const s = stmt as IfStmt;
        const condResult = this.evalExpr(s.cond);
        if (!condResult.ok) return { kind: 'error', error: condResult.error };

        const branch = condResult.value === 'true' ? s.then : s.else_;
        for (const bodyStmt of branch) {
          const result = this.execStmt(bodyStmt);
          if (result.kind !== 'ok') return result;
        }
        return { kind: 'ok' };
      }

      case 'RepeatStmt': {
        const s = stmt as RepeatStmt;
        const countResult = this.evalExpr(s.count);
        if (!countResult.ok) return { kind: 'error', error: countResult.error };

        const count = Math.floor(parseFloat(countResult.value));
        if (isNaN(count)) return { kind: 'error', error: { message: 'Repeat count is not a number', line: s.line } };

        for (let i = 0; i < count; i++) {
          const limitResult = this.checkLimit(s.line);
          if (limitResult !== null) return limitResult;

          for (const bodyStmt of s.body) {
            const result = this.execStmt(bodyStmt);
            if (result.kind !== 'ok') return result;
          }
        }
        return { kind: 'ok' };
      }

      case 'GoToCardStmt': {
        const s = stmt as GoToCardStmt;
        const targetResult = this.evalExpr(s.target);
        if (!targetResult.ok) return { kind: 'error', error: targetResult.error };

        const raw = targetResult.value;
        const asNum = parseFloat(raw);
        this.env.goToCard(isNaN(asNum) ? raw : asNum);
        return { kind: 'ok' };
      }

      case 'GoToNextStmt': {
        this.env.goToNext();
        return { kind: 'ok' };
      }

      case 'GoPrevStmt': {
        this.env.goToPrev();
        return { kind: 'ok' };
      }

      case 'AnswerStmt': {
        const s = stmt as AnswerStmt;
        const valResult = this.evalExpr(s.expr);
        if (!valResult.ok) return { kind: 'error', error: valResult.error };
        this.env.showDialog(valResult.value);
        return { kind: 'ok' };
      }

      case 'AskStmt': {
        return {
          kind: 'error',
          error: { message: 'ask agent requires the async interpreter', line: stmt.line },
        };
      }
    }
  }

  run(handlers: HandlerDecl[], handlerName: string): InterpreterResult {
    this.steps = 0;
    this.locals = new Map<string, string>();
    this.it = '';

    const handler = handlers.find((h) => h.name === handlerName);
    if (!handler) {
      return {
        kind: 'error',
        error: { message: `Handler '${handlerName}' not defined`, line: null },
      };
    }

    for (const stmt of handler.body) {
      const result = this.execStmt(stmt);
      if (result.kind !== 'ok') return result;
    }

    return { kind: 'ok' };
  }
}

// ── Async path (ask agent) ────────────────────────────────────────────────────

export type AgentHookResult =
  | { ok: true; text: string }
  | { ok: false; message: string };

export type AgentHook = (prompt: string, persona: string) => Promise<AgentHookResult>;

export interface AsyncEnvironment extends Environment {
  askAgent?: AgentHook;
  /** Persona of the Button whose handler is running; '' if none. */
  persona: string;
}

function describeThrown(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === 'string' && e !== '') return e;
  return 'Agent call failed';
}

class AsyncInterpreter {
  private steps = 0;
  private locals = new Map<string, string>();
  private it = '';

  private readonly env: AsyncEnvironment;
  private readonly stepLimit: number;

  constructor(env: AsyncEnvironment, stepLimit: number = 10000) {
    this.env = env;
    this.stepLimit = stepLimit;
  }

  private checkLimit(line: number | null): InterpreterResult | null {
    this.steps++;
    return checkLimit(this.steps, this.stepLimit, line);
  }

  private evalExpr(expr: Expr): Result<string, EngineError> {
    return evalExpr(expr, this.env, this.locals);
  }

  private async execStmt(stmt: Stmt): Promise<InterpreterResult> {
    const limitResult = this.checkLimit('line' in stmt ? stmt.line : null);
    if (limitResult !== null) return limitResult;

    switch (stmt.kind) {
      case 'HandlerDecl':
        return { kind: 'ok' };

      case 'PutStmt': {
        const s = stmt as PutStmt;
        const valResult = this.evalExpr(s.expr);
        if (!valResult.ok) return { kind: 'error', error: valResult.error };
        setContainer(s.container, valResult.value, this.env, this.locals);
        return { kind: 'ok' };
      }

      case 'GetStmt': {
        const s = stmt as GetStmt;
        const valResult = this.evalExpr(s.expr);
        if (!valResult.ok) return { kind: 'error', error: valResult.error };
        this.it = valResult.value;
        this.locals.set('it', this.it);
        return { kind: 'ok' };
      }

      case 'IfStmt': {
        const s = stmt as IfStmt;
        const condResult = this.evalExpr(s.cond);
        if (!condResult.ok) return { kind: 'error', error: condResult.error };

        const branch = condResult.value === 'true' ? s.then : s.else_;
        for (const bodyStmt of branch) {
          const result = await this.execStmt(bodyStmt);
          if (result.kind !== 'ok') return result;
        }
        return { kind: 'ok' };
      }

      case 'RepeatStmt': {
        const s = stmt as RepeatStmt;
        const countResult = this.evalExpr(s.count);
        if (!countResult.ok) return { kind: 'error', error: countResult.error };

        const count = Math.floor(parseFloat(countResult.value));
        if (isNaN(count)) return { kind: 'error', error: { message: 'Repeat count is not a number', line: s.line } };

        for (let i = 0; i < count; i++) {
          const iterLimit = this.checkLimit(s.line);
          if (iterLimit !== null) return iterLimit;

          for (const bodyStmt of s.body) {
            const result = await this.execStmt(bodyStmt);
            if (result.kind !== 'ok') return result;
          }
        }
        return { kind: 'ok' };
      }

      case 'GoToCardStmt': {
        const s = stmt as GoToCardStmt;
        const targetResult = this.evalExpr(s.target);
        if (!targetResult.ok) return { kind: 'error', error: targetResult.error };

        const raw = targetResult.value;
        const asNum = parseFloat(raw);
        this.env.goToCard(isNaN(asNum) ? raw : asNum);
        return { kind: 'ok' };
      }

      case 'GoToNextStmt':
        this.env.goToNext();
        return { kind: 'ok' };

      case 'GoPrevStmt':
        this.env.goToPrev();
        return { kind: 'ok' };

      case 'AnswerStmt': {
        const s = stmt as AnswerStmt;
        const valResult = this.evalExpr(s.expr);
        if (!valResult.ok) return { kind: 'error', error: valResult.error };
        this.env.showDialog(valResult.value);
        return { kind: 'ok' };
      }

      case 'AskStmt': {
        const s = stmt as AskStmt;
        const promptResult = this.evalExpr(s.expr);
        if (!promptResult.ok) return { kind: 'error', error: promptResult.error };
        const prompt = promptResult.value.trim();

        if (prompt === '') {
          return { kind: 'error', error: { message: 'The prompt for "ask agent" is empty', line: s.line } };
        }
        if (!this.env.askAgent) {
          return { kind: 'error', error: { message: 'Agent calls are unavailable', line: s.line } };
        }

        let result: AgentHookResult;
        try {
          result = await this.env.askAgent(prompt, this.env.persona);
        } catch (e) {
          return { kind: 'error', error: { message: describeThrown(e), line: s.line } };
        }

        if (!result.ok) {
          return { kind: 'error', error: { message: result.message, line: s.line } };
        }

        setContainer(s.container, result.text, this.env, this.locals);
        return { kind: 'ok' };
      }
    }
  }

  async run(handlers: HandlerDecl[], handlerName: string): Promise<InterpreterResult> {
    this.steps = 0;
    this.locals = new Map<string, string>();
    this.it = '';

    const handler = handlers.find((h) => h.name === handlerName);
    if (!handler) {
      return {
        kind: 'error',
        error: { message: `Handler '${handlerName}' not defined`, line: null },
      };
    }

    for (const stmt of handler.body) {
      const result = await this.execStmt(stmt);
      if (result.kind !== 'ok') return result;
    }

    return { kind: 'ok' };
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function interpretAsync(
  handlers: HandlerDecl[],
  handlerName: string,
  env: AsyncEnvironment,
  stepLimit?: number,
): Promise<InterpreterResult> {
  const interpreter = new AsyncInterpreter(env, stepLimit);
  return interpreter.run(handlers, handlerName);
}

export function interpret(
  handlers: HandlerDecl[],
  handlerName: string,
  env: Environment,
  stepLimit?: number,
): InterpreterResult {
  const interpreter = new Interpreter(env, stepLimit);
  return interpreter.run(handlers, handlerName);
}
