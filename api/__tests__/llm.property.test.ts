// @vitest-environment node
import { afterEach, describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import { callLlmApi, type LlmConfig } from '../_agent/llm.js';
import handler, { type AgentHttpResponse } from '../agent.js';

const configFor = (apiKey: string): LlmConfig => ({
  apiKey,
  model: 'test-vendor/test-model',
  baseUrl: 'https://llm.test/v1',
});
const BODY_MARKER = 'RAW-BODY-MARKER-9f3a';
const STACK_SMELL = /\n\s+at\s|\bat\s+\S+\s*\(|\.[jt]sx?:\d+|\bError:|\bTypeError\b|\bSyntaxError\b/;

type Scenario =
  | { kind: 'status'; status: number; expected: number }
  | { kind: 'demoStatus'; status: number }
  | { kind: 'credit'; status: number; field: 'type' | 'code' | 'message' }
  | { kind: 'unreadable'; text: string }
  | { kind: 'badShape'; json: unknown }
  | { kind: 'network'; message: string }
  | { kind: 'timeout' };

const statusScenario: fc.Arbitrary<Scenario> = fc
  .oneof(
    fc.constant(429).map((s) => ({ status: s, expected: 503 })),
    fc
      .integer({ min: 300, max: 599 })
      .filter((s) => ![401, 402, 403, 429].includes(s))
      .map((s) => ({ status: s, expected: 502 })),
  )
  .map((s) => ({ kind: 'status' as const, ...s }));

const scenarioArb: fc.Arbitrary<Scenario> = fc.oneof(
  statusScenario,
  fc.constantFrom(401, 402, 403).map((status) => ({ kind: 'demoStatus' as const, status })),
  fc
    .record({
      status: fc.constantFrom(400, 429, 500, 503),
      field: fc.constantFrom('type' as const, 'code' as const, 'message' as const),
    })
    .map((r) => ({ kind: 'credit' as const, ...r })),
  fc.string().map((text) => ({ kind: 'unreadable' as const, text })),
  fc
    .constantFrom<unknown>(
      {},
      [],
      null,
      'str',
      7,
      { content: [] },
      { content: 'x' },
      { content: [{ type: 'image' }] },
      { choices: [] },
      { choices: 'x' },
      { choices: [null] },
      { choices: [{ message: null }] },
      { choices: [{ message: { content: null, refusal: 'no' } }] },
      { choices: [{ message: { content: '' } }] },
      { choices: [{ message: { content: 7 } }] },
    )
    .map((json) => ({ kind: 'badShape' as const, json })),
  fc.string().map((message) => ({ kind: 'network' as const, message })),
  fc.constant({ kind: 'timeout' as const }),
);

const keyArb = fc
  .string({ minLength: 8, maxLength: 24, unit: 'grapheme-ascii' })
  .filter((k) => k.trim() === k && !/[^\x21-\x7e]/.test(k))
  .map((k) => `sk-ant-${k}`);

/** Scenarios that answer with a "[demo]" text instead of an error. */
const isDemo = (s: Scenario): boolean => s.kind === 'demoStatus' || s.kind === 'credit';

function expectedStatus(s: Scenario): number {
  switch (s.kind) {
    case 'demoStatus':
    case 'credit':
      return 200;
    case 'status':
      return s.expected;
    case 'network':
    case 'timeout':
      return 504;
    default:
      return 502;
  }
}

/** Installs a mocked global fetch for the scenario. Secrets are embedded in every failure payload. */
function mockFetch(s: Scenario, key: string): void {
  const secretBody = `${BODY_MARKER} ${key} stack at foo (bar.ts:1:2)`;
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: unknown, init?: { signal?: AbortSignal }) => {
      switch (s.kind) {
        case 'demoStatus':
          return Promise.resolve(new Response(secretBody, { status: s.status }));
        case 'credit': {
          const error = { type: 'x', code: null as string | null, message: secretBody };
          if (s.field === 'type') error.type = 'insufficient_quota';
          else if (s.field === 'code') error.code = 'insufficient_credit';
          else error.message = `Your credit balance is too low. ${secretBody}`;
          return Promise.resolve(new Response(JSON.stringify({ error }), { status: s.status }));
        }
        case 'status':
          return Promise.resolve(new Response(s.status === 304 ? null : secretBody, { status: s.status })) // 304 forbids a body;
        case 'unreadable':
          return Promise.resolve(new Response(`${BODY_MARKER} ${key} ${s.text}{`, { status: 200 }));
        case 'badShape':
          return Promise.resolve(
            new Response(JSON.stringify({ marker: BODY_MARKER, key, shape: s.json, ...(typeof s.json === 'object' && s.json !== null ? s.json : {}) }), {
              status: 200,
            }),
          );
        case 'network': {
          const err = new TypeError(`${s.message} ${key} ${BODY_MARKER}`);
          return Promise.reject(err);
        }
        case 'timeout':
          return new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException(`aborted ${key} ${BODY_MARKER}`, 'AbortError'));
            });
          });
      }
    }),
  );
}

