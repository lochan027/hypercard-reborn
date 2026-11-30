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
