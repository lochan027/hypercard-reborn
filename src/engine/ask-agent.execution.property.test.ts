/**
 * Feature: agent-buttons, Property 4: Successful ask-agent calls store the
 * answer and continue; failures stop with location.
 *
 * **Validates: Requirements 2.3, 2.4, 2.5**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { interpretAsync } from './interpreter';
import type { AsyncEnvironment, AgentHook } from './interpreter';
import type { HandlerDecl } from './ast';

type Behaviour = 'resolveOk' | 'resolveErr' | 'reject' | 'throw';

function makeEnv(askAgent: AgentHook) {
  const fields = new Map<string, string>();
  const buttons = new Map<string, string>();
  const env: AsyncEnvironment = {
    getField: (n) => fields.get(n) ?? '',
    setField: (n, v) => void fields.set(n, v),
    getButton: (n) => buttons.get(n) ?? '',
    setButton: (n, v) => void buttons.set(n, v),
    goToCard: () => {},
    goToNext: () => {},
    goToPrev: () => {},
    showDialog: () => {},
    askAgent,
    persona: '',
  };
  return { env, fields, buttons };
}

const nameArb = fc.stringMatching(/^[a-z][a-z0-9]{0,8}$/);
const textArb = fc.string({ maxLength: 30 });
const promptArb = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,19}$/);
const lineArb = fc.integer({ min: 1, max: 500 });

describe('Feature: agent-buttons, Property 4: ask-agent success continues, failure stops with line', () => {
  it('stores the answer and runs later statements on success; stops at the AskStmt line on failure', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom<Behaviour>('resolveOk', 'resolveErr', 'reject', 'throw'),
        promptArb,
        textArb,
        nameArb,
        nameArb,
        textArb,
        lineArb,
        fc.string({ minLength: 1, maxLength: 20 }),
        async (behaviour, prompt, answer, targetName, afterName, afterValue, line, errMsg) => {
          const handlers: HandlerDecl[] = [
            {
              kind: 'HandlerDecl',
              name: 'mouseUp',
              line: 1,
              body: [
                {
                  kind: 'AskStmt',
                  expr: { kind: 'StringLit', value: prompt },
                  container: { kind: 'FieldRef', name: targetName },
                  line,
                },
                {
                  kind: 'PutStmt',
                  expr: { kind: 'StringLit', value: afterValue },
                  container: { kind: 'ButtonRef', name: afterName },
                  line: line + 1,
                },
              ],
            },
          ];

          const hook: AgentHook = (_p, _persona) => {
            switch (behaviour) {
              case 'resolveOk':
                return Promise.resolve({ ok: true, text: answer });
              case 'resolveErr':
                return Promise.resolve({ ok: false, message: errMsg });
              case 'reject':
                return Promise.reject(new Error(errMsg));
              case 'throw':
                throw new Error(errMsg);
            }
          };

          const { env, fields, buttons } = makeEnv(hook);
          const result = await interpretAsync(handlers, 'mouseUp', env);

          if (behaviour === 'resolveOk') {
            expect(result.kind).toBe('ok');
            expect(fields.get(targetName)).toBe(answer);
            expect(buttons.get(afterName)).toBe(afterValue);
          } else {
            expect(result.kind).toBe('error');
            if (result.kind === 'error') {
              expect(result.error.line).toBe(line);
              expect(result.error.message).toBe(errMsg);
            }
            expect(fields.has(targetName)).toBe(false);
            expect(buttons.has(afterName)).toBe(false);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
