/**
 * Feature: stack-library, Property 2: Bad storage never crashes and falls back to the default
 *
 * **Validates: Requirements 5.2, 5.3, 5.4**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { saveToStorage, loadFromStorage, clearStorage, STORAGE_KEY, type StorageLike } from './stack-storage';
import type { Stack } from '../engine/stack-types';

function memoryStorage(initial?: string): StorageLike {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set(STORAGE_KEY, initial);
  return {
    getItem: (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

const rect = { x: 0, y: 0, w: 10, h: 10 };
const validStack: Stack = {
  id: 's1',
  name: 'Stack',
  backgrounds: [{ id: 'bg1', name: 'BG', script: undefined, fields: [{ id: 'bf1', name: 'BF', rect }] }],
  cards: [
    {
      id: 'c1',
      name: 'Card',
      backgroundId: 'bg1',
      script: undefined,
      buttons: [{ id: 'b1', name: 'Btn', rect, style: 'default', script: undefined }],
      fields: [{ id: 'f1', name: 'Fld', rect, text: 'hi', script: undefined }],
    },
  ],
  currentCardIndex: 0,
  script: undefined,
  metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
};

/** Paths of required fields; mutating any of them must make the stack invalid. */
const requiredPaths: (string | number)[][] = [
  ['id'],
  ['name'],
  ['backgrounds'],
  ['cards'],
  ['currentCardIndex'],
  ['metadata'],
  ['metadata', 'createdAt'],
  ['metadata', 'modifiedAt'],
  ['backgrounds', 0, 'id'],
  ['backgrounds', 0, 'fields'],
  ['backgrounds', 0, 'fields', 0, 'rect'],
  ['cards', 0, 'id'],
  ['cards', 0, 'backgroundId'],
  ['cards', 0, 'buttons'],
  ['cards', 0, 'buttons', 0, 'style'],
  ['cards', 0, 'buttons', 0, 'rect', 'w'],
  ['cards', 0, 'fields'],
  ['cards', 0, 'fields', 0, 'text'],
];

const wrongValueArb = fc.constantFrom<unknown>(null, 42, true, {}, 3.5, -1);

/**
 * Values that are invalid for a rect dimension. 42 is deliberately absent:
 * it is a valid width (validateRect accepts any finite integer >= 0).
 */
const wrongRectDimensionArb = fc.constantFrom<unknown>(null, true, {}, 3.5, -1);

const isRectDimensionPath = (path: (string | number)[]): boolean => path[path.length - 2] === 'rect';

const wrongValueForPath = (path: (string | number)[]): fc.Arbitrary<unknown> =>
  isRectDimensionPath(path) ? wrongRectDimensionArb : wrongValueArb;

const mutatedStackArb: fc.Arbitrary<string> = fc
  .constantFrom(...requiredPaths)
  .chain((path) => fc.tuple(fc.constant(path), fc.boolean(), wrongValueForPath(path)))
  .map(([path, remove, wrong]) => {
    const copy = JSON.parse(JSON.stringify(validStack)) as Record<string, unknown>;
    let node: any = copy;
    for (const key of path.slice(0, -1)) node = node[key];
    const last = path[path.length - 1];
    if (remove) delete node[last];
    else node[last] = wrong;
    return JSON.stringify(copy);
  });

const wrongShapeJsonArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom('null', 'true', '42', '"text"', '[]', '{}', '[1,2,3]'),
  fc.jsonValue().map((v) => JSON.stringify(v)),
);

const badStringArb: fc.Arbitrary<string> = fc.oneof(
  fc.string({ maxLength: 200 }),
  fc.string({ maxLength: 200 }).map((s) => '{' + s),
  wrongShapeJsonArb,
  mutatedStackArb,
);

describe('stack-storage — Property 2: Bad storage never crashes and falls back to the default', () => {
  it('loadFromStorage returns null for corrupt or invalid entries and removes them', () => {
    fc.assert(
      fc.property(badStringArb, (raw) => {
        const storage = memoryStorage(raw);
        expect(() => loadFromStorage(storage)).not.toThrow();
        // Re-seed: the first call already removed the entry.
        const storage2 = memoryStorage(raw);
        expect(loadFromStorage(storage2)).toBeNull();
        expect(storage2.getItem(STORAGE_KEY)).toBeNull();
      }),
      { numRuns: 150 },
    );
  });

  const throwingStorageArb = fc
    .record({ get: fc.boolean(), set: fc.boolean(), remove: fc.boolean(), raw: fc.option(badStringArb, { nil: undefined }) })
    .filter((c) => c.get || c.set || c.remove);

  it('never throws and returns null when getItem/setItem/removeItem throw', () => {
    fc.assert(
      fc.property(throwingStorageArb, ({ get, set, remove, raw }) => {
        const inner = memoryStorage(raw);
        const storage: StorageLike = {
          getItem: (k) => {
            if (get) throw new Error('getItem failed');
            return inner.getItem(k);
          },
          setItem: (k, v) => {
            if (set) throw new Error('setItem failed');
            inner.setItem(k, v);
          },
          removeItem: (k) => {
            if (remove) throw new Error('removeItem failed');
            inner.removeItem(k);
          },
        };
        expect(() => loadFromStorage(storage)).not.toThrow();
        expect(loadFromStorage(storage)).toBeNull();
        expect(() => saveToStorage(validStack, storage)).not.toThrow();
        if (set) expect(saveToStorage(validStack, storage)).toBe(false);
        expect(() => clearStorage(storage)).not.toThrow();
      }),
      { numRuns: 100 },
    );
  });

  it('control: a valid but different rect width (42) still loads', () => {
    const copy = JSON.parse(JSON.stringify(validStack)) as Stack;
    copy.cards[0].buttons[0].rect.w = 42;
    const storage = memoryStorage(JSON.stringify(copy));
    expect(loadFromStorage(storage)).toEqual(copy);
  });

  it('control: the unmutated stack loads successfully', () => {
    const storage = memoryStorage();
    expect(saveToStorage(validStack, storage)).toBe(true);
    expect(loadFromStorage(storage)).toEqual(validStack);
  });
});
