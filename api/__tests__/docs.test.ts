// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const readme = readFileSync(resolve(root, 'README.md'), 'utf8')
const envExample = readFileSync(resolve(root, '.env.example'), 'utf8')

describe('documentation (Requirements 13.1, 13.2)', () => {
  it('README documents LLM_API_KEY, demo mode, limits and rate limit', () => {
    expect(readme).toContain('LLM_API_KEY')
    expect(readme.toLowerCase()).toContain('demo')
    expect(readme).toContain('2000')
    expect(readme).toContain('500')
    expect(readme).toMatch(/10 requests per minute/i)
  })

  it('.env.example has an empty LLM_API_KEY line', () => {
    const lines = envExample.split(/\r?\n/)
    expect(lines).toContain('LLM_API_KEY=')
  })
})
