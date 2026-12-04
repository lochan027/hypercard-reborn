/**
 * Calls the real /api/agent handler once and prints only the HTTP status and
 * the answer (or error) text. Never prints the key, headers or raw responses.
 *
 * Usage: npm run try-agent [-- "Your prompt"]
 * (`node --env-file=.env` loads LLM_API_KEY, LLM_MODEL and LLM_BASE_URL.)
 */
import { createServer } from 'vite'
import type { AgentHttpResponse } from '../api/agent.ts'

const prompt = process.argv[2] ?? 'Say hello in five words.'

// The api/ sources use NodeNext ".js" import specifiers; Vite resolves them to .ts.
const vite = await createServer({
  configFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
})

let status = 0
let body: unknown
const res: AgentHttpResponse = {
  status(code) {
    status = code
    return res
  },
  json(value) {
    body = value
    return res
  },
  setHeader() {
    return res
  },
}

try {
  const mod = (await vite.ssrLoadModule('/api/agent.ts')) as typeof import('../api/agent.ts')
  await mod.default(
    { method: 'POST', body: { prompt }, headers: {}, socket: { remoteAddress: '127.0.0.1' } },
    res,
  )
  const obj = (typeof body === 'object' && body !== null ? body : {}) as { text?: unknown; error?: unknown }
  const answer = typeof obj.text === 'string' ? obj.text : typeof obj.error === 'string' ? obj.error : ''
  console.log(`HTTP ${status}`)
  console.log(answer)
} catch {
  // Deliberately no error details: they could include request data.
  console.log('try-agent failed before the handler answered.')
  process.exitCode = 1
} finally {
  await vite.close()
}
