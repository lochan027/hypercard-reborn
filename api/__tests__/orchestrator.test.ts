// @vitest-environment node
/**
 * Perplexity Orchestrator API integration (mocked fetch only; no network).
 * Request shape per https://docs.perplexity.ai/api-reference/gateway-chat-completions-post
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handler, { type AgentHttpResponse } from '../agent.js'
import {
  DEFAULT_BASE_URL,
  DEFAULT_SYSTEM_INSTRUCTION,
  MAX_TOKENS,
  parseRetryAfter,
  readLlmConfig,
} from '../_agent/llm.js'
import { rateLimiter } from '../_agent/rate-limit.js'

const SECRET = 'pplx-TEST-SECRET-7c1e0b'
const MODEL = 'test-vendor/test-model'
const ENV_NAMES = ['LLM_API_KEY', 'LLM_MODEL', 'LLM_BASE_URL'] as const
const originalEnv = Object.fromEntries(ENV_NAMES.map((n) => [n, process.env[n]]))

interface Out {
  status: number
  body: unknown
  headers: Record<string, string>
}

async function call(body: unknown = { prompt: 'hi' }): Promise<Out> {
  const out: Out = { status: 0, body: undefined, headers: {} }
  const res: AgentHttpResponse = {
    status(code) {
      out.status = code
      return res
    },
    json(b) {
      out.body = b
    },
    setHeader(name, value) {
      out.headers[name] = value
    },
  }
  await handler({ method: 'POST', body, headers: { 'x-forwarded-for': '7.7.7.7' } }, res)
  return out
}

function completion(message: Record<string, unknown>, extra: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-1',
      object: 'chat.completion',
      model: MODEL,
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', ...message } }],
      ...extra,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}

/** Provider error body in the documented OpenAI envelope, with the key planted in it. */
function providerError(status: number, headers: Record<string, string> = {}, message = 'provider says no'): Response {
  return new Response(
    JSON.stringify({ error: { code: null, message: `${message} ${SECRET}`, param: null, type: 'x' } }),
    { status, headers },
  )
}

let fetchMock: ReturnType<typeof vi.fn>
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
  vi.useRealTimers()
  for (const n of ENV_NAMES) {
    const v = originalEnv[n]
    if (v === undefined) delete process.env[n]
    else process.env[n] = v
  }
  rateLimiter.reset()
})

function sent(): { url: string; init: RequestInit; body: Record<string, unknown> } {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  return { url, init, body: JSON.parse(init.body as string) as Record<string, unknown> }
}

describe('request to the Orchestrator API', () => {
  it('POSTs {model, max_tokens, messages} to {base}/chat/completions with a Bearer key', async () => {
    fetchMock.mockResolvedValue(completion({ content: 'ok' }))
    await call({ prompt: 'Summarize this.', persona: 'You are a pirate.' })
    const { url, init, body } = sent()
    expect(url).toBe(`${DEFAULT_BASE_URL}/chat/completions`)
    expect(DEFAULT_BASE_URL).toBe('https://api.perplexity.ai/orchestrator/v1')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' })
    expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model'])
    expect(body.model).toBe(MODEL)
    expect(body.max_tokens).toBe(MAX_TOKENS)
    expect(MAX_TOKENS).toBe(2048)
  })

  it('sends the default instruction then the persona as system content, and the prompt as the user message', async () => {
    fetchMock.mockResolvedValue(completion({ content: 'ok' }))
    await call({ prompt: 'Summarize this.', persona: 'You are a pirate.' })
    const messages = sent().body.messages as { role: string; content: string }[]
    expect(messages).toHaveLength(2)
    expect(messages[0].role).toBe('system')
    expect(messages[0].content).toContain(DEFAULT_SYSTEM_INSTRUCTION)
    expect(messages[0].content).toContain('You are a pirate.')
    expect(messages[0].content.indexOf(DEFAULT_SYSTEM_INSTRUCTION)).toBeLessThan(
      messages[0].content.indexOf('You are a pirate.'),
    )
    expect(messages[1]).toEqual({ role: 'user', content: 'Summarize this.' })
  })

  it('the default instruction asks for concise answers using only provided text', () => {
    expect(DEFAULT_SYSTEM_INSTRUCTION).toMatch(/concise/i)
    expect(DEFAULT_SYSTEM_INSTRUCTION).toMatch(/only that text/i)
  })

  it('honours LLM_BASE_URL and strips trailing slashes', async () => {
    process.env.LLM_BASE_URL = 'https://proxy.example.test/orchestrator/v1/'
    fetchMock.mockResolvedValue(completion({ content: 'ok' }))
    await call()
    expect(sent().url).toBe('https://proxy.example.test/orchestrator/v1/chat/completions')
  })
})

