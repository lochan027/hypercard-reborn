/**
 * Property-based tests for MenuBar component.
 *
 * Property 3: Menu_Bar displays correct stack name
 * Property 4: Menu_Bar displays correct card position
 *
 * Validates: Requirements 3.2, 3.3
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { MenuBar } from '../MenuBar';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Render MenuBar to an HTML string with the given props. */
function renderMenuBar(props: {
  stackName: string;
  currentCardIndex: number;
  totalCards: number;
}): string {
  return renderToStaticMarkup(
    React.createElement(MenuBar, {
      ...props,
      onPrev: () => { /* noop */ },
      onNext: () => { /* noop */ },
    }),
  );
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Non-empty string with printable characters (no HTML entities that would
 *  be escaped into unrecognisable form by React's server renderer).
 *
 *  React escapes: & → &amp;  " → &quot;  ' → &#x27;  < → &lt;  > → &gt;
 *  We exclude all five so a plain string.includes() check works directly. */
const stackNameArb: fc.Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 50 })
  .filter((s) => s.trim().length > 0)
  .filter((s) => !/<|>|&|"|'/.test(s));

// ---------------------------------------------------------------------------
// Feature: browse-mode, Property 3: Menu_Bar displays correct stack name
// ---------------------------------------------------------------------------

describe('MenuBar — Property 3: Menu_Bar displays correct stack name', () => {
  it('Property 3 — rendered output contains the stack name', () => {
    // Feature: browse-mode, Property 3: Menu_Bar displays correct stack name
    fc.assert(
      fc.property(stackNameArb, (stackName) => {
        const html = renderMenuBar({
          stackName,
          currentCardIndex: 0,
          totalCards: 1,
        });
        expect(html).toContain(stackName);
      }),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Feature: browse-mode, Property 4: Menu_Bar displays correct card position
// ---------------------------------------------------------------------------

describe('MenuBar — Property 4: Menu_Bar displays correct card position', () => {
  it('Property 4 — rendered output contains "Card N of M"', () => {
    // Feature: browse-mode, Property 4: Menu_Bar displays correct card position
    const arb = fc
      .integer({ min: 1, max: 1000 })
      .chain((totalCards) =>
        fc.tuple(
          fc.constant(totalCards),
          fc.integer({ min: 0, max: totalCards - 1 }),
        ),
      );

    fc.assert(
      fc.property(arb, ([totalCards, currentCardIndex]) => {
        const html = renderMenuBar({ stackName: 'Test', currentCardIndex, totalCards });
        const expected = `Card ${currentCardIndex + 1} of ${totalCards}`;
        expect(html).toContain(expected);
      }),
      { numRuns: 100 },
    );
  });
});
