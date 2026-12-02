// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { DEMO_ANSWERS, demoAnswer } from '../_agent/demo.js';

describe('demoAnswer', () => {
  // Feature: agent-buttons, Property 13: Demo mode is deterministic, marked, and never calls the LLM
  it('Property 13: answer is marked, from the fixed list, and repeatable', () => {
    // **Validates: Requirements 7.2, 7.3, 7.4, 7.6**
    expect(DEMO_ANSWERS.length).toBeGreaterThanOrEqual(5);
    fc.assert(
      fc.property(fc.string(), fc.string(), (prompt, persona) => {
        const first = demoAnswer(prompt, persona);
        const second = demoAnswer(prompt, persona);
        expect(first.startsWith('[demo]')).toBe(true);
        expect(DEMO_ANSWERS).toContain(first);
        expect(second).toBe(first);
      }),
      { numRuns: 100 },
    );
  });
});
