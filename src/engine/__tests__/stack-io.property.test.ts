/**
 * Property-based tests for stack export/import.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { saveStack, importStackFromText } from '../stack-serialise';
import { validateStack } from '../stack-validate';
import type { Stack, Background, Card, Button, Field, Rect, BackgroundField } from '../stack-types';

// ── Arbitraries (same style as stack-serialise.property.test.ts) ─────────────

const idArb: fc.Arbitrary<string> = fc.string({ minLength: 1, maxLength: 20 });

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: -10_000, max: 10_000 }),
  y: fc.integer({ min: -10_000, max: 10_000 }),
  w: fc.integer({ min: 0, max: 5_000 }),
  h: fc.integer({ min: 0, max: 5_000 }),
});

const bgFieldArb: fc.Arbitrary<BackgroundField> = fc.record({
  id: idArb,
  name: idArb,
  rect: rectArb,
});

const backgroundArb: fc.Arbitrary<Background> = fc.record({
  id: idArb,
  name: idArb,
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  fields: fc.array(bgFieldArb, { maxLength: 3 }),
});

const buttonArb: fc.Arbitrary<Button> = fc.record({
  id: idArb,
  name: idArb,
  rect: rectArb,
  style: fc.constantFrom('default', 'transparent', 'checkbox', 'radio') as fc.Arbitrary<Button['style']>,
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
});

const fieldArb: fc.Arbitrary<Field> = fc.record({
  id: idArb,
  name: idArb,
  rect: rectArb,
  text: fc.string({ maxLength: 100 }),
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
});

function cardArb(backgroundId: string): fc.Arbitrary<Card> {
  return fc.record({
    id: idArb,
    name: idArb,
    backgroundId: fc.constant(backgroundId),
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
    buttons: fc.array(buttonArb, { maxLength: 3 }),
    fields: fc.array(fieldArb, { maxLength: 3 }),
  });
}

const validStackArb: fc.Arbitrary<Stack> = fc
  .array(backgroundArb, { minLength: 1, maxLength: 3 })
  .chain((backgrounds) => {
    const anyCardArb = fc
      .integer({ min: 0, max: backgrounds.length - 1 })
      .chain((bgIdx) => cardArb(backgrounds[bgIdx].id));

    return fc.array(anyCardArb, { minLength: 0, maxLength: 4 }).chain((cards) => {
      const idxArb =
        cards.length === 0 ? fc.constant(0) : fc.integer({ min: 0, max: cards.length - 1 });

      return idxArb.map(
        (currentCardIndex): Stack => ({
          id: 'stack-io-test',
          name: 'IO Test Stack',
          backgrounds,
          cards,
          currentCardIndex,
          script: undefined,
          metadata: {
            createdAt: '2024-01-01T00:00:00.000Z',
            modifiedAt: '2024-01-01T00:00:00.000Z',
          },
        }),
      );
    });
  });

// ── Property 8 ───────────────────────────────────────────────────────────────

describe('Stack import/export', () => {
  /**
   * Feature: author-mode, Property 8: Export then import round-trips
   *
   * **Validates: Requirements 7.3**
   */
  it('Feature: author-mode, Property 8: Export then import round-trips', () => {
    fc.assert(
      fc.property(validStackArb, (stack) => {
        const result = importStackFromText(saveStack(stack));

        expect(
          result.ok,
          result.ok ? '' : `importStackFromText failed: ${result.error.message}`,
        ).toBe(true);
        if (!result.ok) return;

        expect(result.value).toEqual(stack);
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Feature: author-mode, Property 9: Import never throws and always resolves to a valid stack or a reported error
   *
   * **Validates: Requirements 8.4, 8.6**
   */
  it('Feature: author-mode, Property 9: Import never throws and always resolves to a valid stack or a reported error', () => {
    // Structurally broken JSON: valid stack JSON with a mutation, or well-formed non-stack JSON.
    const brokenJsonArb: fc.Arbitrary<string> = fc.oneof(
      // truncated stack JSON
      fc
        .tuple(validStackArb, fc.double({ min: 0, max: 1, noNaN: true }))
        .map(([s, f]) => {
          const text = saveStack(s);
          return text.slice(0, Math.floor(text.length * f));
        }),
      // top-level key removed or replaced with a wrong-typed value
      fc
        .tuple(
          validStackArb,
          fc.constantFrom('id', 'name', 'backgrounds', 'cards', 'currentCardIndex', 'metadata'),
          fc.oneof(fc.constant(undefined), fc.jsonValue()),
        )
        .map(([s, key, replacement]) => {
          const obj: Record<string, unknown> = JSON.parse(saveStack(s));
          if (replacement === undefined) delete obj[key];
          else obj[key] = replacement;
          return JSON.stringify(obj);
        }),
      // arbitrary well-formed JSON that is (almost certainly) not a stack
      fc.jsonValue().map((v) => JSON.stringify(v)),
    );

    const inputArb: fc.Arbitrary<string> = fc.oneof(
      fc.string(),
      fc.string({ unit: 'binary' }),
      validStackArb.map((s) => saveStack(s)),
      brokenJsonArb,
    );

    fc.assert(
      fc.property(inputArb, (text) => {
        let result: ReturnType<typeof importStackFromText> | undefined;
        expect(() => {
          result = importStackFromText(text);
        }).not.toThrow();
        if (!result) return;

        if (result.ok) {
          expect(validateStack(result.value).ok).toBe(true);
        } else {
          expect(typeof result.error.message).toBe('string');
          expect(result.error.message.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 200 },
    );
  });
});
