/**
 * Unit tests for Button persona validation and editing.
 *
 * Requirements: 8.1, 8.6, 8.7, 8.8, 8.10
 */
import { describe, it, expect } from 'vitest';
import { validateStack } from '../stack-validate';
import { setButtonPersona, MAX_PERSONA_LENGTH } from '../stack-editor';
import type { Stack } from '../stack-types';

const rect = { x: 0, y: 0, w: 80, h: 24 };

function rawStack(persona?: unknown): Record<string, unknown> {
  const button: Record<string, unknown> = { id: 'b1', name: 'Oracle', rect, style: 'default' };
  if (persona !== undefined) button.persona = persona;
  return {
    id: 's1',
    name: 'S',
    backgrounds: [{ id: 'bg', name: 'BG', fields: [] }],
    cards: [{ id: 'c1', name: 'C', backgroundId: 'bg', buttons: [button], fields: [] }],
    currentCardIndex: 0,
    metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
  };
}

function baseStack(persona?: string): Stack {
  const r = validateStack(rawStack(persona));
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe('validateStack persona', () => {
  it('accepts a valid persona and preserves it', () => {
    const r = validateStack(rawStack('A grumpy wizard'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.cards[0].buttons[0].persona).toBe('A grumpy wizard');
  });

  it('accepts a persona of exactly the maximum length', () => {
    expect(validateStack(rawStack('x'.repeat(MAX_PERSONA_LENGTH))).ok).toBe(true);
  });

  it('accepts a button without persona', () => {
    expect(validateStack(rawStack()).ok).toBe(true);
  });

  it.each([42, true, null, {}, ['a']])('rejects non-string persona %j and names the button', (p) => {
    const r = validateStack(rawStack(p));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('Oracle');
  });

  it('rejects an over-length persona and names the button', () => {
    const r = validateStack(rawStack('x'.repeat(MAX_PERSONA_LENGTH + 1)));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('Oracle');
  });
});

describe('setButtonPersona', () => {
  it('sets the persona on the button', () => {
    const r = setButtonPersona(baseStack(), 'c1', 'b1', 'Pirate');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.cards[0].buttons[0].persona).toBe('Pirate');
  });

  it('rejects an over-length persona and leaves the stack unchanged', () => {
    const stack = baseStack('old');
    const r = setButtonPersona(stack, 'c1', 'b1', 'x'.repeat(MAX_PERSONA_LENGTH + 1));
    expect(r.ok).toBe(false);
    expect(stack.cards[0].buttons[0].persona).toBe('old');
  });

  it('removes the persona property when given an empty string', () => {
    const r = setButtonPersona(baseStack('old'), 'c1', 'b1', '');
    expect(r.ok).toBe(true);
    if (r.ok) expect('persona' in r.value.cards[0].buttons[0]).toBe(false);
  });

  it('errors when the button is not found', () => {
    expect(setButtonPersona(baseStack(), 'c1', 'nope', 'x').ok).toBe(false);
  });

  it('errors when the card is not found', () => {
    expect(setButtonPersona(baseStack(), 'nope', 'b1', 'x').ok).toBe(false);
  });
});
