/**
 * Stateful property test across stack-editing operations.
 *
 * Feature: author-mode, Property 1: Editing operations preserve stack validity
 * Validates: Requirements 5.2, 5.3, 5.4, 5.6, 5.7, 5.10, 6.2, 6.4
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  addButton,
  addField,
  deleteObject,
  addCard,
  deleteCard,
  moveObject,
} from '../stack-editor';
import { validateStack } from '../stack-validate';
import type { Stack, Card } from '../stack-types';

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

const rectArb = fc.record({
  x: fc.integer({ min: 0, max: 400 }),
  y: fc.integer({ min: 0, max: 300 }),
  w: fc.integer({ min: 0, max: 100 }),
  h: fc.integer({ min: 0, max: 40 }),
});

const nameArb = fc.string({ minLength: 1, maxLength: 10 });

/** A valid stack with unique, deterministic ids and at least one card. */
const stackArb: fc.Arbitrary<Stack> = fc
  .record({
    bgCount: fc.integer({ min: 1, max: 2 }),
    cards: fc.array(
      fc.record({
        name: nameArb,
        bgPick: fc.nat(),
        buttons: fc.array(fc.record({ name: nameArb, rect: rectArb }), { maxLength: 3 }),
        fields: fc.array(fc.record({ name: nameArb, rect: rectArb, text: fc.string() }), {
          maxLength: 3,
        }),
      }),
      { minLength: 1, maxLength: 4 },
    ),
    currentPick: fc.nat(),
  })
  .map(({ bgCount, cards, currentPick }) => {
    const backgrounds = Array.from({ length: bgCount }, (_, i) => ({
      id: `bg-${i}`,
      name: `bg ${i}`,
      fields: [],
    }));
    const builtCards: Card[] = cards.map((c, ci) => ({
      id: `card-${ci}`,
      name: c.name,
      backgroundId: backgrounds[c.bgPick % bgCount].id,
      buttons: c.buttons.map((b, bi) => ({
        id: `btn-${ci}-${bi}`,
        name: b.name,
        rect: b.rect,
        style: 'default' as const,
      })),
      fields: c.fields.map((f, fi) => ({
        id: `fld-${ci}-${fi}`,
        name: f.name,
        rect: f.rect,
        text: f.text,
      })),
    }));
    return {
      id: 'stack-1',
      name: 'Generated',
      backgrounds,
      cards: builtCards,
      currentCardIndex: currentPick % builtCards.length,
      metadata: { createdAt: '2024-01-01T00:00:00.000Z', modifiedAt: '2024-01-01T00:00:00.000Z' },
    };
  });

type Op =
  | { kind: 'addButton'; card: number }
  | { kind: 'addField'; card: number }
  | { kind: 'deleteObject'; card: number; obj: number }
  | { kind: 'addCard'; card: number }
  | { kind: 'deleteCard'; card: number }
  | { kind: 'moveObject'; card: number; obj: number; x: number; y: number };

const pick = fc.nat({ max: 1000 });
const coord = fc.integer({ min: -2000, max: 2000 });

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ kind: fc.constant('addButton' as const), card: pick }),
  fc.record({ kind: fc.constant('addField' as const), card: pick }),
  fc.record({ kind: fc.constant('deleteObject' as const), card: pick, obj: pick }),
  fc.record({ kind: fc.constant('addCard' as const), card: pick }),
  fc.record({ kind: fc.constant('deleteCard' as const), card: pick }),
  fc.record({ kind: fc.constant('moveObject' as const), card: pick, obj: pick, x: coord, y: coord }),
);

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

function allIds(stack: Stack): { cards: string[]; objects: Map<string, string[]> } {
  const objects = new Map<string, string[]>();
  for (const c of stack.cards) {
    objects.set(c.id, [...c.buttons.map((b) => b.id), ...c.fields.map((f) => f.id)]);
  }
  return { cards: stack.cards.map((c) => c.id), objects };
}

/**
 * Apply ops in order. Targets are chosen from every id ever seen (including
 * ids since deleted); calls whose target no longer exists are skipped.
 * Returns the number of ok results that were validated.
 */
function runSequence(initial: Stack, ops: Op[]): number {
  let stack = initial;
  const seenCards: string[] = [];
  const seenObjects: { card: string; id: string }[] = [];
  let okCount = 0;

  const refresh = () => {
    const { cards, objects } = allIds(stack);
    for (const c of cards) if (!seenCards.includes(c)) seenCards.push(c);
    for (const [card, ids] of objects) {
      for (const id of ids) {
        if (!seenObjects.some((o) => o.id === id)) seenObjects.push({ card, id });
      }
    }
  };
  refresh();

  for (const op of ops) {
    const cardId = seenCards[op.card % seenCards.length];
    const cardExists = stack.cards.some((c) => c.id === cardId);
    if (!cardExists) continue;

    let result;
    switch (op.kind) {
      case 'addButton':
        result = addButton(stack, cardId);
        break;
      case 'addField':
        result = addField(stack, cardId);
        break;
      case 'addCard':
        result = addCard(stack, cardId);
        break;
      case 'deleteCard':
        result = deleteCard(stack, cardId);
        break;
      case 'deleteObject':
      case 'moveObject': {
        if (seenObjects.length === 0) continue;
        const target = seenObjects[op.obj % seenObjects.length];
        const owner = stack.cards.find((c) => c.id === target.card);
        const exists =
          owner !== undefined &&
          (owner.buttons.some((b) => b.id === target.id) ||
            owner.fields.some((f) => f.id === target.id));
        if (!exists) continue; // target no longer exists: skip
        result =
          op.kind === 'deleteObject'
            ? deleteObject(stack, target.card, target.id)
            : moveObject(stack, target.card, target.id, op.x, op.y);
        break;
      }
    }

    if (result.ok) {
      expect(validateStack(result.value).ok).toBe(true);
      stack = result.value;
      okCount++;
      refresh();
    }
  }
  return okCount;
}

// ---------------------------------------------------------------------------
// Property 1
// ---------------------------------------------------------------------------

describe('Feature: author-mode, Property 1: Editing operations preserve stack validity', () => {
  it('every ok result of a random editing sequence passes validateStack', () => {
    fc.assert(
      fc.property(stackArb, fc.array(opArb, { maxLength: 30 }), (stack, ops) => {
        expect(validateStack(stack).ok).toBe(true);
        runSequence(stack, ops);
      }),
      { numRuns: 200 },
    );
  });
});
