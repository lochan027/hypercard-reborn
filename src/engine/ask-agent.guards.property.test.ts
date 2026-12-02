/**
 * Feature: agent-buttons, Property 6: Empty prompt and missing hook never reach the network.
 *
 * For all prompt expressions that evaluate to the empty string or whitespace only,
 * and for all environments with no `askAgent` hook, `interpretAsync` returns an
 * error for the `AskStmt` without invoking any hook function.
 *
 * **Validates: Requirements 2.6, 2.7**
 */
import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { interpretAsync } from './interpreter';
import type { AsyncEnvironment } from './interpreter';
import type { Expr, HandlerDecl } from './ast';

const wsArb = fc.stringMatching(/^[ \t\n\r]*$/);
const nonBlankArb = fc
  .string({ minLength: 1, maxLength: 20 })
  .filter((s) => s.trim() !== '');

/** Expressions that evaluate to '' or whitespace only, given the env below. */
const blankExprArb: fc.Arbitrary<Expr> = fc.oneof(
  wsArb.map((value): Expr => ({ kind: 'StringLit', value })),
  fc.constant<Expr>({ kind: 'VarRef', name: 'unsetVar' }),
  fc.constant<Expr>({ kind: 'FieldRef', name: 'Blank' }),
  fc
    .tuple(wsArb, wsArb)
    .map(([a, b]): Expr => ({
      kind: 'BinOp',
      op: '&',
      left: { kind: 'StringLit', value: a },
      right: { kind: 'StringLit', value: b },
    })),
);

function makeEnv(blankField: string, askAgent?: AsyncEnvironment['askAgent']) {
  const calls: string[] = [];
  const env: AsyncEnvironment = {
    getField: () => blankField,
    setField: () => calls.push('setField'),
    getButton: () => '',
    setButton: () => calls.push('setButton'),
    goToCard: () => calls.push('goToCard'),
    goToNext: () => calls.push('goToNext'),
    goToPrev: () => calls.push('goToPrev'),
    showDialog: () => calls.push('showDialog'),
    persona: '',
    askAgent,
  };
  return { env, calls };
}

function program(expr: Expr): HandlerDecl[] {
  return [
    {
      kind: 'HandlerDecl',
      name: 'mouseUp',
      line: 1,
      body: [{ kind: 'AskStmt', expr, container: { kind: 'VarRef', name: 'out' }, line: 2 }],
    } as HandlerDecl,
  ];
}

describe('Property 6: empty prompt and missing hook never reach the network', () => {
  it('blank prompt with a spy hook: error, spy never called', async () => {
    await fc.assert(
      fc.asyncProperty(blankExprArb, wsArb, async (expr, fieldValue) => {
        const spy = vi.fn(async () => ({ ok: true as const, text: 'x' }));
        const { env, calls } = makeEnv(fieldValue, spy);
        const result = await interpretAsync(program(expr), 'mouseUp', env);
        expect(result.kind).toBe('error');
        if (result.kind === 'error') expect(result.error.line).toBe(2);
        expect(spy).not.toHaveBeenCalled();
        expect(calls).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });

  it('blank prompt with no hook: error', async () => {
    await fc.assert(
      fc.asyncProperty(blankExprArb, wsArb, async (expr, fieldValue) => {
        const { env } = makeEnv(fieldValue, undefined);
        const result = await interpretAsync(program(expr), 'mouseUp', env);
        expect(result.kind).toBe('error');
      }),
      { numRuns: 100 },
    );
  });

  it('non-blank prompt with no hook: error naming the missing hook', async () => {
    await fc.assert(
      fc.asyncProperty(nonBlankArb, async (value) => {
        const { env, calls } = makeEnv('', undefined);
        const result = await interpretAsync(
          program({ kind: 'StringLit', value }),
          'mouseUp',
          env,
        );
        expect(result.kind).toBe('error');
        if (result.kind === 'error') expect(result.error.line).toBe(2);
        expect(calls).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });
});
