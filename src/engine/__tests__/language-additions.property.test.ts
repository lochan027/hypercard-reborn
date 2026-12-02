/**
 * Property-based tests for the language additions: wait, show/hide,
 * random(n), the number of cards, optional `to` in go, plain-language errors.
 *
 * Validates: Requirements 9.1, 9.2, 9.4, 9.5, 8.1
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { tokenize } from '../tokenizer';
import { parse } from '../parser';
import { printProgram } from '../printer';
import { interpret, interpretAsync, evalExpr } from '../interpreter';
import type { AsyncEnvironment, Environment } from '../interpreter';
import type {
  Expr,
  Stmt,
  HandlerDecl,
  PutStmt,
  GetStmt,
  IfStmt,
  RepeatStmt,
  GoToCardStmt,
  GoToNextStmt,
  GoPrevStmt,
  AnswerStmt,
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
  Container,
} from '../ast';

const NUM_RUNS = 100;

// ── Identifiers ───────────────────────────────────────────────────────────────
// Reserved words are excluded. `random`, `the`, `number`, `of`, `cards`,
// `second`, `seconds` are deliberately NOT excluded: they must stay valid
// variable names.

const KEYWORDS = new Set([
  'on', 'end', 'put', 'into', 'get', 'if', 'then', 'else',
  'repeat', 'times', 'go', 'to', 'card', 'next', 'previous',
  'answer', 'field', 'button', 'it', 'ask', 'agent',
  'wait', 'show', 'hide',
]);

const contextualWords = ['random', 'the', 'number', 'of', 'cards', 'second', 'seconds'];

const safeIdentArb: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.stringMatching(/^[a-z][a-z]{1,5}$/), weight: 4 },
  { arbitrary: fc.constantFrom(...contextualWords), weight: 2 },
).filter((s) => !KEYWORDS.has(s));

// ── Expressions ───────────────────────────────────────────────────────────────

const exprArb: fc.Arbitrary<Expr> = fc.letrec<{ expr: Expr }>((tie) => ({
  expr: fc.oneof(
    { depthIdentifier: 'expr', maxDepth: 3, withCrossShrink: true },
    fc.integer({ min: 0, max: 999 }).map((v): NumberLit => ({ kind: 'NumberLit', value: v })),
    fc.stringMatching(/^[a-zA-Z0-9 ]{0,20}$/).map((v): StringLit => ({ kind: 'StringLit', value: v })),
    safeIdentArb.map((name): VarRef => ({ kind: 'VarRef', name })),
    safeIdentArb.map((name): FieldRef => ({ kind: 'FieldRef', name })),
    safeIdentArb.map((name): ButtonRef => ({ kind: 'ButtonRef', name })),
    fc.constant<CardCountExpr>({ kind: 'CardCountExpr' }),
    tie('expr').map((max): RandomExpr => ({ kind: 'RandomExpr', max })),
    fc
      .record({
        op: fc.constantFrom('+', '-', '*', '/', '&', '=', '<', '>') as fc.Arbitrary<BinOp['op']>,
        left: tie('expr'),
        right: tie('expr'),
      })
      .map(({ op, left, right }): BinOp => ({ kind: 'BinOp', op, left, right })),
  ),
})).expr;

const leafExprArb: fc.Arbitrary<Expr> = fc.oneof(
  fc.integer({ min: 0, max: 999 }).map((v): NumberLit => ({ kind: 'NumberLit', value: v })),
  safeIdentArb.map((name): VarRef => ({ kind: 'VarRef', name })),
  fc.constant<CardCountExpr>({ kind: 'CardCountExpr' }),
  fc.integer({ min: 1, max: 99 }).map((v): RandomExpr => ({
    kind: 'RandomExpr',
    max: { kind: 'NumberLit', value: v },
  })),
);

const containerArb: fc.Arbitrary<Container> = fc.oneof(
  safeIdentArb.map((name): VarRef => ({ kind: 'VarRef', name })),
  safeIdentArb.map((name): FieldRef => ({ kind: 'FieldRef', name })),
  safeIdentArb.map((name): ButtonRef => ({ kind: 'ButtonRef', name })),
);

// Object names for show/hide: any string without control characters; includes
// quotes and backslashes to exercise escaping.
const objectNameArb = fc.stringMatching(/^[a-zA-Z0-9 "\\]{0,12}$/);

const visibilityArb: fc.Arbitrary<VisibilityStmt> = fc
  .record({
    visible: fc.boolean(),
    isButton: fc.boolean(),
    name: objectNameArb,
  })
  .map(({ visible, isButton, name }): VisibilityStmt => ({
    kind: 'VisibilityStmt',
    visible,
    target: isButton ? { kind: 'ButtonRef', name } : { kind: 'FieldRef', name },
    line: 0,
  }));

// ── Statements ────────────────────────────────────────────────────────────────

const flatStmtArb: fc.Arbitrary<Stmt> = fc.oneof(
  fc.record({ expr: leafExprArb, container: containerArb }).map(
    ({ expr, container }): PutStmt => ({ kind: 'PutStmt', expr, container, line: 0 }),
  ),
  leafExprArb.map((expr): GetStmt => ({ kind: 'GetStmt', expr, line: 0 })),
  leafExprArb.map((target): GoToCardStmt => ({ kind: 'GoToCardStmt', target, line: 0 })),
  fc.constant<GoToNextStmt>({ kind: 'GoToNextStmt', line: 0 }),
  fc.constant<GoPrevStmt>({ kind: 'GoPrevStmt', line: 0 }),
  leafExprArb.map((expr): AnswerStmt => ({ kind: 'AnswerStmt', expr, line: 0 })),
  leafExprArb.map((seconds): WaitStmt => ({ kind: 'WaitStmt', seconds, line: 0 })),
  visibilityArb,
);

const stmtArb: fc.Arbitrary<Stmt> = fc.letrec<{ stmt: Stmt }>(() => ({
  stmt: fc.oneof(
    { depthIdentifier: 'stmt', maxDepth: 2, withCrossShrink: true },
    fc.record({ expr: exprArb, container: containerArb }).map(
      ({ expr, container }): PutStmt => ({ kind: 'PutStmt', expr, container, line: 0 }),
    ),
    exprArb.map((expr): GetStmt => ({ kind: 'GetStmt', expr, line: 0 })),
    exprArb.map((target): GoToCardStmt => ({ kind: 'GoToCardStmt', target, line: 0 })),
    fc.constant<GoToNextStmt>({ kind: 'GoToNextStmt', line: 0 }),
    fc.constant<GoPrevStmt>({ kind: 'GoPrevStmt', line: 0 }),
    exprArb.map((expr): AnswerStmt => ({ kind: 'AnswerStmt', expr, line: 0 })),
    exprArb.map((seconds): WaitStmt => ({ kind: 'WaitStmt', seconds, line: 0 })),
    visibilityArb,
    fc
      .record({
        cond: exprArb,
        then: fc.array(flatStmtArb, { maxLength: 2 }),
        else_: fc.array(flatStmtArb, { maxLength: 2 }),
      })
      .map(({ cond, then, else_ }): IfStmt => ({ kind: 'IfStmt', cond, then, else_, line: 0 })),
    fc
      .record({
        count: exprArb,
        body: fc.array(flatStmtArb, { maxLength: 2 }),
      })
      .map(({ count, body }): RepeatStmt => ({ kind: 'RepeatStmt', count, body, line: 0 })),
  ),
})).stmt;

const handlerArb: fc.Arbitrary<HandlerDecl> = fc.record({
  kind: fc.constant('HandlerDecl' as const),
  name: safeIdentArb,
  body: fc.array(stmtArb, { maxLength: 3 }),
  line: fc.constant(0),
});

const programArb: fc.Arbitrary<HandlerDecl[]> = fc.array(handlerArb, { minLength: 1, maxLength: 3 });

// ── Helpers ───────────────────────────────────────────────────────────────────

function stripLines(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(stripLines);
  if (val !== null && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === 'line') continue;
      out[k] = stripLines(v);
    }
    return out;
  }
  return val;
}

const stubEnv: Environment = {
  getField: () => '0',
  getButton: () => '0',
  setField: () => {},
  setButton: () => {},
  goToCard: () => {},
  goToNext: () => {},
  goToPrev: () => {},
  showDialog: () => {},
  setVisible: () => {},
  getCardCount: () => 3,
};

// ── Properties ────────────────────────────────────────────────────────────────

describe('language additions — property-based tests', () => {
  /**
   * Property: round-trip with the new syntax.
   * **Validates: Requirements 9.1, 1.4, 3.2, 4.2, 6.2, 7.3**
   */
  it('round-trip: parse(tokenize(print(ast))) equals ast, ignoring lines', () => {
    fc.assert(
      fc.property(programArb, (ast) => {
        const src = printProgram(ast) + '\n';
        const tokens = tokenize(src);
        expect(tokens.ok, `tokenize failed\n${src}`).toBe(true);
        if (!tokens.ok) return;
        const parsed = parse(tokens.value);
        expect(parsed.ok, `parse failed: ${!parsed.ok ? parsed.error.message : ''}\n${src}`).toBe(true);
        if (!parsed.ok) return;
        expect(stripLines(parsed.value)).toEqual(stripLines(ast));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  /**
   * Property: random(n) stays in 1..n for any source, including hostile ones.
   * **Validates: Requirements 9.2, 6.3, 6.4**
   */
  const hostileArb: fc.Arbitrary<number> = fc.oneof(
    fc.double({ noNaN: false, noDefaultInfinity: false }),
    fc.integer({ min: -1000, max: 1_000_000 }),
    fc.constantFrom(NaN, Infinity, -Infinity, 0, -0, -1, 1e308, -1e308, 0.5),
    fc.integer({ min: 1, max: 1_000_000 }).map((v) => v * 1000),
  );

  it('random(n) is an integer in 1..n for any injected source', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), hostileArb, (n, raw) => {
        const env = { getField: () => '', getButton: () => '', random: () => raw };
        const expr: RandomExpr = { kind: 'RandomExpr', max: { kind: 'NumberLit', value: n } };
        const res = evalExpr(expr, env, new Map());
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const v = Number(res.value);
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(n);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('random(n) is an integer in 1..n with the default source', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), (n) => {
        const env = { getField: () => '', getButton: () => '' };
        const res = evalExpr({ kind: 'RandomExpr', max: { kind: 'NumberLit', value: n } }, env, new Map());
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const v = Number(res.value);
        expect(Number.isInteger(v) && v >= 1 && v <= n).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('random(n) through sync and async interpreters agrees and stays in range', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 1000 }), hostileArb, async (n, raw) => {
        const syncOut: string[] = [];
        const asyncOut: string[] = [];
        const base = {
          getField: () => '',
          getButton: () => '',
          setButton: () => {},
          goToCard: () => {},
          goToNext: () => {},
          goToPrev: () => {},
          showDialog: () => {},
          random: () => raw,
        };
        const handlers: HandlerDecl[] = [
          {
            kind: 'HandlerDecl',
            name: 'h',
            line: 1,
            body: [
              {
                kind: 'PutStmt',
                line: 2,
                expr: { kind: 'RandomExpr', max: { kind: 'NumberLit', value: n } },
                container: { kind: 'VarRef', name: 'x' },
              },
              { kind: 'AnswerStmt', line: 3, expr: { kind: 'VarRef', name: 'x' } },
            ],
          },
        ];
        const r1 = interpret(handlers, 'h', {
          ...base,
          setField: () => {},
          showDialog: (m) => syncOut.push(m),
        });
        const r2 = await interpretAsync(handlers, 'h', {
          ...base,
          setField: () => {},
          showDialog: (m) => asyncOut.push(m),
          persona: '',
        });
        expect(r1.kind).toBe('ok');
        expect(r2.kind).toBe('ok');
        expect(syncOut).toEqual(asyncOut);
        const v = Number(syncOut[0]);
        expect(Number.isInteger(v) && v >= 1 && v <= n).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  /**
   * Property: a loop of waits that exceeds the step limit stops with
   * stepLimitExceeded, and sleep is called at most once per executed step.
   * **Validates: Requirements 9.4, 3.6**
   */
  it('step limit with wait: stepLimitExceeded and bounded sleep calls', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 0, max: 30 }),
        async (stepLimit, waitsPerIteration, extra) => {
          const iterations = stepLimit + 1 + extra;
          const body: Stmt[] = Array.from({ length: waitsPerIteration }, (_, i): Stmt => ({
            kind: 'WaitStmt',
            line: 3 + i,
            seconds: { kind: 'NumberLit', value: 1 },
          }));
          const handlers: HandlerDecl[] = [
            {
              kind: 'HandlerDecl',
              name: 'h',
              line: 1,
              body: [
                {
                  kind: 'RepeatStmt',
                  line: 2,
                  count: { kind: 'NumberLit', value: iterations },
                  body,
                },
              ],
            },
          ];
          const sleeps: number[] = [];
          const env: AsyncEnvironment = {
            ...stubEnv,
            persona: '',
            sleep: async (ms) => {
              sleeps.push(ms);
            },
          };
          const result = await interpretAsync(handlers, 'h', env, stepLimit);
          expect(result.kind).toBe('stepLimitExceeded');
          // Each executed wait is one step; the handler and the repeat use
          // steps too, so sleeps can never exceed the step limit.
          expect(sleeps.length).toBeLessThanOrEqual(stepLimit);
          expect(sleeps.every((ms) => ms === 1000)).toBe(true);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  /**
   * Property: nothing throws on arbitrary text, and every error has a line
   * and no internal token kind names.
   * **Validates: Requirements 9.5, 8.1, 2.5, 2.6**
   */
  const FRAGMENTS = [
    'on', 'end', 'put', 'get', 'into', 'if', 'then', 'else', 'repeat', 'times',
    'go', 'to', 'next', 'previous', 'card', 'answer', 'ask', 'agent',
    'wait', 'seconds', 'second', 'show', 'hide', 'button', 'field',
    'random', '(', ')', 'the', 'number', 'of', 'cards',
    '"x"', '"', '1', '2.5', '-', '+', '*', '/', '&', '=', '<', '>', '@', '#',
    '\n', '\n', ' ', 'foo',
  ];
  const soupArb = fc
    .array(fc.constantFrom(...FRAGMENTS), { maxLength: 25 })
    .map((parts) => parts.join(' '));
  const sourceArb = fc.oneof(soupArb, fc.string({ maxLength: 60 }), fc.string({ unit: 'binary', maxLength: 40 }));

  const KIND_NAMES = [
    'NUMBER', 'STRING', 'IDENT', 'NEWLINE', 'EOF', 'LPAREN', 'RPAREN', 'PLUS',
    'MINUS', 'STAR', 'SLASH', 'AMP', 'EQ', 'LT', 'GT',
  ];

  function checkError(source: string, e: { message: string; line: number | null }): void {
    expect(Number.isInteger(e.line)).toBe(true);
    expect(e.line as number).toBeGreaterThanOrEqual(1);
    for (const kind of KIND_NAMES) {
      if (source.includes(kind)) continue;
      expect(new RegExp(`\\b${kind}\\b`).test(e.message), `"${e.message}" mentions ${kind}`).toBe(false);
    }
  }

  it('tokenize/parse/print/interpret never throw; errors have a line and no token kind names', async () => {
    await fc.assert(
      fc.asyncProperty(sourceArb, async (source) => {
        const tokens = tokenize(source);
        if (!tokens.ok) {
          checkError(source, tokens.error);
          return;
        }
        const parsed = parse(tokens.value);
        if (!parsed.ok) {
          checkError(source, parsed.error);
          return;
        }
        const printed = printProgram(parsed.value);
        expect(typeof printed).toBe('string');
        for (const h of parsed.value) {
          const r = interpret(parsed.value, h.name, stubEnv, 200);
          expect(['ok', 'error', 'stepLimitExceeded']).toContain(r.kind);
          const ra = await interpretAsync(
            parsed.value,
            h.name,
            { ...stubEnv, persona: '', sleep: async () => {} },
            200,
          );
          expect(['ok', 'error', 'stepLimitExceeded']).toContain(ra.kind);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
