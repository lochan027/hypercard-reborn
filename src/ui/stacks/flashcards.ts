import type { Button, Card, Stack } from '../../engine/index';

/**
 * Flashcards: six Spanish vocabulary cards, pure HyperTalk (no agent calls).
 * Answers start hidden; "Reveal" shows them, navigation buttons hide them again.
 */

const WORDS: ReadonlyArray<readonly [string, string]> = [
  ['hola', 'hello'],
  ['gracias', 'thank you'],
  ['por favor', 'please'],
  ['buenos días', 'good morning'],
  ['la biblioteca', 'the library'],
  ['hasta luego', 'see you later'],
];

const REVEAL_SCRIPT = 'on mouseUp\n  show field "Answer"\nend mouseUp';
const NEXT_SCRIPT = 'on mouseUp\n  hide field "Answer"\n  go next card\nend mouseUp';
const PREVIOUS_SCRIPT = 'on mouseUp\n  hide field "Answer"\n  go to previous card\nend mouseUp';
const START_OVER_SCRIPT = 'on mouseUp\n  hide field "Answer"\n  go to card 1\nend mouseUp';

function makeCard(index: number): Card {
  const n = index + 1;
  const [word, answer] = WORDS[index];
  const isLast = n === WORDS.length;

  const buttons: Button[] = [
    {
      id: `fc-btn-${n}-reveal`,
      name: 'Reveal',
      style: 'default',
      rect: { x: 10, y: 300, w: 110, h: 28 },
      script: REVEAL_SCRIPT,
    },
    {
      id: `fc-btn-${n}-previous`,
      name: 'Previous',
      style: 'default',
      rect: { x: 140, y: 300, w: 110, h: 28 },
      script: PREVIOUS_SCRIPT,
    },
    isLast
      ? {
          id: `fc-btn-${n}-start-over`,
          name: 'Start over',
          style: 'default',
          rect: { x: 270, y: 300, w: 110, h: 28 },
          script: START_OVER_SCRIPT,
        }
      : {
          id: `fc-btn-${n}-next`,
          name: 'Next',
          style: 'default',
          rect: { x: 270, y: 300, w: 110, h: 28 },
          script: NEXT_SCRIPT,
        },
  ];

  const fields: Card['fields'] = [];
  if (n === 1) {
    fields.push({
      id: 'fc-fld-1-instructions',
      name: 'Instructions',
      rect: { x: 10, y: 10, w: 490, h: 60 },
      text: 'Read the Spanish word. Click Reveal to see the English meaning. Click Next or Previous to change cards.',
    });
  }
  fields.push(
    {
      id: `fc-fld-${n}-word`,
      name: 'Word',
      rect: { x: 10, y: 90, w: 490, h: 60 },
      text: word,
    },
    {
      id: `fc-fld-${n}-answer`,
      name: 'Answer',
      rect: { x: 10, y: 170, w: 490, h: 60 },
      text: answer,
      hidden: true,
    },
  );

  return {
    id: `fc-card-${n}`,
    name: `Card ${n}`,
    backgroundId: 'fc-bg-1',
    buttons,
    fields,
  };
}

export const flashcardsStack: Stack = {
  id: 'fc-stack',
  name: 'Flashcards',
  backgrounds: [{ id: 'fc-bg-1', name: 'Main Background', fields: [] }],
  cards: WORDS.map((_, i) => makeCard(i)),
  currentCardIndex: 0,
  metadata: {
    createdAt: '2025-01-01T00:00:00.000Z',
    modifiedAt: '2025-01-01T00:00:00.000Z',
  },
};
