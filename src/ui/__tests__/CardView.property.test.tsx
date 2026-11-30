/**
 * Property-based tests for CardView.
 *
 * Feature: browse-mode, Property 1: Card_View renders all buttons and fields
 *
 * Property 1: Card_View renders all buttons and fields
 * For any card with an arbitrary number of buttons and fields, the rendered
 * CardView contains exactly that many <button> elements and exactly that many
 * <textarea> elements — no more, no fewer.
 *
 * Validates: Requirements 2.1
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Button, Field } from '../../engine/index';
import { sampleStack } from '../sample-stack';
import CardView from '../CardView';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Count occurrences of a self-closing or regular HTML tag in a markup string.
 * We match opening tags only (e.g. `<button` and `<textarea`) to avoid
 * double-counting closing tags.
 */
function countTag(html: string, tag: string): number {
  const pattern = new RegExp(`<${tag}[\\s>]`, 'g');
  return (html.match(pattern) ?? []).length;
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Non-negative integer dimensions for a Rect. */
const dimArb = fc.integer({ min: 0, max: 500 });

/** Integer coords for a Rect. */
const coordArb = fc.integer({ min: 0, max: 500 });

/** A valid Rect value. */
const rectArb = fc.record({
  x: coordArb,
  y: coordArb,
  w: dimArb,
  h: dimArb,
});

/** Arbitrary array of Button values with unique ids. */
const buttonsArb: fc.Arbitrary<Button[]> = fc
  .array(
    fc.record({
      name: fc.string({ minLength: 1, maxLength: 30 }),
      rect: rectArb,
    }),
    { minLength: 0, maxLength: 10 },
  )
  .map((items) =>
    items.map((item, i) => ({
      id: `btn-gen-${i}`,
      name: item.name,
      rect: item.rect,
      style: 'default' as const,
    })),
  );

/** Arbitrary array of Field values with unique ids. */
const fieldsArb: fc.Arbitrary<Field[]> = fc
  .array(
    fc.record({
      name: fc.string({ minLength: 1, maxLength: 30 }),
      rect: rectArb,
    }),
    { minLength: 0, maxLength: 10 },
  )
  .map((items) =>
    items.map((item, i) => ({
      id: `fld-gen-${i}`,
      name: item.name,
      rect: item.rect,
      text: '',
    })),
  );

// ---------------------------------------------------------------------------
// Property 1: Card_View renders all buttons and fields
// Feature: browse-mode, Property 1: Card_View renders all buttons and fields
// ---------------------------------------------------------------------------

describe('CardView — Property 1: Card_View renders all buttons and fields', () => {
  /**
   * Feature: browse-mode, Property 1: Card_View renders all buttons and fields
   * Validates: Requirements 2.1
   */
  it('rendered <button> count equals buttons.length and <textarea> count equals fields.length', () => {
    fc.assert(
      fc.property(buttonsArb, fieldsArb, (buttons, fields) => {
        // Build a stack derived from sampleStack, overriding card-1's
        // buttons and fields with the generated arrays. currentCardIndex: 0
        // ensures CardView renders this card.
        const stack = {
          ...sampleStack,
          currentCardIndex: 0,
          cards: [
            {
              ...sampleStack.cards[0],
              buttons,
              fields,
            },
            ...sampleStack.cards.slice(1),
          ],
        };

        const html = renderToStaticMarkup(
          React.createElement(CardView, {
            stack,
            onFieldChange: () => undefined,
            onButtonClick: () => undefined,
          }),
        );

        const renderedButtonCount = countTag(html, 'button');
        const renderedTextareaCount = countTag(html, 'textarea');

        expect(renderedButtonCount).toBe(buttons.length);
        expect(renderedTextareaCount).toBe(fields.length);
      }),
      { numRuns: 100 },
    );
  });
});
