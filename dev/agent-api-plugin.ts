import type { IncomingMessage, ServerResponse } from 'node:http'
import { loadEnv, type Plugin } from 'vite'
import type { AgentHttpResponse } from '../api/agent.ts'

/** Same order of magnitude as Vercel's default; far above the prompt + persona limits. */
const MAX_BODY_BYTES = 64 * 1024

class BodyTooLargeError extends Error {}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new BodyTooLargeError())
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function adaptResponse(res: ServerResponse): AgentHttpResponse {
  const adapted: AgentHttpResponse = {
    status(code) {
      res.statusCode = code
      return adapted
    },
    json(body) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(body))
      return adapted
    },
    setHeader(name, value) {
      res.setHeader(name, value)
      return adapted
    },
  }
  return adapted
}

function sendJsonError(res: ServerResponse, status: number, message: string): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify({ error: message }))
}

/**
 * Dev-server only: serves /api/agent from api/agent.ts so `npm run dev`
 * works without the Vercel CLI. Not used by `vite build` or `vite preview`.
 */
export function agentApiDevPlugin(): Plugin {
  return {
    name: 'hypercard:agent-api-dev',
    // Vitest also runs Vite in serve mode; skip it so tests never see a real .env key.
    apply: (_config, { command, mode }) => command === 'serve' && mode !== 'test' && !process.env.VITEST,
    configResolved(config) {
      // Load .env / .env.local / .env.[mode] into the server process only.
      // Values already set in the shell win. Nothing here reaches import.meta.env.
      const env = loadEnv(config.mode, config.envDir || config.root, '')
      for (const [key, value] of Object.entries(env)) {
        if (process.env[key] === undefined) process.env[key] = value
      }
    },
    configureServer(server) {
      server.middlewares.use('/api/agent', (req, res, next) => {
        // Only exact /api/agent (connect strips the mount path, leaving "/" or "/?...").
        if (req.url !== undefined && !/^\/?(\?|$)/.test(req.url)) {
          next()
          return
        }
        void (async () => {
          try {
            let body: unknown
            if (req.method === 'POST') {
              const raw = await readBody(req)
              try {
                body = raw === '' ? undefined : JSON.parse(raw)
              } catch {
                sendJsonError(res, 400, 'The request body is not valid JSON.')
                return
              }
            }
            // Loaded per request so edits to api/ take effect without a restart.
            const mod = (await server.ssrLoadModule('/api/agent.ts')) as typeof import('../api/agent.ts')
            await mod.default(
              { method: req.method, body, headers: req.headers, socket: req.socket },
              adaptResponse(res),
            )
          } catch (err) {
            if (err instanceof BodyTooLargeError) {
              sendJsonError(res, 413, 'The request body is too large.')
              return
            }
            server.config.logger.error(`[agent-api-dev] ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`)
            if (!res.headersSent) sendJsonError(res, 500, 'The agent could not answer. Please try again.')
          }
        })()
      })
    },
  }
}
