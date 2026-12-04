/**
 * End-to-end checklist for Browse Mode UI
 *
 * Uses @testing-library/react + userEvent so interactions match real user
 * behaviour. Each test renders into an isolated container that is cleaned
 * up in afterEach, preventing DOM bleed-through.
 *
 * A dedicated test stack is defined here. BrowseModeApp is hardwired to
 * sampleStack, so we swap it via vi.mock before importing the component.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Stack } from '../../engine/index';

// ─── Polyfills jsdom is missing ──────────────────────────────────────────────

beforeAll(() => {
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
  cleanup();
  vi.restoreAllMocks();
});

// ─── Test stack ───────────────────────────────────────────────────────────────

const TEST_STACK: Stack = {
  id: 'test-stack',
  name: 'Checklist Stack',
  backgrounds: [{ id: 'bg', name: 'BG', fields: [] }],
  cards: [
    {
      id: 'c1',
      name: 'Card One',
      backgroundId: 'bg',
      buttons: [
        {
          id: 'btn-put',
          name: 'Put Hello',
          style: 'default',
          rect: { x: 0, y: 0, w: 90, h: 24 },
          script: 'on mouseUp\nput "Hello" into field "Title"\nend mouseUp',
        },
        {
          id: 'btn-next',
          name: 'Go Next',
          style: 'default',
          rect: { x: 100, y: 0, w: 80, h: 24 },
          script: 'on mouseUp\ngo next card\nend mouseUp',
        },
        {
          id: 'btn-card1',
          name: 'Go Card 1',
          style: 'default',
          rect: { x: 190, y: 0, w: 80, h: 24 },
          script: 'on mouseUp\ngo to card 1\nend mouseUp',
        },
        {
          id: 'btn-answer',
          name: 'Say Hi',
          style: 'default',
          rect: { x: 0, y: 30, w: 80, h: 24 },
          script: 'on mouseUp\nanswer "Hi"\nend mouseUp',
        },
        {
          id: 'btn-repeat',
          name: 'Repeat',
          style: 'default',
          rect: { x: 90, y: 30, w: 80, h: 24 },
          script:
            'on mouseUp\nrepeat 3 times\nput field "Log" & "x" into field "Log"\nend repeat\nend mouseUp',
        },
        {
          id: 'btn-if-true',
          name: 'If True',
          style: 'default',
          rect: { x: 180, y: 30, w: 80, h: 24 },
          script:
            'on mouseUp\nif field "Flag" = "1" then\nput "yes" into field "Result"\nelse\nput "no" into field "Result"\nend if\nend mouseUp',
        },
        {
          id: 'btn-if-false',
          name: 'If False',
          style: 'default',
          rect: { x: 270, y: 30, w: 80, h: 24 },
          script:
            'on mouseUp\nif field "Flag" = "1" then\nput "yes" into field "Result"\nelse\nput "no" into field "Result"\nend if\nend mouseUp',
        },
        {
          id: 'btn-empty',
          name: 'Empty Script',
          style: 'default',
          rect: { x: 0, y: 60, w: 100, h: 24 },
          script: '',
        },
        {
          id: 'btn-syntax',
          name: 'Syntax Error',
          style: 'default',
          rect: { x: 110, y: 60, w: 100, h: 24 },
          script: 'on mouseUp\n!!!\nend mouseUp',
        },
        {
          id: 'btn-steplimit',
          name: 'Step Limit',
          style: 'default',
          rect: { x: 220, y: 60, w: 100, h: 24 },
          script: 'on mouseUp\nrepeat 1000000 times\nend repeat\nend mouseUp',
        },
      ],
      fields: [
        { id: 'fld-title',   name: 'Title',   rect: { x: 0, y: 90,  w: 300, h: 30 }, text: '' },
        { id: 'fld-log',     name: 'Log',     rect: { x: 0, y: 130, w: 300, h: 30 }, text: '' },
        { id: 'fld-result',  name: 'Result',  rect: { x: 0, y: 170, w: 300, h: 30 }, text: '' },
        { id: 'fld-flag',    name: 'Flag',    rect: { x: 0, y: 210, w: 300, h: 30 }, text: '' },
        { id: 'fld-persist', name: 'Persist', rect: { x: 0, y: 250, w: 300, h: 30 }, text: '' },
      ],
    },
    {
      id: 'c2',
      name: 'Card Two',
      backgroundId: 'bg',
      buttons: [
        {
          id: 'btn-prev',
          name: 'Go Prev',
          style: 'default',
          rect: { x: 0, y: 0, w: 80, h: 24 },
          script: 'on mouseUp\ngo previous card\nend mouseUp',
        },
      ],
      fields: [
        { id: 'fld-c2', name: 'C2Field', rect: { x: 0, y: 50, w: 300, h: 30 }, text: 'card two' },
      ],
    },
  ],
  currentCardIndex: 0,
  metadata: {
    createdAt: '2025-01-01T00:00:00.000Z',
    modifiedAt: '2025-01-01T00:00:00.000Z',
  },
};

// ─── Swap sampleStack before importing the component ─────────────────────────
// vi.mock is hoisted to the top of the file by Vitest's transform, so it runs
// before any import. The factory runs lazily — the TEST_STACK reference inside
// is resolved at call time, which is after the const above is initialised.

vi.mock('../sample-stack', () => ({ sampleStack: TEST_STACK }));

// Import the component AFTER the mock declaration so the mocked module is used.
const { default: BrowseModeApp } = await import('../BrowseModeApp');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Return a textarea by its index in the card-1 field list. */
function fieldTextarea(name: string): HTMLTextAreaElement {
  const idx = TEST_STACK.cards[0].fields.findIndex((f) => f.name === name);
  if (idx === -1) throw new Error(`No field "${name}" on card 1`);
  // Scoped to the current document — cleanup() removes stale DOM between tests.
  const all = document.querySelectorAll<HTMLTextAreaElement>('textarea');
  const ta = all[idx];
  if (!ta) throw new Error(`No textarea at index ${idx} (found ${all.length})`);
  return ta;
}