describe('response handling', () => {
  it('returns only choices[0].message.content; never reasoning_content, usage, citations or raw bodies', async () => {
    fetchMock.mockResolvedValue(
      completion(
        { content: 'The answer.', reasoning_content: 'SECRET-REASONING', refusal: null, annotations: [] },
        {
          usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8, completion_tokens_details: { reasoning_tokens: 4 } },
          citations: ['https://cite.example'],
          search_results: [{ url: 'https://sr.example' }],
          system_fingerprint: 'fp',
        },
      ),
    )
    const out = await call()
    expect(out.status).toBe(200)
    expect(out.body).toEqual({ text: 'The answer.' })
    const raw = JSON.stringify(out)
    for (const leaked of ['SECRET-REASONING', 'reasoning', 'usage', 'tokens', 'cite.example', 'sr.example', 'chatcmpl', MODEL]) {
      expect(raw).not.toContain(leaked)
    }
  })

  it('treats a null or empty content as a failure', async () => {
    fetchMock.mockResolvedValueOnce(completion({ content: null, reasoning_content: 'thinking' }))
    expect((await call()).status).toBe(502)
    fetchMock.mockResolvedValueOnce(completion({ content: '   ' }))
    expect((await call()).status).toBe(502)
  })
})

describe('provider errors', () => {
  it.each([401, 402, 403])('%i returns a [demo] answer with a short note instead of an error', async (status) => {
    fetchMock.mockResolvedValue(providerError(status))
    const out = await call()
    expect(out.status).toBe(200)
    const text = (out.body as { text: string }).text
    expect(text.startsWith('[demo] ')).toBe(true)
    expect(text).toMatch(/demo mode answered instead/)
    expect(text).not.toContain('provider says no')
  })

  it('402 note mentions the usage tier', async () => {
    fetchMock.mockResolvedValue(
      providerError(402, {}, "The model 'x/y' requires usage tier 1 or higher, and your organization is on tier 0."),
    )
    const text = ((await call()).body as { text: string }).text
    expect(text).toMatch(/usage tier/)
    expect(text).not.toContain('tier 0')
  })

  it.each([
    ['type', { type: 'insufficient_quota', message: 'x' }],
    ['code', { code: 'insufficient_credit', message: 'x' }],
    ['message', { message: 'Your credit balance is too low.' }],
  ])('a credit/quota error (by %s) returns a [demo] answer', async (_by, error) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error }), { status: 429, headers: { 'retry-after': '5' } }))
    const out = await call()
    expect(out.status).toBe(200)
    expect((out.body as { text: string }).text).toMatch(/^\[demo\] .*out of credit or quota/)
  })

  it('429 includes the Retry-After seconds in the message and header', async () => {
    fetchMock.mockResolvedValue(providerError(429, { 'Retry-After': '17' }))
    const out = await call()
    expect(out.status).toBe(503)
    expect((out.body as { error: string }).error).toBe('The agent service is busy. Please try again in 17 seconds.')
    expect(out.headers['Retry-After']).toBe('17')
  })

  it('429 with an HTTP-date Retry-After is converted to seconds', async () => {
    const when = new Date(Date.now() + 30_000).toUTCString()
    fetchMock.mockResolvedValue(providerError(429, { 'Retry-After': when }))
    const out = await call()
    const secs = Number(/in (\d+) seconds/.exec((out.body as { error: string }).error)?.[1])
    expect(secs).toBeGreaterThanOrEqual(28)
    expect(secs).toBeLessThanOrEqual(31)
  })

  it('429 without Retry-After keeps the generic busy message', async () => {
    fetchMock.mockResolvedValue(providerError(429))
    const out = await call()
    expect(out.status).toBe(503)
    expect((out.body as { error: string }).error).toBe('The agent service is busy. Please try again shortly.')
    expect(out.headers['Retry-After']).toBeUndefined()
  })

  it('times out with the friendly timeout message', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException(`aborted ${SECRET}`, 'AbortError')))
        }),
    )
    const pending = call()
    await vi.advanceTimersByTimeAsync(26_000)
    const out = await pending
    expect(out.status).toBe(504)
    expect(out.body).toEqual({ error: 'The agent did not respond in time.' })
  })

  it('other statuses keep the existing friendly message with no provider text', async () => {
    for (const status of [400, 404, 500, 503]) {
      fetchMock.mockResolvedValueOnce(providerError(status))
      const out = await call()
      expect(out.status).toBe(502)
      expect(out.body).toEqual({ error: 'The agent could not answer. Please try again.' })
    }
  })
})

