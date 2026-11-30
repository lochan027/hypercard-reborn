/**
 * Feature: author-mode, Property 4: Adding a card inserts one card after the current card with the same background
 *
 * Validates: Requirements 5.6
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { addCard } from '../stack-editor';
import type { Stack, Background, Card, Button, Field, Rect } from '../stack-types';

const idArb: fc.Arbitrary<string> = fc.string({ minLength: 1, maxLength: 20 });

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: 0, max: 400 }),
  y: fc.integer({ min: 0, max: 300 }),
  w: fc.integer({ min: 0, max: 100 }),
  h: fc.integer({ min: 0, max: 40 }),
});

const backgroundArb: fc.Arbitrary<Background> = fc.record({
  id: idArb,
  name: idArb,
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  fields: fc.constant([]),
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
    buttons: fc.array(buttonArb, { maxLength: 3 }),
    fields: fc.array(fieldArb, { maxLength: 3 }),
  });
}

/** Valid stack with ≥1 card, unique card ids, and a valid currentCardIndex. */
const stackArb: fc.Arbitrary<Stack> = fc
  .uniqueArray(backgroundArb, { minLength: 1, maxLength: 3, selector: (b) => b.id })
  .chain((backgrounds) => {
    const anyCard = fc
      .integer({ min: 0, max: backgrounds.length - 1 })
      .chain((i) => cardArb(backgrounds[i].id));
    return fc.array(anyCard, { minLength: 1, maxLength: 5 }).chain((rawCards) => {
      const cards = rawCards.map((c, i) => ({ ...c, id: `card-${i}` }));
      return fc.integer({ min: 0, max: cards.length - 1 }).map(
        (currentCardIndex): Stack => ({
          id: 'stack-add-card',
          name: 'Add Card Test Stack',
          backgrounds,
          cards,
          currentCardIndex,
          script: undefined,
          metadata: {
            createdAt: '2024-01-01T00:00:00.000Z',
            modifiedAt: '2024-01-01T00:00:00.000Z',
          },
        }),
      );
    });
  });

describe('Feature: author-mode, Property 4: Adding a card inserts one card after the current card with the same background', () => {
  /** Validates: Requirements 5.6 */
  it('adds exactly one card right after the referenced card, with the same backgroundId', () => {
    fc.assert(
      fc.property(
        stackArb,
        fc.nat(),
        (stack, n) => {
          const idx = n % stack.cards.length;
          const ref = stack.cards[idx];
          const result = addCard(stack, ref.id);

          expect(result.ok).toBe(true);
          if (!result.ok) return;
          const next = result.value.cards;

          expect(next.length).toBe(stack.cards.length + 1);
          expect(next[idx]).toEqual(ref);
          expect(next[idx + 1].backgroundId).toBe(ref.backgroundId);
          expect(next[idx + 1].id).not.toBe(ref.id);
          expect(stack.cards.map((c) => c.id)).not.toContain(next[idx + 1].id);
          // All original cards keep their relative order.
          expect([...next.slice(0, idx + 1), ...next.slice(idx + 2)]).toEqual(stack.cards);
        },
      ),
      { numRuns: 100 },
    );
  });
});
