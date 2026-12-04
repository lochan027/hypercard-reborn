/**
 * Card fitting, centring and drag accuracy at different scales.
 * jsdom has no layout, so the card area size is mocked through offsetWidth/offsetHeight.
 */
// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeAll, beforeEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';
import { MenuBar } from '../MenuBar';
import { fitCardScale, MIN_CARD_SCALE, MAX_CARD_SCALE } from '../CardView';

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

describe('fitCardScale', () => {
  it('fits by the tighter dimension and keeps the 512x342 aspect ratio', () => {
    expect(fitCardScale(1024, 2000)).toBe(2); // width-limited
    expect(fitCardScale(2000, 513)).toBe(1.5); // height-limited
    expect(fitCardScale(768, 684)).toBe(1.5);
  });

  it('clamps to the minimum and maximum scale', () => {
    expect(fitCardScale(100, 100)).toBe(MIN_CARD_SCALE);
    expect(fitCardScale(10_000, 10_000)).toBe(MAX_CARD_SCALE);
    expect(MIN_CARD_SCALE).toBe(0.5);
  });

  it('uses 1 before the area is measured, and width only when height is unknown', () => {
    expect(fitCardScale(0, 0)).toBe(1);
    expect(fitCardScale(256, 0)).toBe(0.5);
  });
});

function mockAreaSize(width: number, height: number): () => void {
  const saved = (['offsetWidth', 'offsetHeight'] as const).map(
    (k) => [k, Object.getOwnPropertyDescriptor(HTMLElement.prototype, k)] as const,
  );
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: width });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: height });
  return () => {
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(HTMLElement.prototype, k, d);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
    }
  };
}

let container: HTMLDivElement;
let root: Root;
let restoreSize: () => void = () => {};

function mountApp(): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<BrowseModeApp />));
}
afterEach(() => {
  act(() => root?.unmount());
  restoreSize();
  restoreSize = () => {};
  document.body.innerHTML = '';
});

const click = (el: Element) => act(() => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
function pointer(el: Element, type: string, clientX: number, clientY: number): void {
  act(() => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX, clientY }));
  });
}
// "About" button on the Welcome card: rect { x: 10, y: 300, w: 80, h: 28 }.
const about = () =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('button.hc-button')).find((b) => b.textContent === 'About')!;
const pos = (el: HTMLElement) => [parseFloat(el.style.left), parseFloat(el.style.top)];
const frame = () => container.querySelector<HTMLElement>('[data-testid="card-frame"]')!;
const canvas = () => frame().firstElementChild as HTMLElement;

describe.each([
  // area size -> expected scale
  { width: 768, height: 684, scale: 1.5 },
  { width: 256, height: 1000, scale: 0.5 },
])('at scale $scale ($width x $height area)', ({ width, height, scale }) => {
  beforeEach(() => {
    restoreSize = mockAreaSize(width, height);
    mountApp();
    click(container.querySelector('[aria-label="Author mode"]')!);
  });

  it('scales the canvas uniformly and sizes the centred frame to match', () => {
    expect(canvas().style.width).toBe('512px');
    expect(canvas().style.height).toBe('342px');
    expect(canvas().style.transform).toBe(`scale(${scale})`);
    expect(['top left', 'left top']).toContain(canvas().style.transformOrigin);
    expect(frame().style.width).toBe(`${512 * scale}px`);
    expect(frame().style.height).toBe(`${342 * scale}px`);
    expect(frame().style.margin).toBe('auto');
  });

  it('keeps object positions in card coordinates, so the transform maps clicks and outlines', () => {
    expect(pos(about())).toEqual([10, 300]);
    click(about());
    expect(about().style.outline).toBe('2px solid rgb(0, 0, 0)');
    expect(pos(about())).toEqual([10, 300]);
  });

  it('moves a dragged object by screen delta divided by the scale', () => {
    pointer(about(), 'pointerdown', 100, 100);
    // Right and up, so the result stays inside the card at both scales (no clamping).
    pointer(about(), 'pointermove', 100 + 30, 100 - 15);
    expect(pos(about())).toEqual([10 + Math.round(30 / scale), 300 - Math.round(15 / scale)]);
    pointer(about(), 'pointerup', 130, 85);
    // Card data stays in card coordinates and inside the 512x342 canvas.
    const [x, y] = pos(about());
    expect(x + 80).toBeLessThanOrEqual(512);
    expect(y + 28).toBeLessThanOrEqual(342);
  });
});

describe('layout', () => {
  beforeEach(() => {
    restoreSize = mockAreaSize(600, 400);
    mountApp();
  });

  it('gives the card area a margin and puts the side panel beside it in author mode', () => {
    const area = frame().parentElement!.parentElement!;
    expect(area.style.padding).toBe('16px');
    expect(area.nextElementSibling).toBeNull();
    click(container.querySelector('[aria-label="Author mode"]')!);
    const areaAfter = frame().parentElement!.parentElement!;
    expect(areaAfter.nextElementSibling?.getAttribute('aria-label')).toBe('Object properties');
  });
});

describe('menu bar spacing', () => {
  it('has 8px padding at both edges and 8px between items', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const noop = (): void => {};
    act(() =>
      root.render(
        <MenuBar
          stackName="S"
          currentCardIndex={0}
          totalCards={2}
          onPrev={noop}
          onNext={noop}
          onToggleMode={noop}
          onOpenStack={noop}
          onNewStack={noop}
        />,
      ),
    );
    const bar = container.querySelector<HTMLElement>('.hc-menu-bar')!;
    expect(bar.style.padding).toBe('0px 8px');
    expect(bar.style.gap).toBe('8px');
    const buttons = bar.lastElementChild as HTMLElement;
    expect(buttons.style.gap).toBe('8px');
    for (const b of Array.from(buttons.querySelectorAll<HTMLElement>('button'))) {
      expect(b.style.marginRight).toBe('');
    }
  });
});
