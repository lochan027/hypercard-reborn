/**
 * Unit tests for dragging and arrow-key movement in author mode.
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
 */

// @vitest-environment jsdom

import { describe, it, expect, afterEach, beforeAll, beforeEach, afterAll } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';

let originalOffsetWidth: PropertyDescriptor | undefined;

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
  // jsdom reports offsetWidth 0; make the canvas wrapper 256px wide so scale = 0.5.
  originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 256 });
});

afterAll(() => {
  if (originalOffsetWidth) {
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originalOffsetWidth);
  } else {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth;
  }
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(<BrowseModeApp />);
  });
  act(() => {
    container.querySelector('[data-testid="mode-toggle"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
});

// "About" button on the first card: rect { x: 10, y: 300, w: 80, h: 28 }.
const about = () =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('button.hc-button')).find((b) => b.textContent === 'About')!;
const pos = (el: HTMLElement) => [parseFloat(el.style.left), parseFloat(el.style.top)];
const selectedId = () => container.firstElementChild!.getAttribute('data-selected-id');

function pointer(el: Element, type: string, clientX: number, clientY: number): void {
  act(() => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX, clientY }));
  });
}

function key(el: Element, k: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  });
}

describe('dragging in author mode', () => {
  it('moves the object by pointer delta divided by scale and selects it', () => {
    expect(pos(about())).toEqual([10, 300]);
    expect(selectedId()).toBeNull();

    pointer(about(), 'pointerdown', 100, 100);
    pointer(about(), 'pointermove', 120, 104); // +20,+4 screen px at scale 0.5 => +40,+8
    expect(pos(about())).toEqual([50, 308]);
    expect(selectedId()).not.toBeNull();

    // Delta is total from drag start, not cumulative per event.
    pointer(about(), 'pointermove', 110, 100); // +10,0 => +20,0
    expect(pos(about())).toEqual([30, 300]);

    pointer(about(), 'pointerup', 110, 100);
    pointer(about(), 'pointermove', 200, 200); // no longer dragging
    expect(pos(about())).toEqual([30, 300]);
  });

  it('clamps at the canvas edges, recomputing from the drag-start rect', () => {
    pointer(about(), 'pointerdown', 0, 0);
    pointer(about(), 'pointermove', 5000, 5000);
    expect(pos(about())).toEqual([512 - 80, 342 - 28]);

    // Moving back inside the canvas is not stuck at the clamped edge.
    pointer(about(), 'pointermove', 10, 0); // +20,0 => x 30, y 300
    expect(pos(about())).toEqual([30, 300]);

    pointer(about(), 'pointermove', -5000, -5000);
    expect(pos(about())).toEqual([0, 0]);
  });

  it('does not move objects in browse mode', () => {
    act(() => {
      container.querySelector('[data-testid="mode-toggle"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    pointer(about(), 'pointerdown', 0, 0);
    pointer(about(), 'pointermove', 100, 100);
    expect(pos(about())).toEqual([10, 300]);
  });
});

describe('arrow-key movement in author mode', () => {
  it('moves a selected object by 4px per arrow press', () => {
    act(() => about().click());
    expect(selectedId()).not.toBeNull();

    key(about(), 'ArrowRight');
    expect(pos(about())).toEqual([14, 300]);
    key(about(), 'ArrowDown');
    expect(pos(about())).toEqual([14, 304]);
    key(about(), 'ArrowUp');
    key(about(), 'ArrowLeft');
    expect(pos(about())).toEqual([10, 300]);
  });

  it('clamps at the canvas edges', () => {
    act(() => about().click());
    for (let i = 0; i < 3; i++) key(about(), 'ArrowLeft'); // 10 -> 6 -> 2 -> clamp 0
    expect(pos(about())[0]).toBe(0);
    for (let i = 0; i < 20; i++) key(about(), 'ArrowDown'); // clamp at 342 - 28
    expect(pos(about())[1]).toBe(314);
  });

  it('ignores arrow keys when the object is not selected', () => {
    key(about(), 'ArrowRight');
    expect(pos(about())).toEqual([10, 300]);
  });
});
