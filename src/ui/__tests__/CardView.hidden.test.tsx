/**
 * Rendering of hidden buttons and fields.
 * Validates: Requirements 5.4, 5.5, 5.6
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { act } from 'react';
import type { Stack } from '../../engine/index';
import CardView from '../CardView';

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

afterEach(() => {
  document.body.innerHTML = '';
});

const stack: Stack = {
  id: 's',
  name: 'S',
  backgrounds: [{ id: 'bg', name: 'BG', fields: [] }],
  cards: [
    {
      id: 'c1',
      name: 'Card 1',
      backgroundId: 'bg',
      buttons: [
        { id: 'b-vis', name: 'Shown', style: 'default', rect: { x: 1, y: 1, w: 50, h: 20 }, script: '' },
        { id: 'b-hid', name: 'Secret', style: 'default', rect: { x: 1, y: 30, w: 50, h: 20 }, script: '', hidden: true },
      ],
      fields: [
        { id: 'f-vis', name: 'Open', rect: { x: 1, y: 60, w: 50, h: 20 }, text: '' },
        { id: 'f-hid', name: 'Private', rect: { x: 1, y: 90, w: 50, h: 20 }, text: '', hidden: true },
      ],
    },
  ],
  currentCardIndex: 0,
  metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
};

function mount(mode: 'browse' | 'author', extra: Partial<React.ComponentProps<typeof CardView>> = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const render = (m: 'browse' | 'author') =>
    act(() => {
      root.render(
        <CardView stack={stack} mode={m} onButtonClick={vi.fn()} onFieldChange={vi.fn()} {...extra} />,
      );
    });
  render(mode);
  return { container, render };
}

describe('CardView hidden objects', () => {
  it('renders no element for hidden objects in browse mode', () => {
    const { container } = mount('browse');
    expect(container.querySelector('[aria-label^="Secret"]')).toBeNull();
    expect(container.querySelector('[aria-label^="Private"]')).toBeNull();
    expect(container.textContent).not.toContain('Secret');
    expect(container.querySelector('.hc-hidden-tag')).toBeNull();
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(container.querySelectorAll('textarea')).toHaveLength(1);
  });

  it('renders hidden objects with a tag, dashed class and accessible name in author mode', () => {
    const { container } = mount('author');
    const btn = container.querySelector('[aria-label="Secret, hidden"]');
    const fld = container.querySelector('[aria-label="Private, hidden"]');
    expect(btn).not.toBeNull();
    expect(fld).not.toBeNull();
    expect(btn!.classList.contains('hc-hidden-object')).toBe(true);
    expect(fld!.classList.contains('hc-hidden-object')).toBe(true);
    expect(container.querySelectorAll('.hc-hidden-tag')).toHaveLength(2);
    // Visible objects are unmarked.
    expect(container.querySelector('[aria-label="Open"]')).not.toBeNull();
    expect(container.textContent).toContain('Shown');
  });

  it('keeps hidden objects selectable and keyboard focusable in author mode', () => {
    const onObjectSelect = vi.fn();
    const { container } = mount('author', { onObjectSelect });
    const btn = container.querySelector<HTMLButtonElement>('[aria-label="Secret, hidden"]')!;
    const fld = container.querySelector<HTMLTextAreaElement>('[aria-label="Private, hidden"]')!;
    expect(btn.tabIndex).toBeGreaterThanOrEqual(0);
    expect(fld.tabIndex).toBeGreaterThanOrEqual(0);
    act(() => btn.focus());
    expect(document.activeElement).toBe(btn);
    act(() => fld.focus());
    expect(document.activeElement).toBe(fld);

    act(() => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onObjectSelect).toHaveBeenLastCalledWith('b-hid');
    act(() => {
      fld.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onObjectSelect).toHaveBeenLastCalledWith('f-hid');
    act(() => {
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onObjectSelect).toHaveBeenLastCalledWith('b-hid');
  });

  it('toggling modes shows and hides the objects without changing the stack', () => {
    const before = JSON.stringify(stack);
    const { container, render } = mount('browse');
    expect(container.querySelector('[aria-label^="Secret"]')).toBeNull();
    render('author');
    expect(container.querySelector('[aria-label="Secret, hidden"]')).not.toBeNull();
    render('browse');
    expect(container.querySelector('[aria-label^="Secret"]')).toBeNull();
    expect(JSON.stringify(stack)).toBe(before);
    expect(stack.cards[0].buttons[1].hidden).toBe(true);
    expect(stack.cards[0].fields[1].hidden).toBe(true);
  });
});