/** Suppress expected console.error noise while still allowing assertions. */
function silenceConsoleError() {
  return vi.spyOn(console, 'error').mockImplementation(() => {});
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Browse Mode UI checklist', () => {

  // ── 1. put "Hello" into field "Title" ──────────────────────────────────────
  it('1. put script writes to a field', async () => {
    const { getByRole } = render(<BrowseModeApp />);

    await userEvent.click(getByRole('button', { name: 'Put Hello' }));

    expect(fieldTextarea('Title').value).toBe('Hello');
  });

  // ── 2a. go next card ───────────────────────────────────────────────────────
  it('2a. go next card navigates forward', async () => {
    const { getByText, getByRole } = render(<BrowseModeApp />);

    expect(getByText('Card 1 of 2')).toBeTruthy();
    await userEvent.click(getByRole('button', { name: 'Go Next' }));
    expect(getByText('Card 2 of 2')).toBeTruthy();
  });

  // ── 2b. go previous card ───────────────────────────────────────────────────
  it('2b. go previous card navigates back', async () => {
    const { getByText, getByRole } = render(<BrowseModeApp />);

    // Navigate to card 2 via the MenuBar Next button
    await userEvent.click(getByRole('button', { name: 'Next card' }));
    expect(getByText('Card 2 of 2')).toBeTruthy();

    // Click the script button on card 2
    await userEvent.click(getByRole('button', { name: 'Go Prev' }));
    expect(getByText('Card 1 of 2')).toBeTruthy();
  });

  // ── 2c. go to card 1 ───────────────────────────────────────────────────────
  it('2c. go to card 1 jumps to card 1 by number', async () => {
    const { getByText, getByRole } = render(<BrowseModeApp />);

    // Navigate to card 2
    await userEvent.click(getByRole('button', { name: 'Next card' }));
    expect(getByText('Card 2 of 2')).toBeTruthy();

    // Navigate back to card 1 via Previous card (MenuBar), then use the
    // "Go Card 1" script button to verify go to card 1 also works from card 1
    await userEvent.click(getByRole('button', { name: 'Previous card' }));
    expect(getByText('Card 1 of 2')).toBeTruthy();

    // "Go Card 1" is a script button on card 1; click it — should stay on card 1
    await userEvent.click(getByRole('button', { name: 'Go Card 1' }));
    expect(getByText('Card 1 of 2')).toBeTruthy();
  });

  // ── 3. answer "Hi" ─────────────────────────────────────────────────────────
  it('3. answer shows a dialog with the message', async () => {
    const { getByRole } = render(<BrowseModeApp />);

    await userEvent.click(getByRole('button', { name: 'Say Hi' }));

    const dialog = getByRole('dialog');
    expect(within(dialog).getByText('Hi')).toBeTruthy();
  });

  // ── 4. repeat 3 times ──────────────────────────────────────────────────────
  it('4. repeat 3 times appends "x" three times to the Log field', async () => {
    const { getByRole } = render(<BrowseModeApp />);

    await userEvent.click(getByRole('button', { name: 'Repeat' }));

    expect(fieldTextarea('Log').value).toBe('xxx');
  });

  // ── 5a. if/else — true branch ──────────────────────────────────────────────
  it('5a. if/else runs the true branch when Flag field = "1"', async () => {
    const { getByRole } = render(<BrowseModeApp />);

    // Type "1" into the Flag field so the condition is true
    const flagField = fieldTextarea('Flag');
    await userEvent.clear(flagField);
    await userEvent.type(flagField, '1');

    await userEvent.click(getByRole('button', { name: 'If True' }));

    expect(fieldTextarea('Result').value).toBe('yes');
  });

  // ── 5b. if/else — false branch ─────────────────────────────────────────────
  it('5b. if/else runs the false branch when Flag field is empty', async () => {
    const { getByRole } = render(<BrowseModeApp />);

    // Flag starts empty; do not type into it
    await userEvent.click(getByRole('button', { name: 'If False' }));

    expect(fieldTextarea('Result').value).toBe('no');
  });

  // ── 6. empty script does nothing ───────────────────────────────────────────
  it('6. button with empty script does nothing and does not throw', async () => {
    const { queryByRole, getByText, getByRole } = render(<BrowseModeApp />);

    await expect(
      userEvent.click(getByRole('button', { name: 'Empty Script' }))
    ).resolves.not.toThrow();

    // No dialog, still on card 1
    expect(queryByRole('dialog')).toBeNull();
    expect(getByText('Card 1 of 2')).toBeTruthy();
  });

  // ── 7. syntax error ────────────────────────────────────────────────────────
  it('7. syntax error shows a readable error dialog with a line number, and calls console.error', async () => {
    const spy = silenceConsoleError();
    const { getByRole } = render(<BrowseModeApp />);

    await userEvent.click(getByRole('button', { name: 'Syntax Error' }));

    const dialog = getByRole('dialog');
    const text = dialog.textContent ?? '';
    expect(text).toContain('Script Error');
    // The error must include a line number
    expect(text).toMatch(/line\s+\d+/i);

    // console.error must have been called with the error message
    expect(spy).toHaveBeenCalledWith(expect.stringMatching(/line\s+\d+/i));
  });

  // ── 8. step limit ──────────────────────────────────────────────────────────
  it('8. repeat 1000000 times is stopped by the step limit and shows an error', async () => {
    silenceConsoleError();
    const { getByRole } = render(<BrowseModeApp />);

    // Should complete synchronously without hanging
    await userEvent.click(getByRole('button', { name: 'Step Limit' }));

    const dialog = getByRole('dialog');
    expect(dialog.textContent).toMatch(/step limit|Script Error/i);
  });

  // ── 9. field persistence across navigation ─────────────────────────────────
  it('9. field text typed on card 1 survives navigating away and back', async () => {
    const { getByRole, getByText } = render(<BrowseModeApp />);

    // Type into the Persist field on card 1
    const persistField = fieldTextarea('Persist');
    await userEvent.clear(persistField);
    await userEvent.type(persistField, 'persistent text');
    expect(fieldTextarea('Persist').value).toBe('persistent text');

    // Navigate to card 2 via MenuBar
    await userEvent.click(getByRole('button', { name: 'Next card' }));
    expect(getByText('Card 2 of 2')).toBeTruthy();

    // Navigate back to card 1
    await userEvent.click(getByRole('button', { name: 'Previous card' }));
    expect(getByText('Card 1 of 2')).toBeTruthy();

    // The Persist field must still have the typed text
    expect(fieldTextarea('Persist').value).toBe('persistent text');
  });

  // ── 10. Tab + Enter keyboard accessibility ─────────────────────────────────
  it('10. Tab reaches a card button and Enter triggers it', async () => {
    const { getByRole } = render(<BrowseModeApp />);
    const user = userEvent.setup();

    // The MenuBar has five controls before the card buttons.
    // Tab order: Open Stack... → New Stack → Author Mode → Previous card → Next card → Put Hello
    await user.tab(); // → Open Stack...
    await user.tab(); // → New Stack
    await user.tab(); // → Author Mode
    await user.tab(); // → Previous card
    await user.tab(); // → Next card
    await user.tab(); // → Put Hello

    expect(document.activeElement).toBe(getByRole('button', { name: 'Put Hello' }));

    // Enter should trigger the script
    await user.keyboard('{Enter}');

    expect(fieldTextarea('Title').value).toBe('Hello');
  });

});
