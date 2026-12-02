/**
 * Example tests for the `hidden` flag on buttons and fields.
 *
 * Requirements: 5.1, 5.2, 5.3
 */
import { describe, it, expect } from 'vitest';
import { loadStack, saveStack } from '../stack-serialise';
import { setObjectHidden } from '../stack-runtime';
import type { Stack } from '../stack-types';

const rect = { x: 0, y: 0, w: 50, h: 20 };

function makeStack(): Stack {
  return {
    id: 's1',
    name: 'S',
    backgrounds: [{ id: 'bg1', name: 'BG', fields: [] }],
    cards: [
      {
        id: 'c1',
        name: 'C',
        backgroundId: 'bg1',
        buttons: [{ id: 'b1', name: 'Btn', rect, style: 'default' }],
        fields: [{ id: 'f1', name: 'Fld', rect, text: 'hi' }],
      },
    ],
    currentCardIndex: 0,
    metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
  };
}

describe('hidden flag', () => {
  it('save/load keeps hidden on buttons and fields', () => {
    let stack = makeStack();
    stack = (setObjectHidden(stack, 'c1', 'button', 'b1', true) as { ok: true; value: Stack }).value;
    stack = (setObjectHidden(stack, 'c1', 'field', 'f1', true) as { ok: true; value: Stack }).value;
    const loaded = loadStack(saveStack(stack));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value.cards[0].buttons[0].hidden).toBe(true);
    expect(loaded.value.cards[0].fields[0].hidden).toBe(true);
  });

  it('a stack without hidden loads unchanged, with no hidden key', () => {
    const stack = makeStack();
    const loaded = loadStack(saveStack(stack));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value).toEqual(stack);
    expect('hidden' in loaded.value.cards[0].buttons[0]).toBe(false);
    expect('hidden' in loaded.value.cards[0].fields[0]).toBe(false);
  });

  it('rejects a non-boolean hidden, naming the object and property', () => {
    const bad = JSON.parse(saveStack(makeStack()));
    bad.cards[0].buttons[0].hidden = 'yes';
    const r1 = loadStack(JSON.stringify(bad));
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error.message).toMatch(/Btn.*hidden/);

    const bad2 = JSON.parse(saveStack(makeStack()));
    bad2.cards[0].fields[0].hidden = 1;
    const r2 = loadStack(JSON.stringify(bad2));
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error.message).toMatch(/Fld.*hidden/);
  });

  it('hidden: false loads without the key', () => {
    const raw = JSON.parse(saveStack(makeStack()));
    raw.cards[0].fields[0].hidden = false;
    const loaded = loadStack(JSON.stringify(raw));
    expect(loaded.ok).toBe(true);
    if (loaded.ok) expect('hidden' in loaded.value.cards[0].fields[0]).toBe(false);
  });

  it('setObjectHidden hide then show restores the original stack', () => {
    const stack = makeStack();
    for (const [kind, id] of [['button', 'b1'], ['field', 'f1']] as const) {
      const hid = setObjectHidden(stack, 'c1', kind, id, true);
      expect(hid.ok).toBe(true);
      if (!hid.ok) return;
      const shown = setObjectHidden(hid.value, 'c1', kind, id, false);
      expect(shown.ok).toBe(true);
      if (shown.ok) expect(shown.value).toEqual(stack);
    }
  });

  it('setObjectHidden returns errors for unknown card or object', () => {
    const stack = makeStack();
    expect(setObjectHidden(stack, 'nope', 'button', 'b1', true).ok).toBe(false);
    expect(setObjectHidden(stack, 'c1', 'button', 'nope', true).ok).toBe(false);
    expect(setObjectHidden(stack, 'c1', 'field', 'b1', true).ok).toBe(false);
  });
});
