/**
 * Feature: agent-buttons, Property 5: Scripts without ask-agent are unaffected
 * by the async path.
 *
 * For all generated programs without AskStmt, interpretAsync yields the same
 * result and the same sequence of environment calls as the sync interpret,
 * whether or not an askAgent hook is supplied (and the hook is never called).
 *
 * **Validates: Requirements 2.9**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { interpret, interpretAsync } from './interpreter';
import type { Environment, AsyncEnvironment } from './interpreter';
import type {
  Expr,
  Stmt,
  HandlerDecl,
  Container,
  NumberLit,
  StringLit,
  VarRef,
  FieldRef,
  ButtonRef,
  BinOp,
  PutStmt,
  GetStmt,
  IfStmt,
  RepeatStmt,
  GoToCardStmt,
  GoToNextStmt,
  GoPrevStmt,
  AnswerStmt,
} from './ast';

const nameArb = fc.constantFrom('a', 'b', 'c');

const leafExprArb: fc.Arbitrary<Expr> = fc.oneof(
  fc.integer({ min: -3, max: 20 }).map((value): NumberLit => ({ kind: 'NumberLit', value })),
  fc.constantFrom('', 'x', 'true', 'false', '7').map((value): StringLit => ({ kind: 'StringLit', value })),
  nameArb.map((name): VarRef => ({ kind: 'VarRef', name })),
  nameArb.map((name): FieldRef => ({ kind: 'FieldRef', name })),
  nameArb.map((name): ButtonRef => ({ kind: 'ButtonRef', name })),
);

const exprArb: fc.Arbitrary<Expr> = fc.oneof(
  leafExprArb,
  fc
    .record({
      op: fc.constantFrom('+', '-', '*', '/', '&', '=', '<', '>') as fc.Arbitrary<BinOp['op']>,
      left: leafExprArb,
      right: leafExprArb,
    })
    .map(({ op, left, right }): BinOp => ({ kind: 'BinOp', op, left, right })),
);

const containerArb: fc.Arbitrary<Container> = fc.oneof(
  nameArb.map((name): VarRef => ({ kind: 'VarRef', name })),
  nameArb.map((name): FieldRef => ({ kind: 'FieldRef', name })),
  nameArb.map((name): ButtonRef => ({ kind: 'ButtonRef', name })),
);

const simpleStmtArb: fc.Arbitrary<Stmt> = fc.oneof(
  fc.record({ expr: exprArb, container: containerArb }).map(
    ({ expr, container }): PutStmt => ({ kind: 'PutStmt', expr, container, line: 1 }),
  ),
  exprArb.map((expr): GetStmt => ({ kind: 'GetStmt', expr, line: 2 })),
  exprArb.map((target): GoToCardStmt => ({ kind: 'GoToCardStmt', target, line: 3 })),
  fc.constant<GoToNextStmt>({ kind: 'GoToNextStmt', line: 4 }),
  fc.constant<GoPrevStmt>({ kind: 'GoPrevStmt', line: 5 }),
  exprArb.map((expr): AnswerStmt => ({ kind: 'AnswerStmt', expr, line: 6 })),
);

const stmtArb: fc.Arbitrary<Stmt> = fc.oneof(
  { weight: 4, arbitrary: simpleStmtArb },
  fc
    .record({
      cond: exprArb,
      then: fc.array(simpleStmtArb, { maxLength: 3 }),
      else_: fc.array(simpleStmtArb, { maxLength: 3 }),
    })
    .map(({ cond, then, else_ }): IfStmt => ({ kind: 'IfStmt', cond, then, else_, line: 7 })),
  fc
    .record({
      count: fc.oneof(
        fc.integer({ min: 0, max: 4 }).map((value): NumberLit => ({ kind: 'NumberLit', value })),
        exprArb,
      ),
      body: fc.array(simpleStmtArb, { maxLength: 3 }),
    })
    .map(({ count, body }): RepeatStmt => ({ kind: 'RepeatStmt', count, body, line: 8 })),
);

const handlersArb: fc.Arbitrary<HandlerDecl[]> = fc
  .array(stmtArb, { maxLength: 8 })
  .map((body) => [{ kind: 'HandlerDecl', name: 'mouseUp', body, line: 0 }]);

const initialArb = fc.record({
  a: fc.constantFrom('', '1', 'true', 'x'),
  b: fc.constantFrom('', '2', '0', 'false'),
  c: fc.constantFrom('', '5', 'y'),
});

type Call = [string, ...unknown[]];

function makeEnv(initial: Record<string, string>, log: Call[]): Environment {
  const fields = new Map(Object.entries(initial));
  const buttons = new Map(Object.entries(initial));
  return {
    getField: (n) => (log.push(['getField', n]), fields.get(n) ?? ''),
    setField: (n, v) => (log.push(['setField', n, v]), void fields.set(n, v)),
    getButton: (n) => (log.push(['getButton', n]), buttons.get(n) ?? ''),
    setButton: (n, v) => (log.push(['setButton', n, v]), void buttons.set(n, v)),
    goToCard: (t) => void log.push(['goToCard', t]),
    goToNext: () => void log.push(['goToNext']),
    goToPrev: () => void log.push(['goToPrev']),
    showDialog: (m) => void log.push(['showDialog', m]),
  };
}

describe('Property 5: async path parity for scripts without ask agent', () => {
  it('interpretAsync matches interpret in result and environment calls', async () => {
    await fc.assert(
      fc.asyncProperty(
        handlersArb,
        initialArb,
        fc.boolean(),
        fc.integer({ min: 1, max: 40 }),
        async (handlers, initial, withHook, stepLimit) => {
          const syncLog: Call[] = [];
          const syncResult = interpret(handlers, 'mouseUp', makeEnv(initial, syncLog), stepLimit);

          const asyncLog: Call[] = [];
          let hookCalls = 0;
          const env: AsyncEnvironment = {
            ...makeEnv(initial, asyncLog),
            persona: 'p',
            ...(withHook
              ? {
                  askAgent: async () => {
                    hookCalls++;
                    return { ok: true as const, text: 'unused' };
                  },
                }
              : {}),
          };
          const asyncResult = await interpretAsync(handlers, 'mouseUp', env, stepLimit);

          expect(asyncResult).toEqual(syncResult);
          expect(asyncLog).toEqual(syncLog);
          expect(hookCalls).toBe(0);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('missing handler gives the same error on both paths', async () => {
    const syncResult = interpret([], 'mouseUp', makeEnv({}, []));
    const asyncResult = await interpretAsync([], 'mouseUp', { ...makeEnv({}, []), persona: '' });
    expect(asyncResult).toEqual(syncResult);
  });
});
