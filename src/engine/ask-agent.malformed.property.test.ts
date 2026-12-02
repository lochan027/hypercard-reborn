/**
 * Property 2: Parser rejects malformed ask-agent statements with a located error
 *
 * For any valid `ask agent "<prompt>" into <container>` statement, dropping the
 * `agent` keyword, the `into` keyword, or the container yields a parser error
 * naming the statement's line and the missing element. The parser never throws.
 *
 * **Validates: Requirements 1.3, 1.4, 1.5**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { tokenize } from './tokenizer';
import { parse } from './parser';

type Drop = 'agent' | 'into' | 'container';

const promptArb = fc.stringMatching(/^[A-Za-z0-9 ]{0,20}$/);
const nameArb = fc.stringMatching(/^[a-z][a-z0-9]{0,8}$/).filter(
  (s) => !['on', 'end', 'ask', 'agent', 'into', 'put', 'get', 'if', 'then', 'else', 'repeat', 'go', 'to', 'answer', 'field', 'button', 'card', 'next', 'previous', 'times', 'while', 'with', 'the', 'is', 'not', 'and', 'or'].includes(s),
);
const containerArb = fc.oneof(
  nameArb,
  nameArb.map((n) => `field "${n}"`),
  nameArb.map((n) => `button "${n}"`),
);
const dropArb = fc.constantFrom<Drop>('agent', 'into', 'container');
// Number of blank/statement lines preceding the ask statement inside the handler.
const paddingArb = fc.integer({ min: 0, max: 4 });

function buildSource(prompt: string, container: string, drop: Drop, padding: number): { source: string; line: number } {
  const parts = [
    'ask',
    ...(drop === 'agent' ? [] : ['agent']),
    `"${prompt}"`,
    ...(drop === 'into' ? [] : ['into']),
    ...(drop === 'container' ? [] : [container]),
  ];
  const lines = ['on mouseUp'];
  for (let i = 0; i < padding; i++) lines.push('  put 1 into x');
  lines.push(`  ${parts.join(' ')}`);
  lines.push('end mouseUp');
  return { source: lines.join('\n'), line: lines.length - 1 };
}

const expectedText: Record<Drop, RegExp> = {
  agent: /'agent'/,
  into: /'into'/,
  container: /target|variable name/,
};

describe('Property 2: Parser rejects malformed ask-agent statements with a located error', () => {
  it('returns an error naming the line and missing element, never throwing', () => {
    fc.assert(
      fc.property(promptArb, containerArb, dropArb, paddingArb, (prompt, container, drop, padding) => {
        const { source, line } = buildSource(prompt, container, drop, padding);
        const tokens = tokenize(source);
        expect(tokens.ok).toBe(true);
        if (!tokens.ok) return;

        let result: ReturnType<typeof parse> | undefined;
        expect(() => {
          result = parse(tokens.value);
        }).not.toThrow();

        expect(result).toBeDefined();
        expect(result!.ok).toBe(false);
        if (result!.ok) return;
        expect(result!.error.line).toBe(line);
        expect(result!.error.message).toMatch(expectedText[drop]);
      }),
      { numRuns: 100 },
    );
  });

  it('well-formed statement still parses (control)', () => {
    const tokens = tokenize('on mouseUp\n  ask agent "hi" into field "out"\nend mouseUp');
    expect(tokens.ok).toBe(true);
    if (!tokens.ok) return;
    expect(parse(tokens.value).ok).toBe(true);
  });
});
