/**
 * Feature: agent-buttons, Property 7: Persona round-trips through save and load
 *
 * **Validates: Requirements 8.9, 8.11, 8.12**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { saveStack, loadStack } from './stack-serialise';
import type { Stack, Background, Card, Button, Rect } from './stack-types';

const idArb = fc.string({ minLength: 1, maxLength: 20 });

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: -10_000, max: 10_000 }),
  y: fc.integer({ min: -10_000, max: 10_000 }),
  w: fc.integer({ min: 0, max: 5_000 }),
  h: fc.integer({ min: 0, max: 5_000 }),
});

// Absent, empty, or up to 500 characters (including non-ASCII / unicode).
const personaArb: fc.Arbitrary<string | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.constant(''),
  fc.string({ maxLength: 500, unit: 'binary' }).filter((s) => s.length <= 500),
  fc.string({ minLength: 500, maxLength: 500 }),
);

const buttonArb: fc.Arbitrary<Button> = fc
  .record({
    id: idArb,
    name: idArb,
    rect: rectArb,
    style: fc.constantFrom('default', 'transparent', 'checkbox', 'radio') as fc.Arbitrary<
      Button['style']
    >,
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
    persona: personaArb,
  })
  .map(({ persona, ...rest }) => (persona === undefined ? rest : { ...rest, persona }));

const backgroundArb: fc.Arbitrary<Background> = fc.record({
  id: idArb,
  name: idArb,
  script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  fields: fc.constant([]),
});

function cardArb(backgroundId: string): fc.Arbitrary<Card> {
  return fc.record({
    id: idArb,
    name: idArb,
    backgroundId: fc.constant(backgroundId),
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
    buttons: fc.array(buttonArb, { maxLength: 4 }),
    fields: fc.constant([]),
  });
}

const stackArb: fc.Arbitrary<Stack> = fc
  .array(backgroundArb, { minLength: 1, maxLength: 2 })
  .chain((backgrounds) =>
    fc
      .array(
        fc
          .integer({ min: 0, max: backgrounds.length - 1 })
          .chain((i) => cardArb(backgrounds[i].id)),
        { minLength: 1, maxLength: 3 },
      )
      .chain((cards) =>
        fc.integer({ min: 0, max: cards.length - 1 }).map(
          (currentCardIndex): Stack => ({
            id: 'persona-test',
            name: 'Persona Test',
            backgrounds,
            cards,
            currentCardIndex,
            script: undefined,
            metadata: {
              createdAt: '2024-01-01T00:00:00.000Z',
              modifiedAt: '2024-01-01T00:00:00.000Z',
            },
          }),
        ),
      ),
  );

describe('Persona round-trip', () => {
  it('Feature: agent-buttons, Property 7: Persona round-trips through save and load', () => {
    fc.assert(
      fc.property(stackArb, (stack) => {
        const result = loadStack(saveStack(stack));
        expect(result.ok, result.ok ? '' : result.error.message).toBe(true);
        if (!result.ok) return;
        expect(result.value).toEqual(stack);
        // Absent stays absent, empty stays empty.
        result.value.cards.forEach((c, ci) =>
          c.buttons.forEach((b, bi) => {
            const orig = stack.cards[ci].buttons[bi];
            expect('persona' in b).toBe('persona' in orig);
            expect(b.persona).toBe(orig.persona);
          }),
        );
      }),
      { numRuns: 100 },
    );
  });
});
