import type { AgentHook } from '../engine';

const UNREADABLE = 'The agent sent back something unreadable. Please try again.';
const FALLBACK = 'The agent could not answer. Please try again.';
const TIMEOUT = 'The agent did not respond in time. Please try again.';
const NETWORK = 'Could not reach the agent. Please check your connection and try again.';

/**
 * Builds the hook used by `ask agent`. Always resolves; never throws.
 * Talks only to the relative `/api/agent` endpoint.
 */
export function createAgentHook(timeoutMs = 20_000): AgentHook {
  return async (prompt, persona) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(persona ? { prompt, persona } : { prompt }),
        signal: controller.signal,
      });
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        if (controller.signal.aborted) return { ok: false, message: TIMEOUT };
        return { ok: false, message: res.ok ? UNREADABLE : FALLBACK };
      }
      const obj = typeof body === 'object' && body !== null ? (body as { text?: unknown; error?: unknown }) : null;
      if (!res.ok || obj === null || typeof obj.text !== 'string') {
        return { ok: false, message: typeof obj?.error === 'string' && obj.error ? obj.error : FALLBACK };
      }
      return { ok: true, text: obj.text };
    } catch {
      return { ok: false, message: controller.signal.aborted ? TIMEOUT : NETWORK };
    } finally {
      clearTimeout(timer);
    }
  };
}
