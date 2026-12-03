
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
  VisibilityStmt,
  WaitStmt,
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
  setVisible?(kind: 'button' | 'field', name: string, visible: boolean): void;
  getCardCount?(): number;
  /** Returns an integer 1..max. The interpreter clamps whatever it returns. */
  random?(max: number): number;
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

function describeHookError(e: unknown, fallback: string): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === 'string' && e !== '') return e;
  return fallback;
}

/** Expression errors carry `line: null`; attach the statement's line in that case. */
function withLine(error: EngineError, line: number): EngineError {
  return error.line === null ? { ...error, line } : error;
}

function visibilityStep(
  env: Pick<Environment, 'setVisible'>,
  s: VisibilityStmt,
): InterpreterResult {
  if (!env.setVisible) {
    return { kind: 'error', error: { message: 'Showing and hiding is unavailable', line: s.line } };
  }
  try {
    env.setVisible(s.target.kind === 'ButtonRef' ? 'button' : 'field', s.target.name, s.visible);
  } catch (e) {
    return { kind: 'error', error: { message: describeHookError(e, 'Show/hide failed'), line: s.line } };
  }
  return { kind: 'ok' };
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });

export function evalExpr(
expr: Expr,
env: Pick<Environment, 'getField' | 'getButton' | 'getCardCount' | 'random'>,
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

    case 'RandomExpr': {
      const maxResult = evalExpr(expr.max, env, locals);
      if (!maxResult.ok) return maxResult;
      const n = Math.floor(parseFloat(maxResult.value));
      if (!Number.isFinite(n) || n < 1) {
        return err('random needs a whole number of 1 or more', null);
      }
      let raw: unknown;
      try {
        raw = env.random ? env.random(n) : Math.floor(Math.random() * n) + 1;
      } catch (e) {
        return err(describeHookError(e, 'random failed'), null);
      }
      let result = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : 1;
      result = Math.min(n, Math.max(1, result));
      return ok(String(result));
    }

    case 'CardCountExpr': {
      if (!env.getCardCount) return err('The number of cards is unavailable', null);
      let raw: unknown;
      try {
        raw = env.getCardCount();
      } catch (e) {
        return err(describeHookError(e, 'Card count failed'), null);
      }
      const count = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
      return ok(String(count));
    }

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
        if (!valResult.ok) return { kind: 'error', error: withLine(valResult.error, s.line) };
        const val = valResult.value;

        setContainer(s.container, val, this.env, this.locals);
        return { kind: 'ok' };
      }

      case 'GetStmt': {
        const s = stmt as GetStmt;
        const valResult = this.evalExpr(s.expr);
        if (!valResult.ok) return { kind: 'error', error: withLine(valResult.error, s.line) };
        this.it = valResult.value;
        this.locals.set('it', this.it);
        return { kind: 'ok' };
      }

      case 'IfStmt': {
        const s = stmt as IfStmt;
        const condResult = this.evalExpr(s.cond);
        if (!condResult.ok) return { kind: 'error', error: withLine(condResult.error, s.line) };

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
        if (!countResult.ok) return { kind: 'error', error: withLine(countResult.error, s.line) };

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
        if (!targetResult.ok) return { kind: 'error', error: withLine(targetResult.error, s.line) };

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
        if (!valResult.ok) return { kind: 'error', error: withLine(valResult.error, s.line) };
        this.env.showDialog(valResult.value);
        return { kind: 'ok' };
      }

      case 'AskStmt': {
        return {
          kind: 'error',
          error: { message: 'ask agent requires the async interpreter', line: stmt.line },
        };
      }

      case 'WaitStmt': {
        return {
          kind: 'error',
          error: { message: 'wait requires the async interpreter', line: stmt.line },
        };
      }

      case 'VisibilityStmt':
        return visibilityStep(this.env, stmt as VisibilityStmt);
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
  /** Pauses for `ms` milliseconds. Defaults to a `setTimeout` timer. */
  sleep?(ms: number): Promise<void>;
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
        if (!valResult.ok) return { kind: 'error', error: withLine(valResult.error, s.line) };
        setContainer(s.container, valResult.value, this.env, this.locals);
        return { kind: 'ok' };
      }

      case 'GetStmt': {
        const s = stmt as GetStmt;
        const valResult = this.evalExpr(s.expr);
        if (!valResult.ok) return { kind: 'error', error: withLine(valResult.error, s.line) };
        this.it = valResult.value;
        this.locals.set('it', this.it);
        return { kind: 'ok' };
      }

      case 'IfStmt': {
        const s = stmt as IfStmt;
        const condResult = this.evalExpr(s.cond);
        if (!condResult.ok) return { kind: 'error', error: withLine(condResult.error, s.line) };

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
        if (!countResult.ok) return { kind: 'error', error: withLine(countResult.error, s.line) };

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
        if (!targetResult.ok) return { kind: 'error', error: withLine(targetResult.error, s.line) };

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
        if (!valResult.ok) return { kind: 'error', error: withLine(valResult.error, s.line) };
        this.env.showDialog(valResult.value);
        return { kind: 'ok' };
      }

      case 'AskStmt': {
        const s = stmt as AskStmt;
        const promptResult = this.evalExpr(s.expr);
        if (!promptResult.ok) return { kind: 'error', error: withLine(promptResult.error, s.line) };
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

      case 'WaitStmt': {
        const s = stmt as WaitStmt;
        const secResult = this.evalExpr(s.seconds);
        if (!secResult.ok) return { kind: 'error', error: withLine(secResult.error, s.line) };
        const n = parseFloat(secResult.value);
        if (isNaN(n)) {
          return { kind: 'error', error: { message: 'wait needs a number of seconds', line: s.line } };
        }
        const seconds = Math.min(10, Math.max(0, n));
        try {
          await (this.env.sleep ?? defaultSleep)(seconds * 1000);
        } catch (e) {
          return { kind: 'error', error: { message: describeHookError(e, 'wait failed'), line: s.line } };
        }
        return { kind: 'ok' };
      }

      case 'VisibilityStmt':
        return visibilityStep(this.env, stmt as VisibilityStmt);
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
