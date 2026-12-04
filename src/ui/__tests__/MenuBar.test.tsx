/**
 * Unit tests for MenuBar
 * Requirements: 3.5, 3.6, 3.7
 *
 * Tests:
 * - onPrev callback fires when Previous button is clicked
 * - onNext callback fires when Next button is clicked
 * - Previous and Next buttons have correct aria-label attributes
 */

// @vitest-environment happy-dom

import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import userEvent from '@testing-library/user-event';
import { MenuBar } from '../MenuBar';

// Tell React that this environment supports act() — suppresses the dev warning.
beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DEFAULT_PROPS = {
  stackName: 'Test Stack',
  currentCardIndex: 0,
  totalCards: 3,
};

function render(element: React.ReactElement): { container: HTMLElement } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return { container };
}

afterEach(() => {
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MenuBar — navigation callbacks', () => {
  it('calls onPrev when the Previous button is clicked', () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();

    const { container } = render(
      <MenuBar {...DEFAULT_PROPS} onPrev={onPrev} onNext={onNext} />,
    );

    const prevBtn = container.querySelector<HTMLButtonElement>('[aria-label="Previous card"]');
    expect(prevBtn).not.toBeNull();

    act(() => {
      prevBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onPrev).toHaveBeenCalledOnce();
    expect(onNext).not.toHaveBeenCalled();
  });

  it('calls onNext when the Next button is clicked', () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();

    const { container } = render(
      <MenuBar {...DEFAULT_PROPS} onPrev={onPrev} onNext={onNext} />,
    );

    const nextBtn = container.querySelector<HTMLButtonElement>('[aria-label="Next card"]');
    expect(nextBtn).not.toBeNull();

    act(() => {
      nextBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onNext).toHaveBeenCalledOnce();
    expect(onPrev).not.toHaveBeenCalled();
  });
});

describe('MenuBar — mode toggle (author-mode Requirements 1.1, 1.2)', () => {
  const props = { ...DEFAULT_PROPS, onPrev: vi.fn(), onNext: vi.fn() };
  const getSwitch = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('[data-testid="mode-toggle"]')!;
  const buttonNamed = (c: HTMLElement, name: string) =>
    Array.from(c.querySelectorAll<HTMLButtonElement>('button')).filter((b) => b.textContent === name);
  it('renders a native button whose accessible name is its visible label', () => {
    const { container } = render(<MenuBar {...props} mode="browse" onToggleMode={vi.fn()} />);
    const sw = getSwitch(container);
    expect(sw).not.toBeNull();
    expect(sw.tagName.toLowerCase()).toBe('button');
    expect(sw.getAttribute('type')).toBe('button');
    // No aria-label or switch role: the name comes from the visible text, so they always match.
    expect(sw.hasAttribute('aria-label')).toBe(false);
    expect(sw.hasAttribute('role')).toBe(false);
    expect(sw.hasAttribute('aria-checked')).toBe(false);
    expect(sw.textContent).toBe('Author Mode');
    expect(sw.disabled).toBe(false);
  });
  it('offers "Author Mode" while browsing', () => {
    const { container } = render(<MenuBar {...props} mode="browse" onToggleMode={vi.fn()} />);
    expect(getSwitch(container).textContent).toBe('Author Mode');
    expect(buttonNamed(container, 'Browse Mode')).toHaveLength(0);
  });
  it('offers "Browse Mode" while authoring', () => {
    const { container } = render(<MenuBar {...props} mode="author" onToggleMode={vi.fn()} />);
    expect(getSwitch(container).textContent).toBe('Browse Mode');
    expect(buttonNamed(container, 'Author Mode')).toHaveLength(0);
  });
  it('defaults to browse when mode is omitted', () => {
    const { container } = render(<MenuBar {...props} onToggleMode={vi.fn()} />);
    expect(getSwitch(container).textContent).toBe('Author Mode');
  });
  it('renders no toggle when onToggleMode is not provided', () => {
    const { container } = render(<MenuBar {...props} />);
    expect(container.querySelector('[data-testid="mode-toggle"]')).toBeNull();
    expect(buttonNamed(container, 'Author Mode')).toHaveLength(0);
    expect(buttonNamed(container, 'Browse Mode')).toHaveLength(0);
  });

  it('calls onToggleMode on click', () => {
    const onToggleMode = vi.fn();
    const { container } = render(<MenuBar {...props} mode="browse" onToggleMode={onToggleMode} />);
    act(() => {
      getSwitch(container).click();
    });
    expect(onToggleMode).toHaveBeenCalledOnce();
  });

  it('calls onToggleMode when activated with Enter', async () => {
    const onToggleMode = vi.fn();
    const { container } = render(<MenuBar {...props} mode="browse" onToggleMode={onToggleMode} />);
    const sw = getSwitch(container);
    sw.focus();
    await userEvent.keyboard('{Enter}');
    expect(onToggleMode).toHaveBeenCalledOnce();
  });

  it('calls onToggleMode when activated with Space', async () => {
    const onToggleMode = vi.fn();
    const { container } = render(<MenuBar {...props} mode="browse" onToggleMode={onToggleMode} />);
    const sw = getSwitch(container);
    sw.focus();
    await userEvent.keyboard(' ');
    expect(onToggleMode).toHaveBeenCalledOnce();
  });
});

