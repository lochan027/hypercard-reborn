/**
 * Feature: author-mode, Property 3: Deleting an existing object removes exactly that object
 *
 * **Validates: Requirements 5.4**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { deleteObject } from '../stack-editor';
import { validateStack } from '../stack-validate';
import type { Stack, Card, Button, Field, Rect } from '../stack-types';

// ── Arbitraries (same style as stack-serialise.property.test.ts) ─────────────

const nameArb = fc.string({ minLength: 1, maxLength: 20 });

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: 0, max: 400 }),
  y: fc.integer({ min: 0, max: 300 }),
  w: fc.integer({ min: 1, max: 100 }),
  h: fc.integer({ min: 1, max: 40 }),
});

const buttonArb = (id: string): fc.Arbitrary<Button> =>
  fc.record({
    id: fc.constant(id),
    name: nameArb,
    rect: rectArb,
    style: fc.constantFrom('default', 'transparent', 'checkbox', 'radio') as fc.Arbitrary<Button['style']>,
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  });

const fieldArb = (id: string): fc.Arbitrary<Field> =>
  fc.record({
    id: fc.constant(id),
    name: nameArb,
    rect: rectArb,
    text: fc.string({ maxLength: 100 }),
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  });

/** Card with globally unique ids derived from its index; object counts given. */
function cardArb(index: number, minObjects: number): fc.Arbitrary<Card> {
  return fc
    .tuple(
      fc.integer({ min: 0, max: 4 }),
      fc.integer({ min: 0, max: 4 }),
    )
    .filter(([b, f]) => b + f >= minObjects)
    .chain(([b, f]) =>
      fc.record({
        id: fc.constant(`card-${index}`),
        name: nameArb,
        backgroundId: fc.constant('bg-0'),
        script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
        buttons: fc.tuple(...Array.from({ length: b }, (_, i) => buttonArb(`c${index}-b${i}`))) as fc.Arbitrary<Button[]>,
        fields: fc.tuple(...Array.from({ length: f }, (_, i) => fieldArb(`c${index}-f${i}`))) as fc.Arbitrary<Field[]>,
      }),
    );
}

/** Valid Stack whose current card has at least one object. */
const stackArb: fc.Arbitrary<Stack> = fc
  .integer({ min: 1, max: 4 })
  .chain((n) =>
    fc.integer({ min: 0, max: n - 1 }).chain((cur) =>
      fc
        .tuple(...Array.from({ length: n }, (_, i) => cardArb(i, i === cur ? 1 : 0)))
        .map(
          (cards): Stack => ({
            id: 'stack',
            name: 'Test',
            backgrounds: [{ id: 'bg-0', name: 'Background', fields: [] }],
            cards,
            currentCardIndex: cur,
            metadata: {
              createdAt: '2024-01-01T00:00:00.000Z',
              modifiedAt: '2024-01-01T00:00:00.000Z',
            },
          }),
        ),
    ),
  );

/** Stack plus the id of a random object on its current card. */
const stackAndTargetArb = stackArb.chain((stack) => {
  const card = stack.cards[stack.currentCardIndex];
  const ids = [...card.buttons.map((b) => b.id), ...card.fields.map((f) => f.id)];
  return fc.constantFrom(...ids).map((objectId) => ({ stack, objectId }));
});

describe('Feature: author-mode, Property 3: Deleting an existing object removes exactly that object', () => {
  it('removes only the targeted object and leaves everything else unchanged', () => {
    fc.assert(
      fc.property(stackAndTargetArb, ({ stack, objectId }) => {
        expect(validateStack(stack).ok).toBe(true);
        const before = structuredClone(stack);
        const card = stack.cards[stack.currentCardIndex];

        const res = deleteObject(stack, card.id, objectId);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const next = res.value;

        // Input not mutated.
        expect(stack).toEqual(before);

        // Object gone from the current card.
        const nextCard = next.cards[stack.currentCardIndex];
        expect(nextCard.buttons.some((b) => b.id === objectId)).toBe(false);
        expect(nextCard.fields.some((f) => f.id === objectId)).toBe(false);

        // Other objects on the card unchanged (and in order).
        expect(nextCard.buttons).toEqual(card.buttons.filter((b) => b.id !== objectId));
        expect(nextCard.fields).toEqual(card.fields.filter((f) => f.id !== objectId));
        expect({ ...nextCard, buttons: [], fields: [] }).toEqual({ ...card, buttons: [], fields: [] });

        // Other cards and stack-level data unchanged.
        expect(next.cards.length).toBe(stack.cards.length);
        next.cards.forEach((c, i) => {
          if (i !== stack.currentCardIndex) expect(c).toEqual(stack.cards[i]);
        });
        expect({ ...next, cards: [] }).toEqual({ ...stack, cards: [] });
      }),
      { numRuns: 100 },
    );
  });
});
