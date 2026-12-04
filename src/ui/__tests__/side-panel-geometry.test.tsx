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
  act(() => root.render(<BrowseModeApp />));
  act(() => container.querySelector<HTMLButtonElement>('[data-testid="mode-toggle"]')!.click());
  const canvasButton = container.querySelector<HTMLButtonElement>('button[aria-pressed]')!;
  act(() => canvasButton.click());
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

const panel = () => container.querySelector<HTMLElement>('[aria-label="Object properties"]')!;
function input(label: string): HTMLInputElement {
  const l = Array.from(panel().querySelectorAll('label')).find((x) => x.firstChild?.textContent === label)!;
  return l.querySelector('input')!;
}
const selectedButton = () => container.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')!;
function type(el: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function pressEnter(el: HTMLInputElement): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
}
const alertText = () => panel().querySelector('[role="alert"]')?.textContent ?? null;

describe('Side_Panel position and size inputs', () => {
  it('shows X, Y, Width and Height for the selected object', () => {
    const b = selectedButton();
    expect(input('X').value).toBe(String(parseInt(b.style.left, 10)));
    expect(input('Y').value).toBe(String(parseInt(b.style.top, 10)));
    expect(input('Width').value).toBe(String(parseInt(b.style.width, 10)));
    expect(input('Height').value).toBe(String(parseInt(b.style.height, 10)));
  });

  it('Enter commits a new width and height', () => {
    type(input('Width'), '120');
    pressEnter(input('Width'));
    type(input('Height'), '40');
    pressEnter(input('Height'));
    expect(selectedButton().style.width).toBe('120px');
    expect(selectedButton().style.height).toBe('40px');
    expect(alertText()).toBeNull();
  });

  it('clamps size to the minimum and position to the card', () => {
    type(input('Width'), '3');
    pressEnter(input('Width'));
    expect(input('Width').value).toBe('20');
    type(input('X'), '9999');
    pressEnter(input('X'));
    expect(selectedButton().style.left).toBe(`${512 - 20}px`);
    expect(input('X').value).toBe('492');
  });

  it.each(['', 'abc', '12px'])('invalid entry %j leaves the object unchanged with a message', (raw) => {
    const before = selectedButton().style.cssText;
    type(input('Width'), raw);
    pressEnter(input('Width'));
    expect(selectedButton().style.cssText).toBe(before);
    expect(alertText()).toBe('Width must be a number');
    expect(input('Width').value).toBe(String(parseInt(selectedButton().style.width, 10)));
  });

  it('commits on blur and Escape reverts the draft', () => {
    const original = input('Y').value;
    type(input('Y'), '77');
    act(() => input('Y').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(input('Y').value).toBe(original);
    type(input('Y'), '77');
    act(() => input('Y').blur());
    expect(selectedButton().style.top).toBe('77px');
  });
});
