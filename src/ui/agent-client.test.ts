import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAgentHook } from './agent-client';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('createAgentHook', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('returns the text on a successful response', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ text: 'hello' }));
    expect(await createAgentHook()('hi', '')).toEqual({ ok: true, text: 'hello' });
  });

  it('returns the error message from a non-2xx response with an error body', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Rate limited' }, 429));
    expect(await createAgentHook()('hi', '')).toEqual({ ok: false, message: 'Rate limited' });
  });

  it('returns a failure for a malformed JSON body without throwing', async () => {
    fetchMock.mockResolvedValue(new Response('not json{', { status: 200 }));
    const result = await createAgentHook()('hi', '');
    expect(result.ok).toBe(false);
  });

  it('returns a failure when fetch rejects', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const result = await createAgentHook()('hi', '');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/could not reach/i);
  });

  it('aborts and reports a timeout when the request takes too long', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    const pending = createAgentHook(1000)('hi', '');
    await vi.advanceTimersByTimeAsync(1000);
    const result = await pending;
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/did not respond in time/i);
  });

  it('sends persona only when non-empty', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ text: 'x' }));
    const hook = createAgentHook();
    await hook('hi', 'a pirate');
    await hook('hi', '');
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string));
    expect(bodies[0]).toEqual({ prompt: 'hi', persona: 'a pirate' });
    expect(bodies[1]).toEqual({ prompt: 'hi' });
    expect('persona' in bodies[1]).toBe(false);
  });

  it('posts to the relative /api/agent URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ text: 'x' }));
    await createAgentHook()('hi', '');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/agent');
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('POST');
  });
});

describe('agent-client.ts source', () => {
  const source = readFileSync(new URL('./agent-client.ts', import.meta.url), 'utf8');

  it('contains no absolute URL or LLM provider host', () => {
    expect(source).not.toMatch(/api\.anthropic\.com/i);
    expect(source).not.toMatch(/https?:/i);
    expect(source).not.toMatch(/openai\.com/i);
  });

  it('contains no API key material', () => {
    expect(source).not.toMatch(/api[_-]?key/i);
    expect(source).not.toMatch(/sk-[A-Za-z0-9]/);
    expect(source).not.toMatch(/x-api-key|authorization|bearer/i);
  });
});
