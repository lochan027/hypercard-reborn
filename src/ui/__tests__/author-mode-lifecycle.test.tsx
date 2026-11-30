/**
 * Unit tests for mode and selection lifecycle in BrowseModeApp.
 * Requirements: 1.3, 1.4, 1.5, 2.5
 *
 * Selection is set by clicking an object in author mode.
 */

// @vitest-environment jsdom

import { describe, it, expect, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';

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

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  container.style.width = '512px';
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(<BrowseModeApp />);
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function toggle(): HTMLButtonElement {
  return container.querySelector<HTMLButtonElement>('[aria-label="Author mode"]')!;
}

function nextCardButton(): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
    b.textContent?.includes('Next Card'),
  );
  expect(btn, 'Expected the scripted "Next Card" button').toBeDefined();
  return btn!;
}

describe('BrowseModeApp — mode toggle', () => {
  it('starts in browse mode', () => {
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });

  it('switches to author mode and back', () => {
    click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });

  it('browse behavior is unaffected after a round trip through author mode', () => {
    click(toggle());
    click(toggle());

    // Script-driven navigation works again.
    click(nextCardButton());
    expect(container.textContent).toContain('Card 2 of 2');

    // Menu bar navigation still works.
    click(container.querySelector('[aria-label="Previous card"]')!);
    expect(container.textContent).toContain('Card 1 of 2');
  });
});

describe('BrowseModeApp — author mode click guard', () => {
  it('does not execute a button script in author mode', () => {
    click(toggle());
    click(nextCardButton());

    // Script would have run "go next card"; the card must not change.
    expect(container.textContent).toContain('Card 1 of 2');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('executes the same script in browse mode', () => {
    click(nextCardButton());
    expect(container.textContent).toContain('Card 2 of 2');
  });
});

describe('BrowseModeApp — selection lifecycle', () => {
  it('has no selection initially, in either mode', () => {
    const app = container.firstElementChild!;
    expect(app.hasAttribute('data-selected-id')).toBe(false);
    click(toggle());
    expect(app.hasAttribute('data-selected-id')).toBe(false);
  });

  it('keeps card navigation working in author mode', () => {
    click(toggle());
    click(container.querySelector('[aria-label="Next card"]')!);
    expect(container.textContent).toContain('Card 2 of 2');
  });

  it('switching to browse clears an existing selection', () => {
    const app = container.firstElementChild!;
    click(toggle());
    click(nextCardButton());
    expect(app.getAttribute('data-selected-id')).toBe('btn-1-1');

    click(toggle());
    expect(app.hasAttribute('data-selected-id')).toBe(false);
    expect(nextCardButton().style.outline).toBe('');
  });

  it('navigating cards clears an existing selection', () => {
    const app = container.firstElementChild!;
    click(toggle());
    click(nextCardButton());
    expect(app.getAttribute('data-selected-id')).toBe('btn-1-1');

    click(container.querySelector('[aria-label="Next card"]')!);
    expect(container.textContent).toContain('Card 2 of 2');
    expect(app.hasAttribute('data-selected-id')).toBe(false);

    const prevCardButton = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('← Previous Card'),
    )!;
    click(prevCardButton);
    expect(app.getAttribute('data-selected-id')).toBe('btn-2-1');
    click(container.querySelector('[aria-label="Previous card"]')!);
    expect(app.hasAttribute('data-selected-id')).toBe(false);
  });
});
