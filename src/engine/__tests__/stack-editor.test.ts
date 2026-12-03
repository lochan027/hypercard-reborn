import { describe, it, expect } from 'vitest';
import type { Stack } from '../stack-types';
import {
  addButton,
  addField,
  addCard,
  deleteCard,
  moveObject,
  renameObject,
} from '../stack-editor';
import { validateStack } from '../stack-validate';

function makeStack(): Stack {
  return {
    id: 's1',
    name: 'Test',
    backgrounds: [
      { id: 'bg1', name: 'BG 1', fields: [] },
      { id: 'bg2', name: 'BG 2', fields: [] },
    ],
    cards: [
      {
        id: 'c1',
        name: 'One',
        backgroundId: 'bg1',
        buttons: [{ id: 'b1', name: 'Btn', rect: { x: 400, y: 300, w: 80, h: 24 }, style: 'default' }],
        fields: [],
      },
      { id: 'c2', name: 'Two', backgroundId: 'bg2', buttons: [], fields: [] },
    ],
    currentCardIndex: 0,
    metadata: { createdAt: '2024-01-01T00:00:00Z', modifiedAt: '2024-01-01T00:00:00Z' },
  };
}

describe('stack-editor', () => {
  it('addButton adds an 80x24 button at (16,16) with a unique id', () => {
    const stack = makeStack();
    const res = addButton(stack, 'c1');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const buttons = res.value.cards[0].buttons;
    expect(buttons).toHaveLength(2);
    const added = buttons[1];
    expect(added.rect).toEqual({ x: 16, y: 16, w: 80, h: 24 });
    expect(added.name.length).toBeGreaterThan(0);
    expect(added.id).not.toBe('b1');
    expect(validateStack(res.value).ok).toBe(true);
    expect(stack.cards[0].buttons).toHaveLength(1); // input not mutated
  });

  it('addField adds a 160x48 empty field at (16,16)', () => {
    const res = addField(makeStack(), 'c1');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const fields = res.value.cards[0].fields;
    expect(fields).toHaveLength(1);
    expect(fields[0].rect).toEqual({ x: 16, y: 16, w: 160, h: 48 });
    expect(fields[0].text).toBe('');
    expect(validateStack(res.value).ok).toBe(true);
  });

  it('deleteCard removes the card and keeps the index in bounds', () => {
    const stack = { ...makeStack(), currentCardIndex: 1 };
    const res = deleteCard(stack, 'c2');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.cards.map((c) => c.id)).toEqual(['c1']);
    expect(res.value.currentCardIndex).toBe(0);
    expect(validateStack(res.value).ok).toBe(true);
  });

  it('deleteCard on the last remaining card returns an error', () => {
    const one = deleteCard(makeStack(), 'c2');
    expect(one.ok).toBe(true);
    if (!one.ok) return;
    const res = deleteCard(one.value, 'c1');
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toMatch(/at least one card/);
    expect(one.value.cards).toHaveLength(1);
  });

  it('addCard inserts after the given card, inherits its background, and becomes current', () => {
    const res = addCard(makeStack(), 'c1');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.cards).toHaveLength(3);
    expect(res.value.cards[1].backgroundId).toBe('bg1');
    expect(res.value.cards[1].buttons).toEqual([]);
    expect(res.value.cards[2].id).toBe('c2');
    expect(res.value.currentCardIndex).toBe(1);
    expect(validateStack(res.value).ok).toBe(true);
  });

  it.each(['', '   ', '\t\n'])('renameObject rejects empty/whitespace name %j', (name) => {
    const stack = makeStack();
    const res = renameObject(stack, 'c1', 'b1', name);
    expect(res.ok).toBe(false);
    expect(stack.cards[0].buttons[0].name).toBe('Btn');
  });

  it('renameObject renames a valid object', () => {
    const res = renameObject(makeStack(), 'c1', 'b1', 'Go');
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.cards[0].buttons[0].name).toBe('Go');
  });

  it('moveObject on a nonexistent object returns an error', () => {
    const res = moveObject(makeStack(), 'c1', 'nope', 10, 10);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toBe('Object not found');
  });

  it('moveObject rounds and clamps to the canvas', () => {
    const res = moveObject(makeStack(), 'c1', 'b1', 1000.6, -5);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.cards[0].buttons[0].rect).toEqual({ x: 432, y: 0, w: 80, h: 24 });
  });
});
