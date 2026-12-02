import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadStack } from './stack-serialise';
import { MAX_PERSONA_LENGTH } from './stack-editor';

// Feature: agent-buttons, Property 8: Loaded Buttons with an invalid persona are rejected
// **Validates: Requirements 8.10**

function stackJson(buttonName: string, persona: unknown): string {
  return JSON.stringify({
    id: 's1',
    name: 'Stack',
    backgrounds: [{ id: 'bg1', name: 'Background', fields: [] }],
    cards: [
      {
        id: 'c1',
        name: 'Card',
        backgroundId: 'bg1',
        buttons: [
          {
            id: 'b1',
            name: buttonName,
            rect: { x: 0, y: 0, w: 80, h: 24 },
            style: 'default',
            persona,
          },
        ],
        fields: [],
      },
    ],
    currentCardIndex: 0,
    metadata: {
      createdAt: '2024-01-01T00:00:00.000Z',
      modifiedAt: '2024-01-01T00:00:00.000Z',
    },
  });
}

const buttonNameArb = fc
  .stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,15}$/)
  .filter((s) => s.length > 0);

const nonStringArb = fc.oneof(
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
  fc.array(fc.string(), { maxLength: 3 }),
  fc.dictionary(fc.string({ maxLength: 5 }), fc.string({ maxLength: 5 }), { maxKeys: 3 }),
);

const tooLongArb = fc
  .integer({ min: 1, max: 200 })
  .chain((extra) =>
    fc.string({ minLength: 1, maxLength: 1 }).map((c) => c.repeat(MAX_PERSONA_LENGTH + extra)),
  );

describe('Property 8: invalid persona rejected on load', () => {
  it('rejects non-string persona with an error naming the Button', () => {
    fc.assert(
      fc.property(buttonNameArb, nonStringArb, (name, persona) => {
        const result = loadStack(stackJson(name, persona));
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error.message).toContain(name);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects persona longer than 500 chars with an error naming the Button', () => {
    fc.assert(
      fc.property(buttonNameArb, tooLongArb, (name, persona) => {
        const result = loadStack(stackJson(name, persona));
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error.message).toContain(name);
      }),
      { numRuns: 100 },
    );
  });

  it('accepts a persona of exactly 500 chars (boundary)', () => {
    const result = loadStack(stackJson('Edge', 'x'.repeat(MAX_PERSONA_LENGTH)));
    expect(result.ok).toBe(true);
  });
});
