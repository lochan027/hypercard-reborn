// @vitest-environment node
import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import {
  parseAgentRequest,
  MAX_PROMPT_LENGTH,
  MAX_PERSONA_LENGTH,
  type ParseAgentRequestResult,
} from '../_agent/validation.js'

// Feature: agent-buttons, Property 10: Agent endpoint validation rejects bad requests

const validPrompt = fc
  .string({ minLength: 1, maxLength: MAX_PROMPT_LENGTH })
  .filter((s) => s.trim() !== '')
const validPersona = fc.string({ maxLength: MAX_PERSONA_LENGTH })
const whitespace = fc
  .array(fc.constantFrom(' ', '\t', '\n', '\r'), { maxLength: 50 })
  .map((a) => a.join(''))
const nonString = fc.oneof(
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
  fc.array(fc.string(), { maxLength: 3 }),
  fc.dictionary(fc.string({ maxLength: 5 }), fc.string({ maxLength: 5 }), { maxKeys: 3 }),
)

function expectRejected(result: ParseAgentRequestResult): void {
  expect(result.ok).toBe(false)
  if (!result.ok) {
    expect(result.status).toBeGreaterThanOrEqual(400)
    expect(result.status).toBeLessThan(500)
    expect(result.message.length).toBeGreaterThan(0)
  }
}

describe('Property 10: parseAgentRequest validation', () => {
  /** **Validates: Requirements 3.2** */
  it('rejects non-JSON strings and non-object bodies with 400', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string().filter((s) => {
            try {
              JSON.parse(s)
              return false
            } catch {
              return true
            }
          }),
          fc.integer(),
          fc.constant(null),
          fc.constant(undefined),
          fc.array(fc.string(), { maxLength: 3 }),
        ),
        (body) => {
          const r = parseAgentRequest(body)
          expectRejected(r)
          if (!r.ok) expect(r.status).toBe(400)
        },
      ),
    )
  })

  /** **Validates: Requirements 3.3** */
  it('rejects a missing or non-string prompt with 400', () => {
    fc.assert(
      fc.property(fc.option(nonString, { nil: undefined }), validPersona, (prompt, persona) => {
        const r = parseAgentRequest(prompt === undefined ? { persona } : { prompt, persona })
        expectRejected(r)
        if (!r.ok) expect(r.status).toBe(400)
      }),
    )
  })

  /** **Validates: Requirements 3.4** */
  it('rejects empty or whitespace-only prompts with 400', () => {
    fc.assert(
      fc.property(whitespace, (prompt) => {
        const r = parseAgentRequest({ prompt })
        expectRejected(r)
        if (!r.ok) expect(r.status).toBe(400)
      }),
    )
  })

  /** **Validates: Requirements 3.5** */
  it('rejects prompts over 2000 characters with 413', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),
        fc.string({ minLength: 1, maxLength: 1 }).filter((c) => c.trim() !== ''),
        (extra, ch) => {
          const r = parseAgentRequest({ prompt: ch.repeat(MAX_PROMPT_LENGTH + extra) })
          expectRejected(r)
          if (!r.ok) expect(r.status).toBe(413)
        },
      ),
    )
  })

  /** **Validates: Requirements 3.6** */
  it('rejects a non-string persona with 400', () => {
    fc.assert(
      fc.property(validPrompt, nonString, (prompt, persona) => {
        const r = parseAgentRequest({ prompt, persona })
        expectRejected(r)
        if (!r.ok) expect(r.status).toBe(400)
      }),
    )
  })

  /** **Validates: Requirements 3.7** */
  it('rejects personas over 500 characters with 400', () => {
    fc.assert(
      fc.property(validPrompt, fc.integer({ min: 1, max: 300 }), (prompt, extra) => {
        const r = parseAgentRequest({ prompt, persona: 'p'.repeat(MAX_PERSONA_LENGTH + extra) })
        expectRejected(r)
        if (!r.ok) expect(r.status).toBe(400)
      }),
    )
  })

  /** **Validates: Requirements 3.2-3.7** */
  it('accepts valid bodies (object or JSON string) and returns them unchanged', () => {
    fc.assert(
      fc.property(validPrompt, validPersona, fc.boolean(), (prompt, persona, asJson) => {
        const body = { prompt, persona }
        const r = parseAgentRequest(asJson ? JSON.stringify(body) : body)
        expect(r).toEqual({ ok: true, value: { prompt, persona } })
      }),
    )
  })

  /** **Validates: Requirements 3.5** */
  it('accepts a prompt of exactly 2000 characters', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 1 }).filter((c) => c.trim() !== ''),
        (ch) => {
          const prompt = ch.repeat(MAX_PROMPT_LENGTH)
          expect(prompt.length).toBe(2000)
          expect(parseAgentRequest({ prompt })).toEqual({
            ok: true,
            value: { prompt, persona: '' },
          })
        },
      ),
    )
  })
})