/**
 * Runs `run`. Only the timeout scenario needs fake timers advanced past the 25s limit.
 * Advancing them for other scenarios races body reads (real macrotasks) against the
 * abort timer, which intermittently turned 502 cases into 504.
 */
async function withTimers<T>(s: Scenario, run: () => Promise<T>): Promise<T> {
  if (s.kind !== 'timeout') return run();
  vi.useFakeTimers();
  try {
    const p = run();
    await vi.advanceTimersByTimeAsync(26_000);
    return await p;
  } finally {
    vi.useRealTimers();
  }
}

function leaks(message: string, key: string): boolean {
  return message.includes(key) || message.includes(BODY_MARKER) || STACK_SMELL.test(message);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('LLM failure mapping', () => {
  // Feature: agent-buttons, Property 12: Every LLM_API failure mode maps to a friendly, information-free error
  it('Property 12: callLlmApi maps every failure to the specified status and a safe message', async () => {
    // **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**
    await fc.assert(
      fc.asyncProperty(scenarioArb, keyArb, async (s, key) => {
        mockFetch(s, key);
        const result = await withTimers(s, () => callLlmApi('hello', 'persona', configFor(key)));
        if (isDemo(s)) {
          expect(result.ok).toBe(true);
          if (!result.ok) return;
          expect(result.text.startsWith('[demo] ')).toBe(true);
          expect(leaks(result.text, key)).toBe(false);
          return;
        }
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.status).toBe(expectedStatus(s));
        expect(result.message.trim()).not.toBe('');
        expect(leaks(result.message, key)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('Property 12: the handler returns the mapped status and { error } with no leaked data', async () => {
    // **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**
    let n = 0;
    await fc.assert(
      fc.asyncProperty(scenarioArb, keyArb, async (s, key) => {
        mockFetch(s, key);
        vi.stubEnv('LLM_API_KEY', key);
        vi.stubEnv('LLM_MODEL', 'test-vendor/test-model');
        vi.stubEnv('LLM_BASE_URL', '');
        n += 1;
        const ip = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
        let status = 0;
        let payload: unknown;
        const headers: string[] = [];
        const res: AgentHttpResponse = {
          status(code) {
            status = code;
            return res;
          },
          json(body) {
            payload = body;
          },
          setHeader(name, value) {
            headers.push(`${name}: ${value}`);
          },
        };
        await withTimers(s, () =>
          handler(
            {
              method: 'POST',
              body: { prompt: 'hi', persona: '' },
              headers: {},
              socket: { remoteAddress: ip },
            },
            res,
          ),
        );
        expect(status).toBe(expectedStatus(s));
        expect(JSON.stringify(payload)).not.toContain(key);
        expect(headers.join('\n')).not.toContain(key);
        if (isDemo(s)) {
          const text = (payload as { text?: unknown }).text;
          expect(typeof text).toBe('string');
          expect((text as string).startsWith('[demo] ')).toBe(true);
          expect(leaks(text as string, key)).toBe(false);
          return;
        }
        const error = (payload as { error?: unknown }).error;
        expect(typeof error).toBe('string');
        expect((error as string).trim()).not.toBe('');
        expect(leaks(error as string, key)).toBe(false);
        expect(JSON.stringify(payload)).not.toContain(key);
        expect(headers.join('\n')).not.toContain(key);
      }),
      { numRuns: 100 },
    );
  });
});
