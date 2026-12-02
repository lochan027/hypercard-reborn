import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { interpretAsync } from './interpreter';
import type { AgentHook, AsyncEnvironment, InterpreterResult } from './interpreter';
import type { AskStmt, Container, HandlerDecl, RepeatStmt, Stmt } from './ast';

// Feature: agent-buttons, Property 3: The engine never throws on ask-agent
// programs under any hook behaviour.

function makeEnv(askAgent: AgentHook | undefined): AsyncEnvironment {
  const store = new Map<string, string>();
  return {
    getField: (n) => store.get(`f:${n}`) ?? '',
    setField: (n, v) => void store.set(`f:${n}`, v),
    getButton: (n) => store.get(`b:${n}`) ?? '',
    setButton: (n, v) => void store.set(`b:${n}`, v),
    goToCard: () => {},
    goToNext: () => {},
    goToPrev: () => {},
    showDialog: () => {},
    askAgent,
    persona: 'tester',
  };
}

type Behaviour =
  | { kind: 'resolveOk'; text: string }
  | { kind: 'resolveErr'; message: string }
  | { kind: 'reject'; reason: unknown }
  | { kind: 'throw'; reason: unknown }
  | { kind: 'missing' };

const thrown = fc.oneof(
  fc.string().map((s) => new Error(s)),
  fc.string(),
  fc.integer(),
  fc.constant(undefined),
  fc.constant(null),
);

const behaviourArb: fc.Arbitrary<Behaviour> = fc.oneof(
  fc.string().map((text) => ({ kind: 'resolveOk', text }) as Behaviour),
  fc.string().map((message) => ({ kind: 'resolveErr', message }) as Behaviour),
  thrown.map((reason) => ({ kind: 'reject', reason }) as Behaviour),
  thrown.map((reason) => ({ kind: 'throw', reason }) as Behaviour),
  fc.constant({ kind: 'missing' } as Behaviour),
);

function hookFor(b: Behaviour): AgentHook | undefined {
  switch (b.kind) {
    case 'resolveOk':
      return async () => ({ ok: true, text: b.text });
    case 'resolveErr':
      return async () => ({ ok: false, message: b.message });
    case 'reject':
      return () => Promise.reject(b.reason);
    case 'throw':
      return () => {
        throw b.reason;
      };
    case 'missing':
      return undefined;
  }
}

const containerArb: fc.Arbitrary<Container> = fc.oneof(
  fc.constantFrom('x', 'y', 'it').map((name) => ({ kind: 'VarRef', name }) as Container),
  fc.constantFrom('a', 'b').map((name) => ({ kind: 'FieldRef', name }) as Container),
  fc.constantFrom('go', 'stop').map((name) => ({ kind: 'ButtonRef', name }) as Container),
);

// Prompts include empty / whitespace-only strings to exercise the empty-prompt path.
const askArb: fc.Arbitrary<AskStmt> = fc.record({
  kind: fc.constant('AskStmt' as const),
  expr: fc
    .oneof(fc.string(), fc.constantFrom('', '   ', 'hello'))
    .map((value) => ({ kind: 'StringLit', value }) as AskStmt['expr']),
  container: containerArb,
  line: fc.integer({ min: 1, max: 100 }),
});

const stmtArb: fc.Arbitrary<Stmt> = fc.oneof(
  askArb as fc.Arbitrary<Stmt>,
  fc
    .tuple(fc.integer({ min: 0, max: 3 }), fc.array(askArb, { minLength: 1, maxLength: 2 }))
    .map(
      ([count, body]) =>
        ({
          kind: 'RepeatStmt',
          count: { kind: 'NumberLit', value: count },
          body,
          line: 1,
        }) as RepeatStmt as Stmt,
    ),
);

const programArb = fc
  .array(stmtArb, { minLength: 1, maxLength: 4 })
  .filter((body) => JSON.stringify(body).includes('AskStmt'))
  .map((body): HandlerDecl[] => [{ kind: 'HandlerDecl', name: 'mouseUp', body, line: 1 }]);

describe('Property 3: interpretAsync never throws on ask-agent programs', () => {
  it('always settles to an InterpreterResult and never rejects', async () => {
    await fc.assert(
      fc.asyncProperty(programArb, behaviourArb, async (program, behaviour) => {
        let result: InterpreterResult | undefined;
        let rejected = false;
        try {
          result = await interpretAsync(program, 'mouseUp', makeEnv(hookFor(behaviour)));
        } catch {
          rejected = true;
        }
        expect(rejected).toBe(false);
        expect(result).toBeDefined();
        expect(['ok', 'error']).toContain(result!.kind);
        if (result!.kind === 'error') {
          expect(typeof result!.error.message).toBe('string');
        }
      }),
      { numRuns: 100 },
    );
  });
});
