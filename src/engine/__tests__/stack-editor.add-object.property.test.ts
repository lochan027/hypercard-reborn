/**
 * Feature: author-mode, Property 2: Adding an object increases the object count by one and keeps ids unique
 *
 * **Validates: Requirements 5.2, 5.3**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { addButton, addField } from '../stack-editor';
import type { Stack, Card, Button, Field, Rect } from '../stack-types';

// ── Arbitraries (same style as stack-serialise.property.test.ts) ─────────────

const idArb: fc.Arbitrary<string> = fc.string({ minLength: 1, maxLength: 20 });

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: -10_000, max: 10_000 }),
  y: fc.integer({ min: -10_000, max: 10_000 }),
  w: fc.integer({ min: 0, max: 5_000 }),
  h: fc.integer({ min: 0, max: 5_000 }),
});

const buttonArb: fc.Arbitrary<Button> = fc.record({
  id: idArb,
  name: idArb,
  rect: rectArb,
  style: fc.constantFrom('default', 'transparent', 'checkbox', 'radio') as fc.Arbitrary<Button['style']>,
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
});

const fieldArb: fc.Arbitrary<Field> = fc.record({
  id: idArb,
  name: idArb,
  rect: rectArb,
  text: fc.string({ maxLength: 100 }),
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
});

function cardArb(backgroundId: string): fc.Arbitrary<Card> {
  return fc.record({
    id: idArb,
    name: idArb,
    backgroundId: fc.constant(backgroundId),
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
    buttons: fc.array(buttonArb, { maxLength: 4 }),
    fields: fc.array(fieldArb, { maxLength: 4 }),
  });
}

/** A valid Stack with >= 1 card and distinct card ids, plus the index of a card to edit. */
const stackAndCardIdxArb: fc.Arbitrary<{ stack: Stack; cardIdx: number }> = fc
  .array(cardArb('bg-1'), { minLength: 1, maxLength: 4 })
  .chain((cards) =>
    fc.integer({ min: 0, max: cards.length - 1 }).map((cardIdx) => {
      // Make card ids distinct so lookup by id is unambiguous.
      const uniqueCards = cards.map((c, i) => ({ ...c, id: `card-${i}-${c.id}` }));
      const stack: Stack = {
        id: 'stack-add-object-test',
        name: 'Add Object Test Stack',
        backgrounds: [{ id: 'bg-1', name: 'Background', fields: [] }],
        cards: uniqueCards,
        currentCardIndex: 0,
        script: undefined,
        metadata: {
          createdAt: '2024-01-01T00:00:00.000Z',
          modifiedAt: '2024-01-01T00:00:00.000Z',
        },
      };
      return { stack, cardIdx };
    }),
  );

const CANVAS_W = 512;
const CANVAS_H = 342;

function rectFits(r: Rect): boolean {
  return r.x >= 0 && r.y >= 0 && r.w >= 0 && r.h >= 0 && r.x + r.w <= CANVAS_W && r.y + r.h <= CANVAS_H;
}

describe('Feature: author-mode, Property 2: Adding an object increases the object count by one and keeps ids unique', () => {
  it.each([
    ['addButton', 'buttons', addButton],
    ['addField', 'fields', addField],
  ] as const)('%s grows %s by one with a fresh in-bounds object', (_name, key, add) => {
    fc.assert(
      fc.property(stackAndCardIdxArb, ({ stack, cardIdx }) => {
        const before = stack.cards[cardIdx];
        const result = add(stack, before.id);
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        const after = result.value.cards[cardIdx];
        expect(after.id).toBe(before.id);
        expect(after[key]).toHaveLength(before[key].length + 1);

        // Existing objects are preserved in order; the new one is appended.
        expect(after[key].slice(0, before[key].length)).toEqual(before[key]);
        const added = after[key][after[key].length - 1];

        // Id is unique among all pre-existing ids on the card.
        const existingIds = new Set([...before.buttons, ...before.fields].map((o) => o.id));
        expect(existingIds.has(added.id)).toBe(false);

        // Rect fits within the canvas.
        expect(rectFits(added.rect)).toBe(true);

        // Other cards and the other object array are untouched.
        result.value.cards.forEach((c, i) => {
          if (i !== cardIdx) expect(c).toEqual(stack.cards[i]);
        });
        const otherKey = key === 'buttons' ? 'fields' : 'buttons';
        expect(after[otherKey]).toEqual(before[otherKey]);
      }),
      { numRuns: 100 },
    );
  });
});
