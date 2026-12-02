/**
 * Feature: stack-library, Property 1: Save then load round-trips
 *
 * **Validates: Requirements 3.1, 5.1**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { saveToStorage, loadFromStorage, STORAGE_KEY, type StorageLike } from './stack-storage';
import type { Stack, Background, Card, Button, Field, Rect, BackgroundField } from '../engine/stack-types';

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

const idArb = fc.string({ minLength: 1, maxLength: 20 });
const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: -10_000, max: 10_000 }),
  y: fc.integer({ min: -10_000, max: 10_000 }),
  w: fc.integer({ min: 0, max: 5_000 }),
  h: fc.integer({ min: 0, max: 5_000 }),
});
const scriptArb = fc.option(fc.string({ maxLength: 50 }), { nil: undefined });
const bgFieldArb: fc.Arbitrary<BackgroundField> = fc.record({ id: idArb, name: idArb, rect: rectArb });
const backgroundArb: fc.Arbitrary<Background> = fc.record({
  id: idArb,
  name: idArb,
  script: scriptArb,
  fields: fc.array(bgFieldArb, { maxLength: 3 }),
});
const buttonArb: fc.Arbitrary<Button> = fc.record({
  id: idArb,
  name: idArb,
  rect: rectArb,
  style: fc.constantFrom('default', 'transparent', 'checkbox', 'radio') as fc.Arbitrary<Button['style']>,
  script: scriptArb,
});
const fieldArb: fc.Arbitrary<Field> = fc.record({
  id: idArb,
  name: idArb,
  rect: rectArb,
  text: fc.string({ maxLength: 100 }),
  script: scriptArb,
});
const cardArb = (backgroundId: string): fc.Arbitrary<Card> =>
  fc.record({
    id: idArb,
    name: idArb,
    backgroundId: fc.constant(backgroundId),
    script: scriptArb,
    buttons: fc.array(buttonArb, { maxLength: 3 }),
    fields: fc.array(fieldArb, { maxLength: 3 }),
  });

const validStackArb: fc.Arbitrary<Stack> = fc
  .array(backgroundArb, { minLength: 1, maxLength: 3 })
  .chain((backgrounds) =>
    fc
      .array(
        fc.integer({ min: 0, max: backgrounds.length - 1 }).chain((i) => cardArb(backgrounds[i].id)),
        { maxLength: 4 },
      )
      .chain((cards) =>
        (cards.length === 0 ? fc.constant(0) : fc.integer({ min: 0, max: cards.length - 1 })).map(
          (currentCardIndex): Stack => ({
            id: 'stack-storage-test',
            name: 'Storage Test Stack',
            backgrounds,
            cards,
            currentCardIndex,
            script: undefined,
            metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
          }),
        ),
      ),
  );

describe('stack-storage — Property 1: Save then load round-trips', () => {
  it('saveToStorage returns true and loadFromStorage returns a deeply equal stack', () => {
    fc.assert(
      fc.property(validStackArb, (stack) => {
        const storage = memoryStorage();
        expect(saveToStorage(stack, storage)).toBe(true);
        expect(storage.getItem(STORAGE_KEY)).not.toBeNull();
        expect(loadFromStorage(storage)).toEqual(stack);
      }),
      { numRuns: 100 },
    );
  });
});
