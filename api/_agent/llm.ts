/**
 * Real LLM call via the Perplexity Orchestrator API (OpenAI Chat Completions
 * format), using platform fetch only.
 * Docs: https://docs.perplexity.ai/api-reference/gateway-chat-completions-post
 *
 * Only the answer text ever leaves this module. Provider bodies, reasoning
 * content, usage details and the API key are never returned or logged.
 */
import { demoAnswer } from './demo.js';

export type LlmResult =
  | { ok: true; text: string }
  | { ok: false; status: number; message: string; retryAfterSeconds?: number };

export interface LlmConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export const DEFAULT_BASE_URL = 'https://api.perplexity.ai/orchestrator/v1';
export const MAX_TOKENS = 2048;
export const DEFAULT_SYSTEM_INSTRUCTION =
  'Answer concisely in plain text. When the prompt includes text, use only that text to answer.';
const TIMEOUT_MS = 25_000;
/** Upper bound for a provider Retry-After we repeat to the user. */
const MAX_RETRY_AFTER_SECONDS = 3600;

const MSG_BUSY = 'The agent service is busy. Please try again shortly.';
const MSG_FAILED = 'The agent could not answer. Please try again.';
const MSG_TIMEOUT = 'The agent did not respond in time.';

const DEMO_NOTES: Record<number, string> = {
  401: 'The API key was not accepted, so demo mode answered instead.',
  402: 'The configured model needs a higher usage tier or more credit, so demo mode answered instead.',
  403: 'This account cannot use the configured model, so demo mode answered instead.',
};
const DEMO_NOTE_CREDIT = 'The account is out of credit or quota, so demo mode answered instead.';

const fail = (status: number, message: string, retryAfterSeconds?: number): LlmResult =>
  retryAfterSeconds === undefined
    ? { ok: false, status, message }
    : { ok: false, status, message, retryAfterSeconds };

/**
 * Reads LLM_API_KEY, LLM_MODEL and LLM_BASE_URL. Returns null (demo mode)
 * when the key or model is missing, or the base URL is not an https URL.
 */
export function readLlmConfig(env: Record<string, string | undefined> = process.env): LlmConfig | null {
  const apiKey = (env.LLM_API_KEY ?? '').trim();
  const model = (env.LLM_MODEL ?? '').trim();
  const rawBase = (env.LLM_BASE_URL ?? '').trim() || DEFAULT_BASE_URL;
  if (apiKey === '' || model === '') return null;
  let url: URL;
  try {
    url = new URL(rawBase);
  } catch {
    return null;
  }
  // Never send the key over plain HTTP.
  if (url.protocol !== 'https:') return null;
  return { apiKey, model, baseUrl: rawBase.replace(/\/+$/, '') };
}

/** One system message: the default instruction, then the persona when present. */
export function buildMessages(prompt: string, persona: string): { role: 'system' | 'user'; content: string }[] {
  const system = persona.trim() === '' ? DEFAULT_SYSTEM_INSTRUCTION : `${DEFAULT_SYSTEM_INSTRUCTION}\n\n${persona}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: prompt },
  ];
}

export async function callLlmApi(prompt: string, persona: string, config: LlmConfig): Promise<LlmResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const demo = (note: string): LlmResult => ({ ok: true, text: `${demoAnswer(prompt, persona)} (${note})` });
  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: MAX_TOKENS,
        messages: buildMessages(prompt, persona),
      }),
      signal: controller.signal,
    });
    const status = response.status;
    const demoNote = DEMO_NOTES[status];
    if (demoNote !== undefined) return demo(demoNote);
    if (status < 200 || status > 299) {
      if (await isCreditError(response)) return demo(DEMO_NOTE_CREDIT);
      if (status === 429) {
        const wait = parseRetryAfter(response.headers.get('retry-after'));
        return wait === null
          ? fail(503, MSG_BUSY)
          : fail(503, `The agent service is busy. Please try again in ${wait} seconds.`, wait);
      }
      return fail(502, MSG_FAILED);
    }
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

/** `choices[0].message.content` when it is a non-empty string; null otherwise. */
function extractText(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const choices = (data as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first: unknown = choices[0];
  if (typeof first !== 'object' || first === null) return null;
  const message = (first as { message?: unknown }).message;
  if (typeof message !== 'object' || message === null) return null;
  const content = (message as { content?: unknown }).content;
  return typeof content === 'string' && content.trim() !== '' ? content : null;
}

/**
 * True when the OpenAI-style error envelope `{ error: { type, code, message } }`
 * describes a credit, balance or quota problem. Used only to classify; the
 * provider text is never forwarded.
 */
async function isCreditError(response: Response): Promise<boolean> {
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return false;
  }
  if (typeof data !== 'object' || data === null) return false;
  const error = (data as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { type?: unknown; code?: unknown; message?: unknown };
  const parts = [e.type, e.code, e.message].filter((p): p is string => typeof p === 'string');
  // Matches e.g. insufficient_quota, insufficient_credit, "credit balance is too low".
  return parts.some((p) => /credit|quota|(?:^|[^a-z])balance(?:[^a-z]|$)/i.test(p));
}

/** Retry-After as delta-seconds or an HTTP date; whole seconds in [1, 3600], or null. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | null {
  if (value === null) return null;
  const v = value.trim();
  let seconds: number;
  if (/^\d+$/.test(v)) {
    seconds = Number(v);
  } else {
    // HTTP-date form, e.g. "Wed, 21 Oct 2026 07:28:00 GMT"; bare numbers like "-5" are junk.
    if (!/^[A-Za-z]{3}, /.test(v)) return null;
    const date = Date.parse(v);
    if (Number.isNaN(date)) return null;
    seconds = Math.ceil((date - now) / 1000);
  }
  if (!Number.isFinite(seconds)) return null;
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, seconds));
}

/** fetch rejects with a TypeError on network failure; JSON parse failures are SyntaxError. */
function isFetchFailure(err: unknown): boolean {
  return !(err instanceof SyntaxError);
}
