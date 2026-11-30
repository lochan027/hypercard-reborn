/**
 * Feature: author-mode, Property 7: Renaming rejects empty names
 *
 * Validates: Requirements 3.5
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { renameObject } from '../stack-editor';
import type { Stack, Card, Button, Field, Rect } from '../stack-types';

// ── Arbitraries ───────────────────────────────────────────────────────────────

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: 0, max: 400 }),
  y: fc.integer({ min: 0, max: 300 }),
  w: fc.integer({ min: 1, max: 100 }),
  h: fc.integer({ min: 1, max: 40 }),
});

const buttonArb: fc.Arbitrary<Button> = fc.record({
  id: fc.constant(''),
  name: fc.string({ minLength: 1, maxLength: 20 }),
  rect: rectArb,
  style: fc.constantFrom('default', 'transparent', 'checkbox', 'radio') as fc.Arbitrary<Button['style']>,
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
});

const fieldArb: fc.Arbitrary<Field> = fc.record({
  id: fc.constant(''),
  name: fc.string({ minLength: 1, maxLength: 20 }),
  rect: rectArb,
  text: fc.string({ maxLength: 100 }),
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
});

const stackArb: fc.Arbitrary<Stack> = fc
  .array(
    fc.record({
      buttons: fc.array(buttonArb, { maxLength: 3 }),
      fields: fc.array(fieldArb, { maxLength: 3 }),
    }),
    { minLength: 1, maxLength: 3 },
  )
  .map((raw): Stack => {
    const cards: Card[] = raw.map((c, ci) => ({
      id: `card-${ci}`,
      name: `Card ${ci}`,
      backgroundId: 'bg',
      buttons: c.buttons.map((b, i) => ({ ...b, id: `c${ci}-b${i}` })),
      fields: c.fields.map((f, i) => ({ ...f, id: `c${ci}-f${i}` })),
    }));
    return {
      id: 's',
      name: 'S',
      backgrounds: [{ id: 'bg', name: 'bg', fields: [] }],
      cards,
      currentCardIndex: 0,
      metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
    };
  });

/** Empty string or any string made only of whitespace characters. */
const blankNameArb: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(' ', '\t', '\n', '\r', '\v', '\f', '\u00a0', '\u2003', '\u3000', '\ufeff'), {
    maxLength: 12,
  })
  .map((chars) => chars.join(''));

function allTargets(stack: Stack): { cardId: string; id: string }[] {
  const out: { cardId: string; id: string }[] = [];
  for (const card of stack.cards) {
    for (const b of card.buttons) out.push({ cardId: card.id, id: b.id });
    for (const f of card.fields) out.push({ cardId: card.id, id: f.id });
  }
  return out;
}

// ── Property 7 ────────────────────────────────────────────────────────────────

describe('Feature: author-mode, Property 7: Renaming rejects empty names', () => {
  it('empty/whitespace-only names return an error and leave the stack unchanged', () => {
    fc.assert(
      fc.property(stackArb, fc.nat(), blankNameArb, (stack, pick, name) => {
        const targets = allTargets(stack);
        fc.pre(targets.length > 0);
        const { cardId, id } = targets[pick % targets.length];
        const snapshot = structuredClone(stack);

        const res = renameObject(stack, cardId, id, name);

        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.message.length).toBeGreaterThan(0);
        expect(stack).toEqual(snapshot);
      }),
      { numRuns: 100 },
    );
  });
});
