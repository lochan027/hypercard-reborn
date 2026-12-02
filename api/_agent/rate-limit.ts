/** Per-IP request limiting for the agent endpoint (Requirements 4.1-4.6). */

export const WINDOW_MS = 60_000;
export const MAX_REQUESTS_PER_WINDOW = 10;
export const MAX_TRACKED_IPS = 1000;

/** Minimal structural request type so this module does not need @vercel/node. */
export interface IpRequest {
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string | undefined } | null;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** First `x-forwarded-for` entry, else the connection address, else "unknown". */
export function clientIp(req: IpRequest): string {
  const header = req.headers['x-forwarded-for'];
  const raw = Array.isArray(header) ? header[0] : header;
  if (typeof raw === 'string') {
    const first = raw.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.socket?.remoteAddress || 'unknown';
}

// Map preserves insertion order, so the first key is the oldest tracked IP.
const hits = new Map<string, number[]>();

export const rateLimiter = {
  check(ip: string, now: number = Date.now()): RateLimitResult {
    const cutoff = now - WINDOW_MS;
    const existing = hits.get(ip);
    const recent = existing ? existing.filter((t) => t > cutoff) : [];

    if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
      hits.set(ip, recent);
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }

    recent.push(now);
    if (!existing) {
      while (hits.size >= MAX_TRACKED_IPS) {
        const oldestIp = hits.keys().next().value;
        if (oldestIp === undefined) break;
        hits.delete(oldestIp);
      }
    }
    hits.set(ip, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  },

  /** Clears all state. Intended for tests. */
  reset(): void {
    hits.clear();
  },
};
