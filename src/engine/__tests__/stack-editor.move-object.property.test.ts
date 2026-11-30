/**
 * Feature: author-mode, Property 6: Moving an object clamps its position to the
 * canvas and preserves its size
 *
 * Validates: Requirements 6.2, 6.3, 6.4
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { moveObject, CANVAS_WIDTH, CANVAS_HEIGHT } from '../stack-editor';
import type { Stack, Card, Button, Field, Rect } from '../stack-types';

// ── Arbitraries ───────────────────────────────────────────────────────────────

const rectArb = (maxW: number, maxH: number): fc.Arbitrary<Rect> =>
  fc.record({
    x: fc.integer({ min: -10_000, max: 10_000 }),
    y: fc.integer({ min: -10_000, max: 10_000 }),
    w: fc.integer({ min: 0, max: maxW }),
    h: fc.integer({ min: 0, max: maxH }),
  });

const buttonArb = (maxW: number, maxH: number): fc.Arbitrary<Button> =>
  fc.record({
    id: fc.constant(''),
    name: fc.string({ minLength: 1, maxLength: 20 }),
    rect: rectArb(maxW, maxH),
    style: fc.constantFrom('default', 'transparent', 'checkbox', 'radio') as fc.Arbitrary<Button['style']>,
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  });

const fieldArb = (maxW: number, maxH: number): fc.Arbitrary<Field> =>
  fc.record({
    id: fc.constant(''),
    name: fc.string({ minLength: 1, maxLength: 20 }),
    rect: rectArb(maxW, maxH),
    text: fc.string({ maxLength: 100 }),
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  });

/** Requested coordinate: negative, fractional, huge, or ordinary. */
const coordArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  fc.integer({ min: -1000, max: 1000 }),
  fc.constantFrom(-Infinity, Infinity, 1e15, -1e15),
);

/**
 * Stack with one or more cards; object ids are made unique by position
 * so lookup by id is unambiguous. Sizes either fit the canvas or (when
 * `oversized`) may exceed it.
 */
function stackArb(maxW: number, maxH: number): fc.Arbitrary<Stack> {
  const cardArb = fc.record({
    buttons: fc.array(buttonArb(maxW, maxH), { maxLength: 3 }),
    fields: fc.array(fieldArb(maxW, maxH), { maxLength: 3 }),
  });
  return fc.array(cardArb, { minLength: 1, maxLength: 3 }).map((raw): Stack => {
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
}

/** Picks a (card, object) pair that exists in the stack, or null if no objects. */
function pickTarget(stack: Stack, pick: number): { card: Card; id: string } | null {
  const all: { card: Card; id: string }[] = [];
  for (const card of stack.cards) {
    for (const b of card.buttons) all.push({ card, id: b.id });
    for (const f of card.fields) all.push({ card, id: f.id });
  }
  if (all.length === 0) return null;
  return all[pick % all.length];
}

const findRect = (card: Card, id: string): Rect => {
  const o = [...card.buttons, ...card.fields].find((x) => x.id === id);
  if (!o) throw new Error('object missing');
  return o.rect;
};

// ── Property 6 ────────────────────────────────────────────────────────────────

describe('Feature: author-mode, Property 6: Moving an object clamps its position to the canvas and preserves its size', () => {
  it('result rect is in-bounds, integer-positioned, and size-preserving', () => {
    fc.assert(
      fc.property(
        stackArb(CANVAS_WIDTH, CANVAS_HEIGHT),
        fc.nat(),
        coordArb,
        coordArb,
        (stack, pick, x, y) => {
          const target = pickTarget(stack, pick);
          fc.pre(target !== null);
          const { card, id } = target!;
          const before = findRect(card, id);

          const res = moveObject(stack, card.id, id, x, y);
          expect(res.ok).toBe(true);
          if (!res.ok) return;

          const movedCard = res.value.cards.find((c) => c.id === card.id)!;
          const after = findRect(movedCard, id);

          expect(Number.isInteger(after.x)).toBe(true);
          expect(Number.isInteger(after.y)).toBe(true);
          expect(after.x).toBeGreaterThanOrEqual(0);
          expect(after.y).toBeGreaterThanOrEqual(0);
          expect(after.x + after.w).toBeLessThanOrEqual(CANVAS_WIDTH);
          expect(after.y + after.h).toBeLessThanOrEqual(CANVAS_HEIGHT);
          expect(after.w).toBe(before.w);
          expect(after.h).toBe(before.h);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('oversized objects are pinned to 0 on the oversized axis and keep their size (Req 6.3)', () => {
    fc.assert(
      fc.property(
        stackArb(2_000, 2_000),
        fc.nat(),
        coordArb,
        coordArb,
        (stack, pick, x, y) => {
          const target = pickTarget(stack, pick);
          fc.pre(target !== null);
          const { card, id } = target!;
          const before = findRect(card, id);

          const res = moveObject(stack, card.id, id, x, y);
          expect(res.ok).toBe(true);
          if (!res.ok) return;

          const after = findRect(res.value.cards.find((c) => c.id === card.id)!, id);
          expect(after.w).toBe(before.w);
          expect(after.h).toBe(before.h);
          expect(after.x).toBeGreaterThanOrEqual(0);
          expect(after.y).toBeGreaterThanOrEqual(0);
          if (before.w > CANVAS_WIDTH) expect(after.x).toBe(0);
          else expect(after.x + after.w).toBeLessThanOrEqual(CANVAS_WIDTH);
          if (before.h > CANVAS_HEIGHT) expect(after.y).toBe(0);
          else expect(after.y + after.h).toBeLessThanOrEqual(CANVAS_HEIGHT);
        },
      ),
      { numRuns: 100 },
    );
  });
});
