import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { setButtonPersona, MAX_PERSONA_LENGTH } from './stack-editor';
import type { Stack } from './stack-types';

const baseStack: Stack = {
  id: 's',
  name: 'S',
  backgrounds: [{ id: 'bg', name: 'BG', fields: [] }],
  cards: [
    {
      id: 'c1',
      name: 'C1',
      backgroundId: 'bg',
      buttons: [
        {
          id: 'b1',
          name: 'B',
          rect: { x: 0, y: 0, w: 80, h: 24 },
          style: 'default',
          persona: 'old persona',
        },
      ],
      fields: [],
    },
  ],
  currentCardIndex: 0,
  metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
};

describe('Property 9: setButtonPersona length limit and empty-removes rule', () => {
  /** **Validates: Requirements 8.6, 8.7, 8.8** */
  it('non-empty personas up to the limit are stored', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: MAX_PERSONA_LENGTH }), (persona) => {
        const res = setButtonPersona(baseStack, 'c1', 'b1', persona);
        expect(res.ok).toBe(true);
        if (res.ok) expect(res.value.cards[0].buttons[0].persona).toBe(persona);
      }),
    );
  });

  /** **Validates: Requirements 8.6, 8.7, 8.8** */
  it('empty persona removes the property', () => {
    const res = setButtonPersona(baseStack, 'c1', 'b1', '');
    expect(res.ok).toBe(true);
    if (res.ok) expect('persona' in res.value.cards[0].buttons[0]).toBe(false);
  });

  /** **Validates: Requirements 8.6, 8.7, 8.8** */
  it('personas over the limit fail and leave the Stack unchanged', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: MAX_PERSONA_LENGTH + 1, maxLength: MAX_PERSONA_LENGTH + 200 }),
        (persona) => {
          const before = structuredClone(baseStack);
          const res = setButtonPersona(baseStack, 'c1', 'b1', persona);
          expect(res.ok).toBe(false);
          expect(baseStack).toEqual(before);
        },
      ),
    );
  });
});
