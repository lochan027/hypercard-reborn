/**
 * Unit tests for the pending state of ButtonComponent and CardView's
 * pendingButtonIds pass-through.
 * Requirements: 9.1, 9.2, 9.6
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import type { Button } from '../../engine/index';
import { currentCard } from '../../engine/index';
import ButtonComponent from '../ButtonComponent';
import CardView from '../CardView';
import { sampleStack } from '../sample-stack';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const retroCss = readFileSync(resolve(__dirname, '../retro.css'), 'utf8');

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

function makeButton(overrides?: Partial<Button>): Button {
  return {
    id: 'btn-1',
    name: 'Ask',
    rect: { x: 10, y: 20, w: 100, h: 30 },
    style: 'default',
    ...overrides,
  };
}

function render(element: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  container.style.width = '512px';
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return container;
}

function renderButton(pending: boolean, onClick = vi.fn()) {
  const container = render(
    <ButtonComponent button={makeButton()} cardId="card-1" onClick={onClick} pending={pending} />,
  );
  return { container, onClick, btn: container.querySelector('button') as HTMLButtonElement };
}

describe('ButtonComponent — pending indicator', () => {
  it('shows a role="status" element with "thinking..." when pending', () => {
    const { container } = renderButton(true);
    const status = container.querySelector('[role="status"]');
    expect(status).not.toBeNull();
    expect(status!.textContent).toBe('thinking...');
  });

  it('shows no status element when not pending', () => {
    const { container } = renderButton(false);
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.textContent).not.toContain('thinking...');
  });

  it('applies the pending class only when pending', () => {
    expect(renderButton(true).btn.classList.contains('hc-button--pending')).toBe(true);
    document.body.innerHTML = '';
    expect(renderButton(false).btn.classList.contains('hc-button--pending')).toBe(false);
  });

  it('shows no status element in author mode even if pending', () => {
    const container = render(
      <ButtonComponent button={makeButton()} cardId="card-1" onClick={vi.fn()} pending mode="author" />,
    );
    expect(container.querySelector('[role="status"]')).toBeNull();
  });
});

describe('ButtonComponent — input while pending', () => {
  it('does not call onClick on click', () => {
    const { btn, onClick } = renderButton(true);
    act(() => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('does not call onClick on Enter', () => {
    const { btn, onClick } = renderButton(true);
    act(() => {
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    expect(onClick).not.toHaveBeenCalled();
  });

  it('still calls onClick on click and Enter when not pending', () => {
    const { btn, onClick } = renderButton(false);
    act(() => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('remains focusable while pending', () => {
    const { btn } = renderButton(true);
    expect(btn.disabled).toBe(false);
    expect(btn.tabIndex).toBeGreaterThanOrEqual(0);
    act(() => {
      btn.focus();
    });
    expect(document.activeElement).toBe(btn);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('CardView — pendingButtonIds pass-through', () => {
  const card = currentCard(sampleStack);
  const [first, second] = card.buttons;

  function renderCardView(pendingButtonIds?: ReadonlySet<string>) {
    const onButtonClick = vi.fn();
    const container = render(
      <CardView
        stack={sampleStack}
        onButtonClick={onButtonClick}
        onFieldChange={vi.fn()}
        pendingButtonIds={pendingButtonIds}
      />,
    );
    return { container, onButtonClick };
  }

  it('marks only buttons whose ids are in pendingButtonIds', () => {
    expect(first).toBeDefined();
    const { container } = renderCardView(new Set([first.id]));
    const pending = container.querySelectorAll('.hc-button--pending');
    expect(pending).toHaveLength(1);
    expect(pending[0].textContent).toBe(first.name);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    if (second) {
      const others = Array.from(container.querySelectorAll('button')).filter(
        (b) => b.textContent === second.name,
      );
      expect(others.every((b) => !b.classList.contains('hc-button--pending'))).toBe(true);
    }
  });

  it('shows no pending UI when pendingButtonIds is omitted or empty', () => {
    for (const ids of [undefined, new Set<string>()]) {
      const { container } = renderCardView(ids);
      expect(container.querySelector('.hc-button--pending')).toBeNull();
      expect(container.querySelector('[role="status"]')).toBeNull();
      document.body.innerHTML = '';
    }
  });

  it('does not forward clicks from a pending button', () => {
    const { container, onButtonClick } = renderCardView(new Set([first.id]));
    const btn = container.querySelector('.hc-button--pending') as HTMLButtonElement;
    act(() => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onButtonClick).not.toHaveBeenCalled();
  });
});

describe('pending styling — 1-bit only', () => {
  /** Extracts the bodies of every rule whose selector mentions the given token. */
  function rulesFor(token: string): string[] {
    const bodies: string[] = [];
    const re = /([^{}]+)\{([^}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(retroCss)) !== null) {
      if (m[1].includes(token)) bodies.push(m[2]);
    }
    return bodies;
  }

  const allowedWords = new Set(['black', 'white', 'transparent']);

  function assertOneBit(css: string) {
    const hexes = css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
    for (const h of hexes) expect(['#000', '#000000', '#fff', '#ffffff']).toContain(h.toLowerCase());
    expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla)\s*\(/i);
    const named = css.match(/\b(red|green|blue|yellow|orange|purple|pink|gray|grey|cyan|magenta|brown|silver|gold)\b/gi) ?? [];
    expect(named).toEqual([]);
    expect(allowedWords.has('black')).toBe(true);
  }

  it('pending and status rules exist and use only black/white/transparent', () => {
    const pendingRules = rulesFor('hc-button--pending');
    const statusRules = rulesFor('.hc-button-status');
    expect(pendingRules.length).toBeGreaterThan(0);
    expect(statusRules.length).toBeGreaterThan(0);
    for (const body of [...pendingRules, ...statusRules]) {
      assertOneBit(body);
      for (const v of body.match(/var\(--hc-[a-z-]+\)/g) ?? []) {
        expect(['var(--hc-black)', 'var(--hc-white)', 'var(--hc-font)']).toContain(v);
      }
    }
  });

  it('palette variables resolve to pure black and white', () => {
    expect(retroCss).toMatch(/--hc-black:\s*#000000/i);
    expect(retroCss).toMatch(/--hc-white:\s*#FFFFFF/i);
  });
});