describe('MenuBar — stack library actions (stack-library Requirements 1.1, 2.1, 6.1, 6.2)', () => {
  const props = { ...DEFAULT_PROPS, onPrev: vi.fn(), onNext: vi.fn() };
  const byText = (c: HTMLElement, text: string) =>
    Array.from(c.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent === text);

  it('renders no stack actions when the props are omitted', () => {
    const { container } = render(<MenuBar {...props} />);
    expect(byText(container, 'Open Stack...')).toBeUndefined();
    expect(byText(container, 'New Stack')).toBeUndefined();
  });

  it('renders native buttons that call their callbacks on click', () => {
    const onOpenStack = vi.fn();
    const onNewStack = vi.fn();
    const { container } = render(
      <MenuBar {...props} onOpenStack={onOpenStack} onNewStack={onNewStack} />,
    );
    const open = byText(container, 'Open Stack...')!;
    const create = byText(container, 'New Stack')!;
    expect(open.tagName.toLowerCase()).toBe('button');
    expect(create.tagName.toLowerCase()).toBe('button');
    act(() => open.click());
    expect(onOpenStack).toHaveBeenCalledOnce();
    expect(onNewStack).not.toHaveBeenCalled();
    act(() => create.click());
    expect(onNewStack).toHaveBeenCalledOnce();
  });

  it('activates with Enter and Space from the keyboard', async () => {
    const onOpenStack = vi.fn();
    const onNewStack = vi.fn();
    const { container } = render(
      <MenuBar {...props} onOpenStack={onOpenStack} onNewStack={onNewStack} />,
    );
    byText(container, 'Open Stack...')!.focus();
    await userEvent.keyboard('{Enter}');
    expect(onOpenStack).toHaveBeenCalledOnce();
    byText(container, 'New Stack')!.focus();
    await userEvent.keyboard(' ');
    expect(onNewStack).toHaveBeenCalledOnce();
  });
});

describe('MenuBar — aria-label attributes', () => {
  it('Previous button has aria-label="Previous card"', () => {
    const { container } = render(
      <MenuBar {...DEFAULT_PROPS} onPrev={vi.fn()} onNext={vi.fn()} />,
    );

    const prevBtn = container.querySelector('[aria-label="Previous card"]');
    expect(prevBtn).not.toBeNull();
    expect(prevBtn!.tagName.toLowerCase()).toBe('button');
  });

  it('Next button has aria-label="Next card"', () => {
    const { container } = render(
      <MenuBar {...DEFAULT_PROPS} onPrev={vi.fn()} onNext={vi.fn()} />,
    );

    const nextBtn = container.querySelector('[aria-label="Next card"]');
    expect(nextBtn).not.toBeNull();
    expect(nextBtn!.tagName.toLowerCase()).toBe('button');
  });
});
