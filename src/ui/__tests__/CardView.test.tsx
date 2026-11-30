/**
 * Unit tests for CardView
 * Requirements: 2.3
 *
 * Tests:
 * - Canvas has explicit pixel dimensions of 512 × 342 px.
 * - onButtonClick is forwarded with the correct cardId and buttonId.
 * - onFieldChange is forwarded with the correct cardId, fieldId, and value.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import type { Stack } from '../../engine/index';
import CardView from '../CardView';
import { sampleStack } from '../sample-stack';

// Suppress React act() environment warning, and polyfill ResizeObserver which
// jsdom does not implement.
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Renders CardView into a fresh container and returns that container. */
function renderCardView(
  stack: Stack,
  onButtonClick: (cardId: string, buttonId: string) => void,
  onFieldChange: (cardId: string, fieldId: string, text: string) => void,
): HTMLDivElement {
  const container = document.createElement('div');
  // Give the wrapper a width so the scale calculation has a baseline.
  container.style.width = '512px';
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <CardView
        stack={stack}
        onButtonClick={onButtonClick}
        onFieldChange={onFieldChange}
      />,
    );
  });
  return container;
}

afterEach(() => {
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// A minimal single-card stack used for prop-forwarding tests so we know
// the exact ids of every button and field.
// ---------------------------------------------------------------------------
const minimalStack: Stack = {
  id: 'stack-test',
  name: 'Test Stack',
  backgrounds: [{ id: 'bg-1', name: 'Background', fields: [] }],
  cards: [
    {
      id: 'card-A',
      name: 'Card A',
      backgroundId: 'bg-1',
      buttons: [
        {
          id: 'btn-A1',
          name: 'Click Me',
          style: 'default',
          rect: { x: 10, y: 10, w: 100, h: 30 },
          script: 'on mouseUp\nend mouseUp',
        },
      ],
      fields: [
        {
          id: 'fld-A1',
          name: 'My Field',
          rect: { x: 10, y: 60, w: 200, h: 50 },
          text: 'Hello',
        },
      ],
    },
  ],
  currentCardIndex: 0,
  metadata: {
    createdAt: '2024-01-01T00:00:00.000Z',
    modifiedAt: '2024-01-01T00:00:00.000Z',
  },
};

// ---------------------------------------------------------------------------
// Tests: Canvas dimensions (Requirement 2.3)
// ---------------------------------------------------------------------------

describe('CardView — canvas dimensions', () => {
  it('renders the inner canvas div with width 512px and height 342px', () => {
    const container = renderCardView(sampleStack, vi.fn(), vi.fn());

    // The inner canvas is the div with explicit 512×342 inline styles.
    // It is a child of the outer scale-wrapper div.
    const canvases = container.querySelectorAll<HTMLDivElement>('div[style]');
    const canvas = Array.from(canvases).find(
      (el) => el.style.width === '512px' && el.style.height === '342px',
    );

    expect(canvas, 'Could not find a div with width:512px and height:342px').toBeDefined();
    expect(canvas!.style.width).toBe('512px');
    expect(canvas!.style.height).toBe('342px');
  });
});

// ---------------------------------------------------------------------------
// Tests: onButtonClick forwarding (Requirement 2.3)
// ---------------------------------------------------------------------------

describe('CardView — onButtonClick forwarding', () => {
  it('calls onButtonClick with the correct cardId and buttonId when a button is clicked', () => {
    const onButtonClick = vi.fn();
    const container = renderCardView(minimalStack, onButtonClick, vi.fn());

    const btn = container.querySelector('button');
    expect(btn, 'Expected at least one <button> to be rendered').not.toBeNull();

    act(() => {
      btn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onButtonClick).toHaveBeenCalledOnce();
    expect(onButtonClick).toHaveBeenCalledWith('card-A', 'btn-A1');
  });

  it('does not call onFieldChange when a button is clicked', () => {
    const onButtonClick = vi.fn();
    const onFieldChange = vi.fn();
    const container = renderCardView(minimalStack, onButtonClick, onFieldChange);

    const btn = container.querySelector('button');
    act(() => {
      btn!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onFieldChange).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Tests: onFieldChange forwarding (Requirement 2.3)
// ---------------------------------------------------------------------------

describe('CardView — onFieldChange forwarding', () => {
  it('calls onFieldChange with the correct cardId, fieldId, and new value when a textarea changes', () => {
    const onFieldChange = vi.fn();
    const container = renderCardView(minimalStack, vi.fn(), onFieldChange);

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea, 'Expected at least one <textarea> to be rendered').not.toBeNull();

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        textarea,
        'updated text',
      );
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(onFieldChange).toHaveBeenCalledOnce();
    expect(onFieldChange).toHaveBeenCalledWith('card-A', 'fld-A1', 'updated text');
  });

  it('does not call onButtonClick when a textarea changes', () => {
    const onButtonClick = vi.fn();
    const onFieldChange = vi.fn();
    const container = renderCardView(minimalStack, onButtonClick, onFieldChange);

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        textarea,
        'some value',
      );
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(onButtonClick).not.toHaveBeenCalled();
  });
});
