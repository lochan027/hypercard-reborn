/** Real LLM call via the Anthropic Messages API, using platform fetch only. */
export type LlmResult =
  | { ok: true; text: string }
  | { ok: false; status: number; message: string };

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const MODEL = 'claude-sonnet-4-5';
const MAX_TOKENS = 1024;
const TIMEOUT_MS = 25_000;

const MSG_CONFIG = 'The agent service is not configured correctly.';
const MSG_BUSY = 'The agent service is busy. Please try again shortly.';
const MSG_FAILED = 'The agent could not answer. Please try again.';
const MSG_TIMEOUT = 'The agent did not respond in time.';

const fail = (status: number, message: string): LlmResult => ({ ok: false, status, message });

export async function callLlmApi(
  prompt: string,
  persona: string,
  apiKey: string,
): Promise<LlmResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const body: Record<string, unknown> = {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      messages: [{ role: 'user', content: prompt }],
    };
    if (persona !== '') body.system = persona;

    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': API_VERSION,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) return fail(502, MSG_CONFIG);
    if (response.status === 429) return fail(503, MSG_BUSY);
    if (response.status < 200 || response.status > 299) return fail(502, MSG_FAILED);

    const data: unknown = await response.json();
    const text = extractText(data);
    return text === null ? fail(502, MSG_FAILED) : { ok: true, text };
  } catch (err) {
    if (controller.signal.aborted || isFetchFailure(err)) return fail(504, MSG_TIMEOUT);
    // Unreadable body (JSON parse failure) or any other unexpected error.
    return fail(502, MSG_FAILED);
  } finally {
    clearTimeout(timer);
  }
}

/** Concatenate text blocks from `{ content: [{ type: 'text', text }] }`; null if none. */
function extractText(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const content = (data as { content?: unknown }).content;
  if (!Array.isArray(content)) return null;
  let text = '';
  for (const block of content) {
    if (typeof block === 'object' && block !== null) {
      const b = block as { type?: unknown; text?: unknown };
      if (b.type === 'text' && typeof b.text === 'string') text += b.text;
    }
  }
  return text === '' ? null : text;
}

/** fetch rejects with a TypeError on network failure; JSON parse failures are SyntaxError. */
function isFetchFailure(err: unknown): boolean {
  return !(err instanceof SyntaxError);
}
