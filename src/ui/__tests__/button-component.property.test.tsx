// @vitest-environment jsdom

/**
 * Property-based tests for ButtonComponent.
 *
 * Feature: browse-mode, Property 2: Absolute positioning matches Rect
 * Feature: browse-mode, Property 6: Button_Component displays button name
 *
 * Validates: Requirements 4.2, 2.2
 */

import { describe, it, afterEach, beforeAll } from 'vitest';
import * as fc from 'fast-check';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ButtonComponent from '../ButtonComponent';

// Tell React that all code in this file runs inside an act() environment so
// that the "not configured to support act(...)" warning is suppressed.
beforeAll(() => {
  // @ts-expect-error – IS_REACT_ACT_ENVIRONMENT is a global React sets in test environments
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let container: HTMLDivElement;

function setup(): HTMLDivElement {
  const div = document.createElement('div');
  document.body.appendChild(div);
  return div;
}

function teardown(div: HTMLDivElement) {
  document.body.removeChild(div);
}

afterEach(() => {
  if (container) {
    teardown(container);
  }
});

function renderButton(
  id: string,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  cardId: string,
  onClick: (cardId: string, buttonId: string) => void,
): HTMLButtonElement {
  container = setup();
  const root = createRoot(container);

  act(() => {
    root.render(
      <ButtonComponent
        button={{ id, name, rect: { x, y, w, h }, style: 'default' }}
        cardId={cardId}
        onClick={onClick}
      />,
    );
  });

  const btn = container.querySelector('button');
  if (!btn) throw new Error('No <button> rendered');
  return btn;
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Integer coords (can be negative — absolute positioning allows it). */
const coordArb = fc.integer({ min: -1000, max: 1000 });

/** Non-negative integer dimensions. */
const dimArb = fc.integer({ min: 0, max: 1000 });

/** Valid Rect with integer coords and non-negative dimensions. */
const rectArb = fc.record({
  x: coordArb,
  y: coordArb,
  w: dimArb,
  h: dimArb,
});

/** Non-empty button name string. */
const buttonNameArb = fc.string({ minLength: 1, maxLength: 100 });

/** Short non-empty string id. */
const idArb = fc.string({ minLength: 1, maxLength: 20 });

// ---------------------------------------------------------------------------
// Property 2: Absolute positioning matches Rect
// Feature: browse-mode, Property 2: Absolute positioning matches Rect
// ---------------------------------------------------------------------------

describe('Property 2 — Absolute positioning matches Rect', () => {
  it('rendered <button> style matches the given Rect values', () => {
    // Feature: browse-mode, Property 2: Absolute positioning matches Rect
    fc.assert(
      fc.property(rectArb, idArb, idArb, ({ x, y, w, h }, btnId, cardId) => {
        const btn = renderButton(btnId, 'Test', x, y, w, h, cardId, () => {});

        const style = btn.style;
        const leftOk = style.left === `${x}px`;
        const topOk = style.top === `${y}px`;
        const widthOk = style.width === `${w}px`;
        const heightOk = style.height === `${h}px`;

        return leftOk && topOk && widthOk && heightOk;
      }),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 6: Button_Component displays button name
// Feature: browse-mode, Property 6: Button_Component displays button name
// ---------------------------------------------------------------------------

describe('Property 6 — Button_Component displays button name', () => {
  it('rendered <button> text content matches button.name', () => {
    // Feature: browse-mode, Property 6: Button_Component displays button name
    fc.assert(
      fc.property(buttonNameArb, idArb, idArb, (name, btnId, cardId) => {
        const btn = renderButton(btnId, name, 0, 0, 100, 30, cardId, () => {});
        return btn.textContent === name;
      }),
      { numRuns: 100 },
    );
  });
});
