import { demoAnswer } from './_agent/demo.js'
import { callLlmApi, readLlmConfig } from './_agent/llm.js'
import { clientIp, rateLimiter } from './_agent/rate-limit.js'
import { parseAgentRequest } from './_agent/validation.js'

/** Minimal structural request type so we do not depend on @vercel/node. */
export interface AgentHttpRequest {
  method?: string | undefined
  body?: unknown
  headers: Record<string, string | string[] | undefined>
  socket?: { remoteAddress?: string | undefined } | null
}

export interface AgentHttpResponse {
  status(code: number): AgentHttpResponse
  json(body: unknown): unknown
  setHeader(name: string, value: string): unknown
}

/** Writes `{ error: message }`; the message is never empty. */
export function sendError(res: AgentHttpResponse, status: number, message: string): void {
  const safe = message.trim() === '' ? 'The agent could not answer. Please try again.' : message
  res.status(status).json({ error: safe })
}

export default async function handler(req: AgentHttpRequest, res: AgentHttpResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendError(res, 405, 'Only POST is supported.')
    return
  }
  const parsed = parseAgentRequest(req.body)
  if (!parsed.ok) {
    sendError(res, parsed.status, parsed.message)
    return
  }
  const rl = rateLimiter.check(clientIp(req))
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSeconds))
    sendError(res, 429, 'Too many requests. Please wait a bit and try again.')
    return
  }
  const { prompt, persona } = parsed.value
  // Demo mode unless LLM_API_KEY and LLM_MODEL are both set.
  const config = readLlmConfig()
  if (config === null) {
    res.status(200).json({ text: demoAnswer(prompt, persona) })
    return
  }
  const result = await callLlmApi(prompt, persona, config)
  if (!result.ok) {
    if (result.retryAfterSeconds !== undefined) res.setHeader('Retry-After', String(result.retryAfterSeconds))
    sendError(res, result.status, result.message)
    return
  }
  res.status(200).json({ text: result.text })
}
