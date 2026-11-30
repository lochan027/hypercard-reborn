// @vitest-environment jsdom

/**
 * Property-based tests for FieldComponent.
 *
 * Feature: browse-mode, Property 5: Field_Component reflects field text from stack
 *
 * Property 5: Field_Component reflects field text from stack
 * For any field text value stored in the stack, the <textarea> rendered by
 * FieldComponent has that string as its `value`.
 *
 * Validates: Requirements 5.2
 */

import React from 'react';
import { describe, it, expect, beforeAll } from 'vitest';
import * as fc from 'fast-check';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { setFieldText } from '../../engine/index';
import { sampleStack } from '../sample-stack';
import FieldComponent from '../FieldComponent';

// Tell React we are in an act()-capable test environment so it doesn't
// emit "not configured to support act(...)" warnings in jsdom.
beforeAll(() => {
  // @ts-expect-error — global flag recognised by React internals
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Render a React element into a fresh detached div, run assertions via
 * `inspect`, then unmount and discard the container. Each call is fully
 * isolated so roots are never reused across fast-check iterations.
 */
function withRender(
  element: React.ReactElement,
  inspect: (container: HTMLDivElement) => void,
): void {
  const div = document.createElement('div');
  document.body.appendChild(div);
  const root = createRoot(div);

  act(() => {
    root.render(element);
  });

  try {
    inspect(div);
  } finally {
    act(() => {
      root.unmount();
    });
    div.remove();
  }
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/**
 * Arbitrary field text: any unicode string up to 500 characters, covering
 * empty strings, newlines, and special characters to maximise coverage of the
 * value-reflection property.
 */
const fieldTextArb: fc.Arbitrary<string> = fc.string({ maxLength: 500 });

// ---------------------------------------------------------------------------
// Property 5: Field_Component reflects field text from stack
// ---------------------------------------------------------------------------

describe('FieldComponent — Property 5: Field_Component reflects field text from stack', () => {
  /**
   * Feature: browse-mode, Property 5: Field_Component reflects field text from stack
   * Validates: Requirements 5.2
   */
  it('textarea value equals the field text stored in the stack', () => {
    // Use a stable target from the sample stack: card-1 / field fld-1-1
    const targetCard = sampleStack.cards[0];
    const targetField = targetCard.fields[0];

    fc.assert(
      fc.property(fieldTextArb, (generatedText) => {
        // Build a stack whose target field holds the generated text
        const result = setFieldText(sampleStack, targetCard.id, targetField.id, generatedText);
        expect(result.ok).toBe(true);
        if (!result.ok) return; // TS narrowing — fast-check records the failed expect
        const stackWithText = result.value;

        // Render FieldComponent and assert the textarea value matches
        withRender(
          <FieldComponent
            field={targetField}
            cardId={targetCard.id}
            stack={stackWithText}
            onChange={() => undefined}
          />,
          (container) => {
            const textarea = container.querySelector('textarea');
            expect(textarea).not.toBeNull();
            expect(textarea!.value).toBe(generatedText);
          },
        );
      }),
      { numRuns: 100 },
    );
  });
});
