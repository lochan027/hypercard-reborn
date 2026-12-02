// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  MAX_REQUESTS_PER_WINDOW,
  WINDOW_MS,
  rateLimiter,
} from '../_agent/rate-limit.js';

/** Feature: agent-buttons, Property 11 */
describe('rate limiter sliding window', () => {
  beforeEach(() => rateLimiter.reset());

  const eventsArb = fc
    .array(
      fc.record({
        ip: fc.constantFrom('1.1.1.1', '2.2.2.2', '3.3.3.3'),
        gap: fc.oneof(fc.integer({ min: 0, max: 2000 }), fc.integer({ min: 0, max: 30_000 })),
      }),
      { minLength: 1, maxLength: 80 },
    )
    .map((evs) => {
      let t = 1_000_000;
      return evs.map((e) => ({ ip: e.ip, at: (t += e.gap) }));
    });

  /**
   * **Validates: Requirements 4.2, 4.3, 4.4, 4.5**
   */
  it('matches a reference sliding-window counter, independently per IP', () => {
    fc.assert(
      fc.property(eventsArb, (events) => {
        rateLimiter.reset();
        const accepted = new Map<string, number[]>();
        for (const { ip, at } of events) {
          const prior = (accepted.get(ip) ?? []).filter((t) => t > at - WINDOW_MS);
          const expectAllowed = prior.length < MAX_REQUESTS_PER_WINDOW;
          const res = rateLimiter.check(ip, at);
          expect(res.allowed).toBe(expectAllowed);
          if (expectAllowed) {
            prior.push(at);
          } else {
            expect(Number.isInteger(res.retryAfterSeconds)).toBe(true);
            expect(res.retryAfterSeconds).toBeGreaterThan(0);
            expect(res.retryAfterSeconds).toBeLessThanOrEqual(WINDOW_MS / 1000);
          }
          accepted.set(ip, prior);
        }
      }),
      { numRuns: 100 },
    );
  });

  /** **Validates: Requirements 4.3, 4.4, 4.5** */
  it('rejects the 11th request, ignores other IPs, and allows again after expiry', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 20 }),
        (start, extra) => {
          rateLimiter.reset();
          for (let i = 0; i < MAX_REQUESTS_PER_WINDOW; i++) {
            expect(rateLimiter.check('a', start).allowed).toBe(true);
          }
          for (let i = 0; i < extra; i++) {
            const r = rateLimiter.check('a', start + 1);
            expect(r.allowed).toBe(false);
            expect(r.retryAfterSeconds).toBeGreaterThan(0);
          }
          expect(rateLimiter.check('b', start + 1).allowed).toBe(true);
          expect(rateLimiter.check('a', start + WINDOW_MS).allowed).toBe(true);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('allows exactly 10 then rejects the 11th', () => {
    for (let i = 0; i < 10; i++) expect(rateLimiter.check('x', 5000).allowed).toBe(true);
    const r = rateLimiter.check('x', 5000);
    expect(r.allowed).toBe(false);
    expect(r.retryAfterSeconds).toBe(60);
  });
});
