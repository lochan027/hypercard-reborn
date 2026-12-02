export const MAX_PROMPT_LENGTH = 2000
export const MAX_PERSONA_LENGTH = 500

export interface AgentRequest {
  prompt: string
  persona: string
}

export type ParseAgentRequestResult =
  | { ok: true; value: AgentRequest }
  | { ok: false; status: number; message: string }

function fail(status: number, message: string): ParseAgentRequestResult {
  return { ok: false, status, message }
}

/**
 * Validates an Agent_Request body. A string body is treated as raw JSON text.
 * A missing persona becomes ''. Never throws.
 */
export function parseAgentRequest(body: unknown): ParseAgentRequestResult {
  let data: unknown = body
  if (typeof body === 'string') {
    try {
      data = JSON.parse(body)
    } catch {
      return fail(400, 'Request body must be valid JSON.')
    }
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return fail(400, 'Request body must be a JSON object with a "prompt" string.')
  }

  const record = data as Record<string, unknown>
  const { prompt, persona } = record

  if (typeof prompt !== 'string') {
    return fail(400, 'Request body must include a "prompt" string.')
  }
  if (prompt.trim() === '') {
    return fail(400, 'The prompt must not be empty.')
  }
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return fail(413, `The prompt is too long. The maximum is ${MAX_PROMPT_LENGTH} characters.`)
  }

  if (persona !== undefined) {
    if (typeof persona !== 'string') {
      return fail(400, 'The persona must be a string.')
    }
    if (persona.length > MAX_PERSONA_LENGTH) {
      return fail(400, `The persona is too long. The maximum is ${MAX_PERSONA_LENGTH} characters.`)
    }
  }

  return { ok: true, value: { prompt, persona: typeof persona === 'string' ? persona : '' } }
}
