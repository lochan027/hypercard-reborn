/**
 * Property: hide then show restores the original stack.
 *
 * **Validates: Requirements 9.3, 5.3, 4.3**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { setObjectHidden } from '../stack-runtime';
import { validateStack } from '../stack-validate';
import { interpret } from '../interpreter';
import type { Environment } from '../interpreter';
import type { HandlerDecl } from '../ast';
import type { Stack, Card, Button, Field, Rect } from '../stack-types';

// ── Arbitraries (same style as stack-editor.delete-object.property.test.ts) ──

const nameArb = fc.string({ minLength: 1, maxLength: 20 });

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: 0, max: 400 }),
  y: fc.integer({ min: 0, max: 300 }),
  w: fc.integer({ min: 1, max: 100 }),
  h: fc.integer({ min: 1, max: 40 }),
});

const buttonArb = (id: string): fc.Arbitrary<Button> =>
  fc.record({
    id: fc.constant(id),
    name: nameArb,
    rect: rectArb,
    style: fc.constantFrom('default', 'transparent', 'checkbox', 'radio') as fc.Arbitrary<Button['style']>,
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  });

const fieldArb = (id: string): fc.Arbitrary<Field> =>
  fc.record({
    id: fc.constant(id),
    name: nameArb,
    rect: rectArb,
    text: fc.string({ maxLength: 100 }),
    script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
  });

function cardArb(index: number, minObjects: number): fc.Arbitrary<Card> {
  return fc
    .tuple(fc.integer({ min: 0, max: 4 }), fc.integer({ min: 0, max: 4 }))
    .filter(([b, f]) => b + f >= minObjects)
    .chain(([b, f]) =>
      fc.record({
        id: fc.constant(`card-${index}`),
        name: nameArb,
        backgroundId: fc.constant('bg-0'),
        script: fc.option(fc.string({ maxLength: 50 }), { nil: undefined }),
        buttons: fc.tuple(...Array.from({ length: b }, (_, i) => buttonArb(`c${index}-b${i}`))) as fc.Arbitrary<Button[]>,
        fields: fc.tuple(...Array.from({ length: f }, (_, i) => fieldArb(`c${index}-f${i}`))) as fc.Arbitrary<Field[]>,
      }),
    );
}

/** Valid Stack whose current card has at least one object. */
const stackArb: fc.Arbitrary<Stack> = fc
  .integer({ min: 1, max: 4 })
  .chain((n) =>
    fc.integer({ min: 0, max: n - 1 }).chain((cur) =>
      fc
        .tuple(...Array.from({ length: n }, (_, i) => cardArb(i, i === cur ? 1 : 0)))
        .map(
          (cards): Stack => ({
            id: 'stack',
            name: 'Test',
            backgrounds: [{ id: 'bg-0', name: 'Background', fields: [] }],
            cards,
            currentCardIndex: cur,
            metadata: {
              createdAt: '2024-01-01T00:00:00.000Z',
              modifiedAt: '2024-01-01T00:00:00.000Z',
            },
          }),
        ),
    ),
  );

type Target = { stack: Stack; kind: 'button' | 'field'; objectId: string; name: string };

/** Stack plus one visible object on its current card. */
const stackAndTargetArb: fc.Arbitrary<Target> = stackArb.chain((stack) => {
  const card = stack.cards[stack.currentCardIndex];
  const targets: Array<{ kind: 'button' | 'field'; objectId: string; name: string }> = [
    ...card.buttons.map((b) => ({ kind: 'button' as const, objectId: b.id, name: b.name })),
    ...card.fields.map((f) => ({ kind: 'field' as const, objectId: f.id, name: f.name })),
  ];
  return fc.constantFrom(...targets).map((t) => ({ stack, ...t }));
});

describe('hide then show restores the stack', () => {
  it('stack level: setObjectHidden(true) then (false) deep-equals the original', () => {
    fc.assert(
      fc.property(stackAndTargetArb, ({ stack, kind, objectId }) => {
        expect(validateStack(stack).ok).toBe(true);
        const before = structuredClone(stack);
        const cardId = stack.cards[stack.currentCardIndex].id;

        const hidden = setObjectHidden(stack, cardId, kind, objectId, true);
        expect(hidden.ok).toBe(true);
        if (!hidden.ok) return;
        const card = hidden.value.cards[stack.currentCardIndex];
        const obj = [...card.buttons, ...card.fields].find((o) => o.id === objectId);
        expect(obj?.hidden).toBe(true);

        const shown = setObjectHidden(hidden.value, cardId, kind, objectId, false);
        expect(shown.ok).toBe(true);
        if (!shown.ok) return;
        expect(shown.value).toEqual(before);
        // The key is removed, not set to false.
        const card2 = shown.value.cards[stack.currentCardIndex];
        const obj2 = [...card2.buttons, ...card2.fields].find((o) => o.id === objectId);
        expect(obj2 !== undefined && 'hidden' in obj2).toBe(false);
        // Input never mutated.
        expect(stack).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });

  it('interpreter level: `hide X` then `show X` ends visible and the stack equals the original', () => {
    fc.assert(
      fc.property(stackAndTargetArb, ({ stack, kind, objectId, name }) => {
        const before = structuredClone(stack);
        let working: Stack = stack;
        const calls: Array<[string, string, boolean]> = [];

        const env: Environment = {
          getField: () => '',
          getButton: () => '',
          setField: () => {},
          setButton: () => {},
          goToCard: () => {},
          goToNext: () => {},
          goToPrev: () => {},
          showDialog: () => {},
          setVisible: (k, n, visible) => {
            calls.push([k, n, visible]);
            const card = working.cards[working.currentCardIndex];
            const list: Array<{ id: string; name: string }> = k === 'button' ? card.buttons : card.fields;
            // Same lookup rule as the app: first object of that kind with that name.
            const target = list.find((o) => o.name === n);
            if (!target) return;
            const res = setObjectHidden(working, card.id, k, target.id, !visible);
            if (res.ok) working = res.value;
          },
        };

        const ref = kind === 'button'
          ? ({ kind: 'ButtonRef', name } as const)
          : ({ kind: 'FieldRef', name } as const);
        const handlers: HandlerDecl[] = [
          {
            kind: 'HandlerDecl',
            name: 'h',
            line: 1,
            body: [
              { kind: 'VisibilityStmt', visible: false, target: ref, line: 2 },
              { kind: 'VisibilityStmt', visible: true, target: ref, line: 3 },
            ],
          },
        ];

        const result = interpret(handlers, 'h', env);
        expect(result.kind).toBe('ok');
        expect(calls).toEqual([
          [kind, name, false],
          [kind, name, true],
        ]);
        expect(working).toEqual(before);
        const card = working.cards[working.currentCardIndex];
        expect([...card.buttons, ...card.fields].some((o) => 'hidden' in o)).toBe(false);
        // The original target is still present and visible.
        expect([...card.buttons, ...card.fields].some((o) => o.id === objectId)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
