/**
 * Every button in every registered stack must do something when clicked:
 * it needs a script that parses and handles mouseUp. A button that is
 * intentionally inert must be listed in DECORATIVE_BUTTON_IDS below.
 */
import { describe, it, expect } from 'vitest';
import { tokenize, parse } from '../../engine/index';
import { stackRegistry } from './registry';

/** Button ids that are deliberately decorative (no click behaviour). Keep this list short. */
const DECORATIVE_BUTTON_IDS: ReadonlySet<string> = new Set<string>([]);

const buttons = stackRegistry.flatMap((entry) =>
  entry.stack.cards.flatMap((card) =>
    card.buttons.map((button) => ({ label: `${entry.id} / ${card.name} / ${button.name} (${button.id})`, button })),
  ),
);
const active = buttons.filter((b) => !DECORATIVE_BUTTON_IDS.has(b.button.id));

describe('built-in stack buttons', () => {
  it('finds buttons to check', () => {
    expect(active.length).toBeGreaterThan(0);
  });

  it('every decorative id refers to a real button', () => {
    const ids = new Set(buttons.map((b) => b.button.id));
    for (const id of DECORATIVE_BUTTON_IDS) expect(ids.has(id), id).toBe(true);
  });

  it.each(active.map((b) => [b.label, b.button] as const))('%s has a script', (_label, button) => {
    expect(button.script?.trim() ?? '').not.toBe('');
  });

  it.each(active.map((b) => [b.label, b.button] as const))('%s handles mouseUp', (_label, button) => {
    const tokens = tokenize(button.script ?? '');
    expect(tokens.ok).toBe(true);
    if (!tokens.ok) return;
    const handlers = parse(tokens.value);
    expect(handlers.ok).toBe(true);
    if (!handlers.ok) return;
    expect(handlers.value.map((h) => h.name.toLowerCase())).toContain('mouseup');
  });
});
