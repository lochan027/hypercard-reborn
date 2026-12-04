/**
 * Menu bar size, spacing, focus and narrow-width rules.
 * jsdom does not apply stylesheets, so the rules are read from retro.css,
 * and the DOM is checked for the classes those rules target and for the
 * absence of inline styles that would override them.
 */
// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MenuBar, modeToggleLabel } from '../MenuBar';
import BrowseModeApp from '../BrowseModeApp';

const CSS = readFileSync(resolve(process.cwd(), 'src/ui/retro.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Declarations of the top-level rule (outside any @media) with exactly this selector list. */
function rule(selector: string, source = CSS): Record<string, string> {
  const topLevel = source.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of topLevel.matchAll(re)) {
    const selectors = m[1].split(',').map((x) => x.trim());
    if (selectors.includes(selector)) return declarations(m[2]);
  }
  throw new Error(`no rule for ${selector}`);
}
function declarations(body: string): Record<string, string> {
  return Object.fromEntries(
    body
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
  );
}
/** Body of the @media block with the given max-width. */
function media(maxWidth: number): string {
  const m = new RegExp(`@media\\s*\\(max-width:\\s*${maxWidth}px\\)\\s*\\{((?:[^{}]*\\{[^{}]*\\})*[^{}]*)\\}`).exec(CSS);
  if (!m) throw new Error(`no @media (max-width: ${maxWidth}px)`);
  return m[1];
}
const px = (v: string) => parseFloat(v);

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
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

const noop = (): void => {};
function renderBar(mode: 'browse' | 'author' = 'browse') {
  return render(
    <MenuBar
      stackName="Stack"
      currentCardIndex={0}
      totalCards={2}
      onPrev={noop}
      onNext={noop}
      mode={mode}
      onToggleMode={noop}
      onOpenStack={noop}
      onNewStack={noop}
    />,
  );
}

describe('menu bar size and spacing (retro.css)', () => {
  it('uses 14px text and a 38px bar', () => {
    const bar = rule('.hc-menu-bar');
    expect(px(bar['font-size'])).toBeGreaterThanOrEqual(14);
    expect(px(bar['font-size'])).toBeLessThanOrEqual(15);
    expect(bar['min-height']).toBe('var(--hc-menu-height)');
    const height = px(rule(':root')['--hc-menu-height']);
    expect(height).toBeGreaterThanOrEqual(36);
    expect(height).toBeLessThanOrEqual(40);
  });

  it('has 8px padding at the left and right edges and 8px gaps between items', () => {
    const bar = rule('.hc-menu-bar');
    expect(bar.padding).toBe('4px 8px');
    expect(bar.gap).toBe('8px');
    expect(rule('.hc-menu-bar__actions').gap).toBe('8px');
  });

  it('gives every menu button at least 28px height and 12px horizontal padding', () => {
    const button = rule('.hc-menu-bar .hc-button');
    expect(px(button['min-height'])).toBeGreaterThanOrEqual(28);
    expect(button.padding).toBe('0 12px');
    expect(px(button['font-size'])).toBe(px(rule('.hc-menu-bar')['font-size']));
  });

  it('draws the mode toggle with a visible white border on the black bar', () => {
    const mode = rule('.hc-menu-bar .hc-menu-bar__mode');
    expect(mode.border).toBe('2px solid var(--hc-white)');
    expect(mode['background-color']).toBe('var(--hc-black)');
    expect(mode.color).toBe('var(--hc-white)');
  });

  it('keeps a visible white focus ring on menu buttons', () => {
    const focus = rule('.hc-menu-bar .hc-button:focus');
    expect(focus.outline).toBe('2px solid var(--hc-white)');
    expect(px(focus['outline-offset'])).toBeGreaterThan(0);
  });

  it('uses only black and white', () => {
    const colours = CSS.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    for (const c of colours) expect(['#000000', '#ffffff', '#000', '#fff']).toContain(c.toLowerCase());
  });

  it('tightens gaps before it wraps at narrow widths', () => {
    const tight = media(720);
    expect(tight).toMatch(/\.hc-menu-bar,\s*\.hc-menu-bar__actions\s*\{\s*gap:\s*4px;/);
    expect(tight).toMatch(/\.hc-menu-bar \.hc-button\s*\{\s*padding:\s*0 8px;/);
    expect(tight).not.toMatch(/flex-wrap/);
    const wrap = media(560);
    expect(wrap).toMatch(/flex-wrap:\s*wrap/);
    // The button group must shrink to the bar width so the arrows wrap instead of being cut off.
    expect(wrap).toMatch(/\.hc-menu-bar__actions\s*\{\s*flex-shrink:\s*1;\s*min-width:\s*0;/);
    expect(rule('.hc-menu-bar')['flex-wrap']).toBeUndefined();
    expect(rule('.hc-menu-bar__name')['min-width']).toBe('0');
  });
});

describe('menu bar markup', () => {
  it('styles every control through the shared classes, with no inline size overrides', () => {
    const { container } = renderBar();
    const bar = container.querySelector<HTMLElement>('.hc-menu-bar')!;
    expect(bar.getAttribute('style')).toBeNull();
    const actions = bar.querySelector('.hc-menu-bar__actions')!;
    const buttons = Array.from(actions.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons.map((b) => b.textContent)).toEqual(['Open Stack...', 'New Stack', 'Author Mode', '◀', '▶']);
    for (const b of buttons) {
      expect(b.classList.contains('hc-button')).toBe(true);
      expect(b.getAttribute('style')).toBeNull(); // so the arrows get the same 28px height as the rest
      expect(b.getAttribute('type')).toBe('button');
    }
    expect(screen.getByRole('button', { name: 'Previous card' })).toBe(buttons[3]);
    expect(screen.getByRole('button', { name: 'Next card' })).toBe(buttons[4]);
    expect(buttons[2].classList.contains('hc-menu-bar__mode')).toBe(true);
  });

  it('labels the toggle with the mode it switches to', () => {
    expect(modeToggleLabel('browse')).toBe('Author Mode');
    expect(modeToggleLabel('author')).toBe('Browse Mode');
    renderBar('author');
    expect(screen.getByRole('button', { name: 'Browse Mode' })).toBeTruthy();
  });

  it('reaches every menu control with Tab, in order', async () => {
    renderBar();
    const user = userEvent.setup();
    const names: string[] = [];
    for (let i = 0; i < 5; i++) {
      await user.tab();
      const el = document.activeElement as HTMLElement;
      names.push(el.getAttribute('aria-label') ?? el.textContent ?? '');
    }
    expect(names).toEqual(['Open Stack...', 'New Stack', 'Author Mode', 'Previous card', 'Next card']);
  });
});

describe('content offset follows the menu bar height', () => {
  let root: Root;
  let container: HTMLDivElement;
  let saved: PropertyDescriptor | undefined;
  afterEach(() => {
    act(() => root.unmount());
    if (saved) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', saved);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetHeight;
  });

  it('uses the CSS default until measured, then the measured height (for example after wrapping)', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<BrowseModeApp />));
    const content = () => container.querySelector<HTMLElement>('.hc-menu-bar')!.nextElementSibling as HTMLElement;
    // Unmeasured in jsdom: falls back to the CSS variable.
    const contentBox = Array.from(container.firstElementChild!.children).find(
      (el) => (el as HTMLElement).style.marginTop !== '',
    ) as HTMLElement;
    expect(contentBox.style.marginTop).toBe('var(--hc-menu-height)');
    expect(content()).toBeTruthy();

    // Re-mount with a measurable height, as when the bar wraps onto two rows.
    act(() => root.unmount());
    saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 72 });
    root = createRoot(container);
    act(() => root.render(<BrowseModeApp />));
    const measured = Array.from(container.firstElementChild!.children).find(
      (el) => (el as HTMLElement).style.marginTop !== '',
    ) as HTMLElement;
    expect(measured.style.marginTop).toBe('72px');
  });
});
