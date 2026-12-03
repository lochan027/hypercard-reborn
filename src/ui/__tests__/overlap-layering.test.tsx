// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import type { Stack } from '../../engine/index';
import { addButton, addField } from '../../engine/index';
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

const stack: Stack = {
  id: 's', name: 's', currentCardIndex: 0,
  cards: [{
    id: 'c1', name: 'C1',
    buttons: [{ id: 'b1', name: 'Btn', rect: { x: 20, y: 20, w: 80, h: 24 }, style: 'default' }],
    fields: [{ id: 'f1', name: 'Fld', rect: { x: 10, y: 10, w: 160, h: 48 }, text: '' }],
  }],
} as unknown as Stack;

let root: Root;
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

function render(mode: 'browse' | 'author', selectedId: string | null, onButtonClick = vi.fn()): HTMLElement {
  const container = document.createElement('div');
  container.style.width = '512px';
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <CardView stack={stack} mode={mode} selectedId={selectedId}
        onButtonClick={onButtonClick} onFieldChange={() => {}} />,
    );
  });
  return container;
}
const z = (el: Element | null) => Number((el as HTMLElement).style.zIndex);

describe('overlap layering', () => {
  it.each(['browse', 'author'] as const)('button is above overlapping field in %s mode', (mode) => {
    const c = render(mode, null);
    expect(z(c.querySelector('button'))).toBeGreaterThan(z(c.querySelector('textarea')));
  });

  it('button overlapping a field is clickable in browse mode', () => {
    const onClick = vi.fn();
    const c = render('browse', null, onClick);
    act(() => {
      c.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onClick).toHaveBeenCalledWith('c1', 'b1');
  });

  it('selected field renders above the button', () => {
    const c = render('author', 'f1');
    expect(z(c.querySelector('textarea'))).toBeGreaterThan(z(c.querySelector('button')));
  });

  it('selected button renders above the field', () => {
    const c = render('author', 'b1');
    expect(z(c.querySelector('button'))).toBeGreaterThan(z(c.querySelector('textarea')));
  });
});

describe('new object placement', () => {
  const overlap = (a: any, b: any) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('new button and field do not overlap existing objects when space is free', () => {
    let s = stack;
    // start from a card whose existing objects do not overlap each other
    s = { ...s, cards: [{ ...s.cards[0], buttons: [{ ...s.cards[0].buttons[0], rect: { x: 400, y: 300, w: 80, h: 24 } }] }] } as Stack;
    for (const add of [addButton, addField, addButton, addField]) {
      const r = add(s, 'c1');
      if (!r.ok) throw new Error('add failed');
      s = r.value;
    }
    const card = s.cards[0];
    expect(card.buttons).toHaveLength(3);
    expect(card.fields).toHaveLength(3);
    const rects = [...card.buttons, ...card.fields].map((o) => o.rect);
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j])).toBe(false);
  });
});
