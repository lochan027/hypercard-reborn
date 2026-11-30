/**
 * Feature: author-mode, Property 5: Deleting a card is allowed above one card and refused at one card
 *
 * Validates: Requirements 5.7, 5.8
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { deleteCard } from '../stack-editor';
import type { Stack, Background, Card, Button, Field, Rect } from '../stack-types';

// ── Arbitraries (same style as stack-serialise.property.test.ts) ─────────────

const idArb: fc.Arbitrary<string> = fc.string({ minLength: 1, maxLength: 20 });

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: 0, max: 400 }),
  y: fc.integer({ min: 0, max: 300 }),
  w: fc.integer({ min: 0, max: 100 }),
  h: fc.integer({ min: 0, max: 100 }),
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

const background: Background = { id: 'bg', name: 'bg', fields: [] };

/** Valid stack with `minCards`..`maxCards` cards that have unique ids. */
function stackArb(minCards: number, maxCards: number): fc.Arbitrary<Stack> {
  return fc
    .array(
      fc.record({
        name: idArb,
        buttons: fc.array(buttonArb, { maxLength: 3 }),
        fields: fc.array(fieldArb, { maxLength: 3 }),
      }),
      { minLength: minCards, maxLength: maxCards },
    )
    .chain((parts) => {
      const cards: Card[] = parts.map((p, i) => ({
        id: `card-${i}`,
        name: p.name,
        backgroundId: background.id,
        buttons: p.buttons,
        fields: p.fields,
      }));
      return fc.integer({ min: 0, max: cards.length - 1 }).map(
        (currentCardIndex): Stack => ({
          id: 'stack-delete-card-test',
          name: 'Delete Card Test Stack',
          backgrounds: [background],
          cards,
          currentCardIndex,
          metadata: {
            createdAt: '2024-01-01T00:00:00.000Z',
            modifiedAt: '2024-01-01T00:00:00.000Z',
          },
        }),
      );
    });
}

describe('Feature: author-mode, Property 5: Deleting a card is allowed above one card and refused at one card', () => {
  /** Validates: Requirements 5.7 */
  it('with more than one card, deleting the current card removes exactly it and keeps the index in bounds', () => {
    fc.assert(
      fc.property(stackArb(2, 6), (stack) => {
        const current = stack.cards[stack.currentCardIndex];
        const res = deleteCard(stack, current.id);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const next = res.value;
        expect(next.cards.length).toBe(stack.cards.length - 1);
        expect(next.cards.some((c) => c.id === current.id)).toBe(false);
        expect(next.currentCardIndex).toBeGreaterThanOrEqual(0);
        expect(next.currentCardIndex).toBeLessThan(next.cards.length);
      }),
      { numRuns: 100 },
    );
  });

  /** Validates: Requirements 5.8 */
  it('with exactly one card, deleteCard returns an error and leaves the stack unchanged', () => {
    fc.assert(
      fc.property(stackArb(1, 1), (stack) => {
        const before = structuredClone(stack);
        const res = deleteCard(stack, stack.cards[0].id);
        expect(res.ok).toBe(false);
        expect(stack).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });
});
