/**
 * Unit tests for BrowseModeApp
 * Requirements: 1.3, 3.8, 5.4, 6.1, 6.2
 *
 * Tests:
 * - Initial state is sampleStack (stack name appears in MenuBar).
 * - Clicking Next updates the card position indicator.
 * - Clicking Prev from the first card wraps to the last card.
 * - Editing a field updates the textarea value on re-render.
 * - When navigateNext returns err, stack state is unchanged.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';
import { sampleStack } from '../sample-stack';
import * as engine from '../../engine/index';

// Tell React that this environment supports act() — suppresses the dev warning.
beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

  // jsdom does not implement ResizeObserver; CardView needs it.
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let container: HTMLDivElement;
let root: Root;

function setup(): void {
  container = document.createElement('div');
  container.style.width = '512px';
  document.body.appendChild(container);
  root = createRoot(container);
}

function renderApp(): void {
  act(() => {
    root.render(<BrowseModeApp />);
  });
}

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Test 1: Initial state shows sampleStack name in MenuBar
// Requirements: 1.3
// ---------------------------------------------------------------------------

describe('BrowseModeApp — initial state', () => {
  it('displays the sample stack name in the MenuBar on first render', () => {
    setup();
    renderApp();

    expect(container.textContent).toContain(sampleStack.name);
  });

  it('displays "Card 1 of 2" on first render (sampleStack starts at card 0)', () => {
    setup();
    renderApp();

    expect(container.textContent).toContain('Card 1 of 2');
  });
});

// ---------------------------------------------------------------------------
// Test 2: Clicking Next updates the card position indicator
// Requirements: 6.1
// ---------------------------------------------------------------------------

describe('BrowseModeApp — Next navigation', () => {
  it('updates the card position to "Card 2 of 2" after clicking Next', () => {
    setup();
    renderApp();

    const nextBtn = container.querySelector<HTMLButtonElement>('[aria-label="Next card"]');
    expect(nextBtn, 'Expected Next button to exist').not.toBeNull();

    act(() => {
      nextBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.textContent).toContain('Card 2 of 2');
  });
});

// ---------------------------------------------------------------------------
// Test 3: Clicking Prev from first card wraps to last card
// Requirements: 6.2
// ---------------------------------------------------------------------------

describe('BrowseModeApp — Prev wraps from first to last', () => {
  it('wraps to the last card and shows "Card 2 of 2" when Prev is clicked on card 1', () => {
    setup();
    renderApp();

    // Confirm we start at card 1.
    expect(container.textContent).toContain('Card 1 of 2');

    const prevBtn = container.querySelector<HTMLButtonElement>('[aria-label="Previous card"]');
    expect(prevBtn, 'Expected Previous button to exist').not.toBeNull();

    act(() => {
      prevBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.textContent).toContain('Card 2 of 2');
  });
});

// ---------------------------------------------------------------------------
// Test 4: Editing a field updates the textarea value on re-render
// Requirements: 5.4
// ---------------------------------------------------------------------------

describe('BrowseModeApp — field editing', () => {
  it('updates the textarea value after the user types into a field', () => {
    setup();
    renderApp();

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea, 'Expected at least one <textarea> to be rendered').not.toBeNull();

    act(() => {
      // Simulate React's controlled onChange: set the native value then fire
      // an 'input' event so React's synthetic onChange handler picks it up.
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        textarea,
        'new field content',
      );
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // The controlled textarea should now reflect the updated value via state.
    const updatedTextarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(updatedTextarea.value).toBe('new field content');
  });
});

// ---------------------------------------------------------------------------
// Test 5: When navigateNext returns err, stack state is unchanged
// Requirements: 3.8
// ---------------------------------------------------------------------------

describe('BrowseModeApp — navigateNext error handling', () => {
  it('leaves the stack state unchanged when navigateNext returns err', () => {
    // Spy on navigateNext before mounting so the component picks up the spy.
    vi.spyOn(engine, 'navigateNext').mockReturnValue({ ok: false, error: { message: 'test error', line: null } });

    setup();
    renderApp();

    // Confirm initial position.
    expect(container.textContent).toContain('Card 1 of 2');

    const nextBtn = container.querySelector<HTMLButtonElement>('[aria-label="Next card"]');
    expect(nextBtn).not.toBeNull();

    act(() => {
      nextBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // State must be unchanged — still showing card 1.
    expect(container.textContent).toContain('Card 1 of 2');
    expect(container.textContent).not.toContain('Card 2 of 2');

    // Confirm the spy was actually called.
    expect(engine.navigateNext).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// Test 6: A button with an invalid script surfaces a script error in the UI
// ---------------------------------------------------------------------------

describe('BrowseModeApp — script error surfacing', () => {
  it('shows a dialog and calls console.error when a button script has a parse error', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Render the app normally, then find a button on card 1 that we can
    // click. We'll spy on the engine parse function to inject a parse error.
    vi.spyOn(engine, 'parse').mockReturnValue({
      ok: false,
      error: { message: 'unexpected token', line: 2 },
    });

    setup();
    renderApp();

    // The first card has a scripted button (btn-1-1 "Next Card →").
    // Any button click will go through handleButtonClick -> parse (mocked to err).
    const buttons = container.querySelectorAll<HTMLButtonElement>('button');
    // Find the first non-nav button (not aria-label="Previous card" or "Next card")
    const cardBtn = Array.from(buttons).find(
      (b) =>
        b.getAttribute('aria-label') !== 'Previous card' &&
        b.getAttribute('aria-label') !== 'Next card' &&
        b.getAttribute('data-testid') !== 'mode-toggle' &&
        b.textContent !== 'Open Stack...' &&
        b.textContent !== 'New Stack',
    );
    expect(cardBtn, 'Expected at least one card button').not.toBeNull();

    act(() => {
      cardBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // A dialog with role="dialog" and "Script Error" text must be visible.
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog, 'Expected script error dialog').not.toBeNull();
    expect(dialog!.textContent).toContain('Script Error');

    // console.error must have been called with a message containing the error details.
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('unexpected token'),
    );

    vi.restoreAllMocks();
  });
});
