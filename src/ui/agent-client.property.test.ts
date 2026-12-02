/**
 * Property-based tests for the agent client.
 *
 * Feature: agent-buttons, Property 14: The agent client never throws and always
 * resolves within the timeout window
 *
 * Validates: Requirements 10.6, 11.2
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import fc from 'fast-check';
import { createAgentHook } from './agent-client';

type Outcome =
  | { kind: 'ok'; text: string }
  | { kind: 'malformed'; body: string }
  | { kind: 'non2xx'; status: number; body: string }
  | { kind: 'reject'; message: string }
  | { kind: 'hang' };

const outcomeArb: fc.Arbitrary<Outcome> = fc.oneof(
  fc.string().map((text): Outcome => ({ kind: 'ok', text })),
  fc.string().map((body): Outcome => ({ kind: 'malformed', body: `{not json${body}` })),
  fc
    .record({ status: fc.integer({ min: 300, max: 599 }), body: fc.oneof(fc.constant('{"error":"nope"}'), fc.string()) })
    .map((r): Outcome => ({ kind: 'non2xx', ...r })),
  fc.string().map((message): Outcome => ({ kind: 'reject', message })),
  fc.constant<Outcome>({ kind: 'hang' }),
);

function fakeFetch(outcome: Outcome): typeof fetch {
  return ((_url: unknown, init?: RequestInit) => {
    switch (outcome.kind) {
      case 'ok':
        return Promise.resolve(new Response(JSON.stringify({ text: outcome.text }), { status: 200 }));
      case 'malformed':
        return Promise.resolve(new Response(outcome.body, { status: 200 }));
      case 'non2xx':
        return Promise.resolve(new Response(outcome.body, { status: outcome.status }));
      case 'reject':
        return Promise.reject(new Error(outcome.message));
      case 'hang':
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        });
    }
  }) as typeof fetch;
}

describe('Property 14: agent client never throws and resolves within the timeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('always resolves to an AgentHookResult within timeoutMs plus a small margin', async () => {
    await fc.assert(
      fc.asyncProperty(
        outcomeArb,
        fc.integer({ min: 1, max: 30_000 }),
        fc.string(),
        fc.string(),
        async (outcome, timeoutMs, prompt, persona) => {
          vi.stubGlobal('fetch', fakeFetch(outcome));
          const hook = createAgentHook(timeoutMs);
          let settled: { value: unknown } | { error: unknown } | null = null;
          hook(prompt, persona).then(
            (value) => (settled = { value }),
            (error) => (settled = { error }),
          );
          await vi.advanceTimersByTimeAsync(timeoutMs + 50);
          expect(settled).not.toBeNull();
          expect(settled).not.toHaveProperty('error');
          const result = (settled as unknown as { value: { ok: boolean; text?: string; message?: string } }).value;
          if (result.ok) {
            expect(outcome.kind).toBe('ok');
            expect(typeof result.text).toBe('string');
          } else {
            expect(outcome.kind).not.toBe('ok');
            expect(typeof result.message).toBe('string');
            expect(result.message!.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
