import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createBlankStack } from '../stack-new';
import { validateStack } from '../stack-validate';

describe('createBlankStack', () => {
  it('uses the supplied timestamp and the default shape', () => {
    const s = createBlankStack('2024-01-02T03:04:05.000Z');
    expect(s.name).toBe('Untitled');
    expect(s.currentCardIndex).toBe(0);
    expect(s.backgrounds).toHaveLength(1);
    expect(s.cards[0].backgroundId).toBe(s.backgrounds[0].id);
    expect(s.metadata).toEqual({
      createdAt: '2024-01-02T03:04:05.000Z',
      modifiedAt: '2024-01-02T03:04:05.000Z',
    });
  });

  it('defaults to a valid ISO timestamp when none is given', () => {
    const s = createBlankStack();
    expect(new Date(s.metadata.createdAt).toISOString()).toBe(s.metadata.createdAt);
    expect(validateStack(s).ok).toBe(true);
  });

  it('generates distinct ids on each call', () => {
    expect(createBlankStack().id).not.toBe(createBlankStack().id);
  });

  // Feature: stack-library, Property 3: Registry lists only valid stacks
  // **Validates: Requirements 2.5**
  // validateStack requires non-empty metadata timestamps, so the generator is non-empty.
  it('Property 3: output is valid with one empty card for any timestamp string', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), (ts) => {
        const s = createBlankStack(ts);
        expect(validateStack(s).ok).toBe(true);
        expect(s.cards).toHaveLength(1);
        expect(s.cards[0].buttons).toHaveLength(0);
        expect(s.cards[0].fields).toHaveLength(0);
      }),
      { numRuns: 100 },
    );
  });
});