describe('the API key never leaks', () => {
  it('is absent from every response body, header and console output, success or failure', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    )
    const scenarios: (() => Promise<Response>)[] = [
      async () => completion({ content: 'fine' }),
      async () => providerError(401),
      async () => providerError(402),
      async () => providerError(403),
      async () => providerError(429, { 'Retry-After': '3' }),
      async () => providerError(500),
      async () => new Response(`not json ${SECRET}`, { status: 200 }),
      async () => {
        throw new TypeError(`fetch failed for Bearer ${SECRET}`)
      },
    ]
    for (const scenario of scenarios) {
      fetchMock.mockImplementationOnce(scenario)
      const out = await call()
      expect(JSON.stringify(out.body)).not.toContain(SECRET)
      expect(JSON.stringify(out.headers)).not.toContain(SECRET)
    }
    for (const spy of consoleSpies) {
      for (const args of spy.mock.calls) expect(JSON.stringify(args)).not.toContain(SECRET)
    }
  })
})

describe('demo mode configuration', () => {
  it.each([
    ['LLM_API_KEY missing', { LLM_API_KEY: undefined }],
    ['LLM_API_KEY empty', { LLM_API_KEY: '' }],
    ['LLM_MODEL missing', { LLM_MODEL: undefined }],
    ['LLM_MODEL blank', { LLM_MODEL: '   ' }],
    ['LLM_BASE_URL not https', { LLM_BASE_URL: 'http://api.perplexity.ai/orchestrator/v1' }],
    ['LLM_BASE_URL invalid', { LLM_BASE_URL: 'not a url' }],
  ])('%s keeps the endpoint in demo mode with no provider call', async (_name, env) => {
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    const out = await call()
    expect(out.status).toBe(200)
    expect((out.body as { text: string }).text.startsWith('[demo] ')).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('readLlmConfig uses the default base URL and has no default model', () => {
    expect(readLlmConfig({ LLM_API_KEY: 'k', LLM_MODEL: 'm' })).toEqual({
      apiKey: 'k',
      model: 'm',
      baseUrl: DEFAULT_BASE_URL,
    })
    expect(readLlmConfig({ LLM_API_KEY: 'k' })).toBeNull()
  })
})

describe('parseRetryAfter', () => {
  it('parses seconds and dates, clamps to [1, 3600], and rejects junk', () => {
    expect(parseRetryAfter('0')).toBe(1)
    expect(parseRetryAfter('42')).toBe(42)
    expect(parseRetryAfter('999999')).toBe(3600)
    expect(parseRetryAfter(new Date(0).toUTCString(), 10_000)).toBe(1)
    expect(parseRetryAfter(null)).toBeNull()
    expect(parseRetryAfter('soon')).toBeNull()
    expect(parseRetryAfter('-5')).toBeNull()
  })
})

describe('plain-text answers', () => {
  it('passes an HTML-looking reply through as an unmodified JSON string, not markup', async () => {
    const payload = '<img src=x onerror=alert(1)>'
    fetchMock.mockResolvedValue(completion({ content: payload }))
    const out = await call()
    expect(out.status).toBe(200)
    expect(out.body).toEqual({ text: payload })
    expect(out.headers['Content-Type']).toBeUndefined()
  })
})
