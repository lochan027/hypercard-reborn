// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { DEMO_ANSWERS, demoAnswer } from '../_agent/demo.js'
import {
  MAX_REQUESTS_PER_WINDOW,
  MAX_TRACKED_IPS,
  WINDOW_MS,
  clientIp,
  rateLimiter,
} from '../_agent/rate-limit.js'
import { MAX_PERSONA_LENGTH, MAX_PROMPT_LENGTH, parseAgentRequest } from '../_agent/validation.js'

describe('parseAgentRequest', () => {
  it('accepts an object body and defaults persona to empty string', () => {
    expect(parseAgentRequest({ prompt: 'hi' })).toEqual({ ok: true, value: { prompt: 'hi', persona: '' } })
  })

  it('accepts a JSON string body with persona', () => {
    const r = parseAgentRequest(JSON.stringify({ prompt: 'hi', persona: 'pirate' }))
    expect(r).toEqual({ ok: true, value: { prompt: 'hi', persona: 'pirate' } })
  })

  it('rejects invalid JSON text with 400', () => {
    const r = parseAgentRequest('{nope')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(400)
  })

  it.each([null, undefined, 42, [], '[]', '"x"', 'null'])('rejects non-object body %j with 400', (body) => {
    const r = parseAgentRequest(body)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(400)
  })

  it.each([{}, { prompt: 5 }, { prompt: null }])('rejects missing/non-string prompt %j with 400', (body) => {
    const r = parseAgentRequest(body)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(400)
  })

  it.each(['', '   ', '\n\t '])('rejects empty/whitespace prompt %j with 400', (prompt) => {
    const r = parseAgentRequest({ prompt })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(400)
  })

  it('accepts a prompt of exactly 2000 chars and rejects 2001 with 413', () => {
    expect(MAX_PROMPT_LENGTH).toBe(2000)
    expect(parseAgentRequest({ prompt: 'a'.repeat(2000) }).ok).toBe(true)
    const r = parseAgentRequest({ prompt: 'a'.repeat(2001) })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(413)
  })

  it('rejects non-string persona with 400', () => {
    const r = parseAgentRequest({ prompt: 'hi', persona: 3 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(400)
  })

  it('enforces the persona length boundary', () => {
    expect(parseAgentRequest({ prompt: 'hi', persona: 'p'.repeat(MAX_PERSONA_LENGTH) }).ok).toBe(true)
    const r = parseAgentRequest({ prompt: 'hi', persona: 'p'.repeat(MAX_PERSONA_LENGTH + 1) })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(400)
  })
})

describe('clientIp', () => {
  it('uses the first x-forwarded-for entry, trimmed', () => {
    expect(clientIp({ headers: { 'x-forwarded-for': ' 1.2.3.4 , 5.6.7.8' } })).toBe('1.2.3.4')
  })

  it('uses the first element of an array header', () => {
    expect(clientIp({ headers: { 'x-forwarded-for': ['9.9.9.9, 8.8.8.8', '7.7.7.7'] } })).toBe('9.9.9.9')
  })

  it('falls back to the socket address', () => {
    expect(clientIp({ headers: {}, socket: { remoteAddress: '10.0.0.1' } })).toBe('10.0.0.1')
    expect(clientIp({ headers: { 'x-forwarded-for': '' }, socket: { remoteAddress: '10.0.0.2' } })).toBe('10.0.0.2')
  })

  it('falls back to "unknown"', () => {
    expect(clientIp({ headers: {} })).toBe('unknown')
    expect(clientIp({ headers: {}, socket: null })).toBe('unknown')
  })
})

describe('rateLimiter', () => {
  beforeEach(() => rateLimiter.reset())

  it('allows up to the limit then rejects', () => {
    for (let i = 0; i < MAX_REQUESTS_PER_WINDOW; i++) {
      expect(rateLimiter.check('a', 1000 + i).allowed).toBe(true)
    }
    expect(rateLimiter.check('a', 1100).allowed).toBe(false)
  })

  it('tracks IPs independently', () => {
    for (let i = 0; i < MAX_REQUESTS_PER_WINDOW; i++) rateLimiter.check('a', 1000)
    expect(rateLimiter.check('a', 1000).allowed).toBe(false)
    expect(rateLimiter.check('b', 1000).allowed).toBe(true)
  })

  it('allows again once the window expires', () => {
    for (let i = 0; i < MAX_REQUESTS_PER_WINDOW; i++) rateLimiter.check('a', 1000)
    expect(rateLimiter.check('a', 1000 + WINDOW_MS - 1).allowed).toBe(false)
    expect(rateLimiter.check('a', 1000 + WINDOW_MS).allowed).toBe(true)
  })

  it('reports a positive Retry-After based on the oldest hit', () => {
    for (let i = 0; i < MAX_REQUESTS_PER_WINDOW; i++) rateLimiter.check('a', 1000)
    const r = rateLimiter.check('a', 1000 + 20_000)
    expect(r.allowed).toBe(false)
    expect(r.retryAfterSeconds).toBe(40)
    expect(rateLimiter.check('a', 1000 + WINDOW_MS - 1).retryAfterSeconds).toBeGreaterThanOrEqual(1)
  })

  it('bounds the number of tracked IPs by evicting the oldest', () => {
    for (let i = 0; i < MAX_REQUESTS_PER_WINDOW; i++) rateLimiter.check('first', 1000)
    expect(rateLimiter.check('first', 1000).allowed).toBe(false)
    for (let i = 0; i < MAX_TRACKED_IPS; i++) rateLimiter.check(`ip-${i}`, 1000)
    // 'first' was evicted, so its history is gone.
    expect(rateLimiter.check('first', 1000).allowed).toBe(true)
  })
})

describe('demoAnswer', () => {
  it('returns a fixed-list answer prefixed with "[demo] "', () => {
    for (const a of DEMO_ANSWERS) expect(a.startsWith('[demo] ')).toBe(true)
    for (const p of ['', 'hello', 'x'.repeat(2000), 'ünï']) {
      const ans = demoAnswer(p, 'persona')
      expect(DEMO_ANSWERS).toContain(ans)
      expect(ans.startsWith('[demo] ')).toBe(true)
    }
  })

  it('is deterministic', () => {
    expect(demoAnswer('q', 'p')).toBe(demoAnswer('q', 'p'))
  })
})
