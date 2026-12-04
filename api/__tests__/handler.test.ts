// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handler, { type AgentHttpRequest, type AgentHttpResponse } from '../agent.js'
import { callLlmApi, DEFAULT_SYSTEM_INSTRUCTION, type LlmConfig } from '../_agent/llm.js'
import { rateLimiter } from '../_agent/rate-limit.js'

const SECRET = 'sk-secret-key-123'
const MODEL = 'test-vendor/test-model'
const CONFIG: LlmConfig = { apiKey: SECRET, model: MODEL, baseUrl: 'https://llm.test/v1' }

interface Captured {
  status: number
  body: unknown
  headers: Record<string, string>
}

function makeRes(): { res: AgentHttpResponse; out: Captured } {
  const out: Captured = { status: 0, body: undefined, headers: {} }
  const res: AgentHttpResponse = {
    status(code) {
      out.status = code
      return res
    },
    json(body) {
      out.body = body
    },
    setHeader(name, value) {
      out.headers[name] = value
    },
  }
  return { res, out }
}

function makeReq(body: unknown, method = 'POST'): AgentHttpRequest {
  return { method, body, headers: { 'x-forwarded-for': '1.2.3.4' } }
}

async function call(body: unknown, method = 'POST'): Promise<Captured> {
  const { res, out } = makeRes()
  await handler(makeReq(body, method), res)
  return out
}

function llmOk(text = 'hello from llm'): Response {
  return new Response(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content: text } }] }), {
    status: 200,
  })
}

let fetchMock: ReturnType<typeof vi.fn>
const ENV_NAMES = ['LLM_API_KEY', 'LLM_MODEL', 'LLM_BASE_URL'] as const
const originalEnv = Object.fromEntries(ENV_NAMES.map((n) => [n, process.env[n]]))

beforeEach(() => {
  rateLimiter.reset()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  process.env.LLM_API_KEY = SECRET
  process.env.LLM_MODEL = MODEL
  delete process.env.LLM_BASE_URL
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const n of ENV_NAMES) {
    const v = originalEnv[n]
    if (v === undefined) delete process.env[n]
    else process.env[n] = v
  }
  rateLimiter.reset()
})

describe('handler', () => {
  it('rejects non-POST with 405', async () => {
    for (const m of ['GET', 'PUT', 'DELETE']) {
      const out = await call({ prompt: 'hi' }, m)
      expect(out.status).toBe(405)
    }
    const { res, out } = makeRes()
    await handler({ body: { prompt: 'hi' }, headers: {} }, res)
    expect(out.status).toBe(405)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns 200 with text for a valid request', async () => {
    fetchMock.mockResolvedValue(llmOk('answer'))
    const out = await call({ prompt: 'hi', persona: 'pirate' })
    expect(out.status).toBe(200)
    expect(out.body).toEqual({ text: 'answer' })
  })

  it('uses demo mode without LLM_API_KEY and never calls fetch', async () => {
    delete process.env.LLM_API_KEY
    const out = await call({ prompt: 'hi' })
    expect(out.status).toBe(200)
    expect((out.body as { text: string }).text.startsWith('[demo]')).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('treats an empty LLM_API_KEY as demo mode', async () => {
    process.env.LLM_API_KEY = ''
    const out = await call({ prompt: 'hi' })
    expect((out.body as { text: string }).text.startsWith('[demo]')).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('makes exactly one real call when the key is present', async () => {
    fetchMock.mockResolvedValue(llmOk())
    await call({ prompt: 'hi' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('never exposes the API key in responses', async () => {
    fetchMock.mockResolvedValueOnce(llmOk())
    const ok = await call({ prompt: 'hi' })
    expect(JSON.stringify(ok)).not.toContain(SECRET)
    for (const status of [401, 429, 500]) {
      fetchMock.mockResolvedValueOnce(new Response('{}', { status }))
      const out = await call({ prompt: 'hi' })
      expect(JSON.stringify(out)).not.toContain(SECRET)
    }
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect(JSON.stringify(await call({ prompt: 'hi' }))).not.toContain(SECRET)
  })

  it('maps LLM failures to error responses with non-empty messages', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }))
    const out = await call({ prompt: 'hi' })
    expect(out.status).toBe(502)
    expect((out.body as { error: string }).error.length).toBeGreaterThan(0)
  })

  it('validation failure consumes no rate limit allowance and makes no fetch', async () => {
    const spy = vi.spyOn(rateLimiter, 'check')
    const out = await call({ prompt: '   ' })
    expect(out.status).toBe(400)
    expect(spy).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    const big = await call({ prompt: 'x'.repeat(2001) })
    expect(big.status).toBe(413)
    expect(spy).not.toHaveBeenCalled()
    // All 10 allowances still available afterwards.
    fetchMock.mockImplementation(async () => llmOk())
    for (let i = 0; i < 10; i++) expect((await call({ prompt: 'hi' })).status).toBe(200)
  })

  it('returns 429 with Retry-After on the 11th request', async () => {
    fetchMock.mockImplementation(async () => llmOk())
    for (let i = 0; i < 10; i++) expect((await call({ prompt: 'hi' })).status).toBe(200)
    const out = await call({ prompt: 'hi' })
    expect(out.status).toBe(429)
    expect(Number(out.headers['Retry-After'])).toBeGreaterThanOrEqual(1)
    expect(fetchMock).toHaveBeenCalledTimes(10)
  })
})

describe('callLlmApi', () => {
  function sentBody(): Record<string, unknown> {
    const init = fetchMock.mock.calls[0]?.[1] as { body: string }
    return JSON.parse(init.body) as Record<string, unknown>
  }

  it('returns the text of a successful response', async () => {
    fetchMock.mockResolvedValue(llmOk('abc'))
    expect(await callLlmApi('p', '', CONFIG)).toEqual({ ok: true, text: 'abc' })
  })

  it('sends the default instruction as system content even without a persona', async () => {
    fetchMock.mockResolvedValue(llmOk())
    await callLlmApi('p', '', CONFIG)
    expect(sentBody().messages).toEqual([
      { role: 'system', content: DEFAULT_SYSTEM_INSTRUCTION },
      { role: 'user', content: 'p' },
    ])
    expect('system' in sentBody()).toBe(false)
  })

  it.each([
    [429, 503],
    [400, 502],
    [500, 502],
    [529, 502],
  ])('maps upstream %i to %i', async (upstream, expected) => {
    fetchMock.mockResolvedValue(new Response('{}', { status: upstream }))
    const r = await callLlmApi('p', '', CONFIG)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.status).toBe(expected)
      expect(r.message).not.toBe('')
      expect(r.message).not.toContain(SECRET)
    }
  })

  it('maps an unreadable body to 502', async () => {
    fetchMock.mockResolvedValue(new Response('not json', { status: 200 }))
    const r = await callLlmApi('p', '', CONFIG)
    expect(r).toMatchObject({ ok: false, status: 502 })
  })

  it('maps a response without text to 502', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ choices: [] }), { status: 200 }))
    expect(await callLlmApi('p', '', CONFIG)).toMatchObject({ ok: false, status: 502 })
  })

  it('maps network failure to 504', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    expect(await callLlmApi('p', '', CONFIG)).toMatchObject({ ok: false, status: 504 })
  })

  it('maps abort to 504', async () => {
    fetchMock.mockRejectedValue(new DOMException('aborted', 'AbortError'))
    expect(await callLlmApi('p', '', CONFIG)).toMatchObject({ ok: false, status: 504 })
  })
})
