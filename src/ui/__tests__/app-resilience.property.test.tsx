/**
 * Feature: stack-library, Property 2: Bad storage never crashes and falls back to the default (app part)
 *
 * **Validates: Requirements 5.2, 5.4**
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import * as fc from 'fast-check';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';
import { defaultStack } from '../stacks/registry';
import { STORAGE_KEY } from '../stack-storage';
import { saveStack } from '../../engine/index';

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.innerHTML = '';
});

/** Mounts the app, asserts the fallback state, then unmounts. */
function mountAndCheck(): void {
  const container = document.createElement('div');
  container.style.width = '512px';
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    expect(() => {
      act(() => {
        root.render(<BrowseModeApp />);
      });
    }).not.toThrow();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).toContain(defaultStack.name);
    expect(container.textContent).toContain(`Card ${defaultStack.currentCardIndex + 1} of ${defaultStack.cards.length}`);
  } finally {
    act(() => {
      root.unmount();
    });
    container.remove();
  }
}

// Valid stack JSON used as a base for mutations.
const validJson = JSON.parse(saveStack(defaultStack)) as Record<string, unknown>;

const mutatedStackArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom('id', 'name', 'backgrounds', 'cards', 'currentCardIndex', 'metadata'),
    fc.boolean(),
    fc.constantFrom<unknown>(null, 42, true, {}, -1),
  )
  .map(([key, remove, wrong]) => {
    const copy = { ...validJson };
    if (remove) delete copy[key];
    else copy[key] = wrong;
    return JSON.stringify(copy);
  });

const badStorageArb: fc.Arbitrary<string> = fc.oneof(
  fc.string({ maxLength: 200 }),
  fc.string({ maxLength: 100 }).map((s) => '{' + s),
  fc.constantFrom('null', 'true', '42', '"text"', '[]', '{}', '[1,2,3]'),
  fc.jsonValue().map((v) => JSON.stringify(v)),
  mutatedStackArb,
);

describe('BrowseModeApp — Property 2: bad storage falls back to the default stack', () => {
  it('shows the default stack with no prompt for arbitrary bad stored content', () => {
    fc.assert(
      fc.property(badStorageArb, (raw) => {
        localStorage.clear();
        localStorage.setItem(STORAGE_KEY, raw);
        mountAndCheck();
      }),
      { numRuns: 100 },
    );
  });

  it('shows the default stack with no prompt when getItem throws', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 50 }), (message) => {
        localStorage.clear();
        const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
          throw new Error(message);
        });
        try {
          mountAndCheck();
        } finally {
          spy.mockRestore();
        }
      }),
      { numRuns: 100 },
    );
  });
});
