/**
 * Property: for any sequence of resize and move operations, an object stays
 * inside the 512x342 card and at least MIN_OBJECT_WIDTH x MIN_OBJECT_HEIGHT.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  addButton,
  addField,
  moveObject,
  resizeObject,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  MIN_OBJECT_WIDTH,
  MIN_OBJECT_HEIGHT,
} from '../stack-editor';
import { validateStack } from '../stack-validate';
import type { Stack, Rect } from '../stack-types';

const baseStack: Stack = {
  id: 's',
  name: 'S',
  backgrounds: [{ id: 'bg', name: 'bg', fields: [] }],
  cards: [{ id: 'c', name: 'C', backgroundId: 'bg', buttons: [], fields: [] }],
  currentCardIndex: 0,
  metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
};

const numArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: -2000, max: 2000 }),
  fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  fc.constantFrom(0, 1, 19, 20, 341, 342, 343, 511, 512, 513, 1e15, -1e15),
);

const opArb = fc.oneof(
  fc.record({ kind: fc.constant('move' as const), a: numArb, b: numArb }),
  fc.record({ kind: fc.constant('resize' as const), a: numArb, b: numArb }),
);

function rectOf(stack: Stack, id: string): Rect {
  const card = stack.cards[0];
  return (card.buttons.find((o) => o.id === id) ?? card.fields.find((o) => o.id === id))!.rect;
}

function expectInside(r: Rect): void {
  expect(r.x).toBeGreaterThanOrEqual(0);
  expect(r.y).toBeGreaterThanOrEqual(0);
  expect(r.x + r.w).toBeLessThanOrEqual(CANVAS_WIDTH);
  expect(r.y + r.h).toBeLessThanOrEqual(CANVAS_HEIGHT);
  expect(r.w).toBeGreaterThanOrEqual(MIN_OBJECT_WIDTH);
  expect(r.h).toBeGreaterThanOrEqual(MIN_OBJECT_HEIGHT);
  expect(Number.isInteger(r.x) && Number.isInteger(r.y) && Number.isInteger(r.w) && Number.isInteger(r.h)).toBe(true);
}

describe('resizeObject / moveObject sequences', () => {
  it('keep the object inside the card and above the minimum size', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.array(opArb, { minLength: 1, maxLength: 30 }), (isButton, ops) => {
        const added = (isButton ? addButton : addField)(baseStack, 'c');
        if (!added.ok) throw new Error('add failed');
        let stack = added.value;
        const card = stack.cards[0];
        const id = (isButton ? card.buttons[0] : card.fields[0]).id;
        for (const op of ops) {
          const res =
            op.kind === 'move'
              ? moveObject(stack, 'c', id, op.a, op.b)
              : resizeObject(stack, 'c', id, op.a, op.b);
          expect(res.ok).toBe(true);
          if (!res.ok) return;
          stack = res.value;
          expectInside(rectOf(stack, id));
        }
        expect(validateStack(stack).ok).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('rejects non-finite sizes and leaves the stack unchanged', () => {
    const added = addButton(baseStack, 'c');
    if (!added.ok) throw new Error('add failed');
    const id = added.value.cards[0].buttons[0].id;
    for (const bad of [NaN, Infinity, -Infinity]) {
      const res = resizeObject(added.value, 'c', id, bad, 30);
      expect(res.ok).toBe(false);
    }
    expect(rectOf(added.value, id)).toEqual(added.value.cards[0].buttons[0].rect);
  });

  it('keeps the top-left corner when the new size fits', () => {
    const added = addField(baseStack, 'c');
    if (!added.ok) throw new Error('add failed');
    const id = added.value.cards[0].fields[0].id;
    const moved = moveObject(added.value, 'c', id, 100, 50);
    if (!moved.ok) throw new Error('move failed');
    const res = resizeObject(moved.value, 'c', id, 200, 100);
    expect(res.ok && rectOf(res.value, id)).toEqual({ x: 100, y: 50, w: 200, h: 100 });
    const tiny = resizeObject(moved.value, 'c', id, 1, 1);
    expect(tiny.ok && rectOf(tiny.value, id)).toEqual({ x: 100, y: 50, w: MIN_OBJECT_WIDTH, h: MIN_OBJECT_HEIGHT });
  });
});
