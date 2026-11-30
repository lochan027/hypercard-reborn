/**
 * Unit tests for selection interactions in author mode.
 * Requirements: 2.1, 2.2, 2.3, 2.4
 */

// @vitest-environment jsdom

import { describe, it, expect, afterEach, beforeAll, beforeEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
// @ts-expect-error node types are not in the app tsconfig; vitest runs in node
import { readFileSync } from 'node:fs';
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
  click(container.querySelector('[aria-label="Author mode"]')!);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
});

function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function key(el: Element, k: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  });
}

const app = () => container.firstElementChild!;
const selectedId = () => app().getAttribute('data-selected-id');
const nextBtn = () =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
    b.textContent?.includes('Next Card'),
  )!;
const fields = () => container.querySelectorAll<HTMLTextAreaElement>('textarea');
const canvas = () => container.querySelector<HTMLElement>('[aria-label="Welcome"], [aria-label]:has(> textarea)')!;

describe('author mode selection', () => {
  it('clicking a button selects it and draws a 2px black outline', () => {
    click(nextBtn());
    expect(selectedId()).toBe('btn-1-1');
    expect(nextBtn().style.outline).toBe('2px solid rgb(0, 0, 0)');
  });

  it('clicking a field selects it and draws the outline', () => {
    click(fields()[0]);
    expect(selectedId()).toBe('fld-1-1');
    expect(fields()[0].style.outline).toBe('2px solid rgb(0, 0, 0)');
    expect(fields()[1].style.outline).toBe('');
  });

  it('selecting another object moves the outline', () => {
    click(nextBtn());
    click(fields()[1]);
    expect(selectedId()).toBe('fld-1-2');
    expect(nextBtn().style.outline).toBe('');
  });

  it.each(['Enter', ' '])('pressing %j on a focused button selects it', (k) => {
    key(nextBtn(), k);
    expect(selectedId()).toBe('btn-1-1');
  });

  it.each(['Enter', ' '])('pressing %j on a focused field selects it without editing', (k) => {
    const before = fields()[0].value;
    key(fields()[0], k);
    expect(selectedId()).toBe('fld-1-1');
    expect(fields()[0].value).toBe(before);
  });

  it('clicking empty canvas clears the selection', () => {
    click(nextBtn());
    expect(selectedId()).toBe('btn-1-1');
    click(canvas());
    expect(selectedId()).toBeNull();
    expect(nextBtn().style.outline).toBe('');
  });

  it('clicking an object does not clear the selection via the canvas', () => {
    click(fields()[0]);
    expect(selectedId()).toBe('fld-1-1');
  });

  it('in browse mode clicking a button does not select', () => {
    click(container.querySelector('[aria-label="Author mode"]')!);
    click(nextBtn());
    expect(selectedId()).toBeNull();
  });
});

describe('focus outline', () => {
  const css: string = readFileSync('src/ui/retro.css', 'utf8');

  it.each(['.hc-button:focus', '.hc-textarea:focus'])('%s has a 2px black outline', (sel) => {
    const rule = css.slice(css.indexOf(sel));
    const body = rule.slice(0, rule.indexOf('}'));
    expect(body).toContain('outline: 2px solid var(--hc-black)');
  });
});
