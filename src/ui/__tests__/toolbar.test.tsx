/**
 * Unit tests for the author-mode toolbar.
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9
 */

// @vitest-environment jsdom

import { describe, it, expect, afterEach, beforeAll, beforeEach } from 'vitest';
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
});

const LABELS = ['Add Button', 'Add Field', 'Delete Selected', 'Add Card', 'Delete Card'];

function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function tool(label: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')).find(
    (b) => b.textContent === label,
  );
}

const enterAuthor = () => click(container.querySelector('[data-testid="mode-toggle"]')!);
const app = () => container.firstElementChild!;
const selectedId = () => app().getAttribute('data-selected-id');
const cardIndicator = () => container.textContent!.match(/Card (\d+) of (\d+)/)!.slice(1).map(Number);
const alertEl = () => container.querySelector('[role="alert"]');
const fieldCount = () => container.querySelectorAll('textarea.hc-textarea:not(aside *)').length;
const nextBtn = () =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
    b.textContent?.includes('Next Card'),
  )!;

describe('author toolbar', () => {
  it('is hidden in browse mode and shown in author mode', () => {
    expect(container.querySelector('[role="toolbar"]')).toBeNull();
    LABELS.forEach((l) => expect(tool(l)).toBeUndefined());
    enterAuthor();
    LABELS.forEach((l) => expect(tool(l)).toBeDefined());
    enterAuthor();
    expect(container.querySelector('[role="toolbar"]')).toBeNull();
  });

  it('uses native, focusable buttons so Enter/Space activate them', () => {
    enterAuthor();
    LABELS.forEach((l) => {
      const b = tool(l)!;
      expect(b.tagName).toBe('BUTTON');
      expect(b.type).toBe('button');
      expect(b.tabIndex).toBeGreaterThanOrEqual(0);
    });
  });

  it('Add Button selects the new button', () => {
    enterAuthor();
    const before = container.querySelectorAll('button').length;
    click(tool('Add Button')!);
    expect(container.querySelectorAll('button').length).toBe(before + 1);
    expect(selectedId()).toBeTruthy();
    expect(selectedId()).not.toBe('btn-1-1');
    expect(tool('Delete Selected')!.disabled).toBe(false);
  });

  it('Add Field selects the new field', () => {
    enterAuthor();
    const before = fieldCount();
    click(tool('Add Field')!);
    expect(fieldCount()).toBe(before + 1);
    expect(selectedId()).toBeTruthy();
    expect(['fld-1-1', 'fld-1-2']).not.toContain(selectedId());
  });

  it('Delete Selected is disabled with no selection', () => {
    enterAuthor();
    expect(tool('Delete Selected')!.disabled).toBe(true);
  });

  it('Delete Selected removes the object and clears the selection', () => {
    enterAuthor();
    click(tool('Add Field')!);
    const before = fieldCount();
    click(tool('Delete Selected')!);
    expect(fieldCount()).toBe(before - 1);
    expect(selectedId()).toBeNull();
    expect(tool('Delete Selected')!.disabled).toBe(true);
    expect(alertEl()).toBeNull();
  });

  it('Add Card inserts a card after the current one and moves to it', () => {
    enterAuthor();
    expect(cardIndicator()).toEqual([1, 2]);
    click(tool('Add Card')!);
    expect(cardIndicator()).toEqual([2, 3]);
    expect(fieldCount()).toBe(0);
  });

  it('Delete Card removes the current card and keeps the index valid', () => {
    enterAuthor();
    click(nextBtn()); // select, stays on card 1
    click(tool('Add Card')!); // now on card 2 of 3
    click(tool('Delete Card')!);
    expect(cardIndicator()).toEqual([2, 2]);
    click(tool('Delete Card')!);
    expect(cardIndicator()).toEqual([1, 1]);
  });

  it('deleting the last card shows an alert and leaves the stack unchanged', () => {
    enterAuthor();
    click(tool('Delete Card')!);
    expect(cardIndicator()).toEqual([1, 1]);
    const fieldsBefore = fieldCount();
    const title = container.querySelector<HTMLTextAreaElement>('textarea.hc-textarea:not(aside *)')!.value;
    click(tool('Delete Card')!);
    const alert = alertEl();
    expect(alert).not.toBeNull();
    expect(alert!.textContent).toMatch(/at least one card/i);
    expect(cardIndicator()).toEqual([1, 1]);
    expect(fieldCount()).toBe(fieldsBefore);
    expect(container.querySelector<HTMLTextAreaElement>('textarea.hc-textarea:not(aside *)')!.value).toBe(title);
  });
});
