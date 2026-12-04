import type { Stack, Card } from '../../engine/index';

/**
 * Learn HyperTalk: four cards, one idea each. Every card shows its example
 * script in the "Script" field, and the example button runs exactly that
 * script (a test checks they match). Script text is ASCII only.
 */

const LAYOUT = {
  title: { x: 10, y: 8, w: 490, h: 28 },
  lesson: { x: 10, y: 42, w: 490, h: 96 },
  script: { x: 10, y: 146, w: 490, h: 72 },
  output: { x: 10, y: 226, w: 490, h: 64 },
  example: { x: 10, y: 300, w: 120, h: 28 },
  nav: { x: 390, y: 300, w: 110, h: 28 },
} as const;

export const LEARN_SCRIPTS = {
  whatIsAScript: 'on mouseUp\n  put "You ran a script!" into field "Output"\nend mouseUp',
  putAndFields:
    'on mouseUp\n' +
    '  put field "Your name" into who\n' +
    '  put "Hello, " & who & "!" into field "Output"\n' +
    'end mouseUp',
  goAndNavigation: 'on mouseUp\n  go to card 1\nend mouseUp',
  askAgent:
    'on mouseUp\n' +
    '  put "Give one fun fact about HyperCard." into question\n' +
    '  ask agent question into field "Output"\n' +
    'end mouseUp',
  nextLesson: 'on mouseUp\n  go next card\nend mouseUp',
} as const;

function lessonCard(
  n: number,
  name: string,
  lesson: string,
  example: { name: string; script: string; persona?: string },
  nav: { name: string; script: string },
  extraFields: Card['fields'] = [],
  output = true,
): Card {
  return {
    id: `learn-card-${n}`,
    name,
    backgroundId: 'learn-bg-1',
    buttons: [
      {
        id: `learn-btn-${n}-example`,
        name: example.name,
        style: 'default',
        rect: { ...LAYOUT.example },
        script: example.script,
        ...(example.persona ? { persona: example.persona } : {}),
      },
      {
        id: `learn-btn-${n}-nav`,
        name: nav.name,
        style: 'default',
        rect: { ...LAYOUT.nav },
        script: nav.script,
      },
    ],
    fields: [
      { id: `learn-fld-${n}-title`, name: 'Title', rect: { ...LAYOUT.title }, text: `Lesson ${n} of 4: ${name}` },
      { id: `learn-fld-${n}-lesson`, name: 'Lesson', rect: { ...LAYOUT.lesson }, text: lesson },
      { id: `learn-fld-${n}-script`, name: 'Script', rect: { ...LAYOUT.script }, text: example.script },
      ...(output ? [{ id: `learn-fld-${n}-output`, name: 'Output', rect: { ...LAYOUT.output }, text: '' }] : []),
      ...extraFields,
    ],
  };
}

export const learnHyperTalkStack: Stack = {
  id: 'learn-stack',
  name: 'Learn HyperTalk',
  backgrounds: [{ id: 'learn-bg-1', name: 'Main Background', fields: [] }],
  cards: [
    lessonCard(
      1,
      'What a script is',
      'A script is a list of commands that a button runs. "on mouseUp" means: ' +
        'when the mouse is released over this button, run the lines down to ' +
        '"end mouseUp". Click "Click me" to run the script below, then click ' +
        '"Next lesson".',
      { name: 'Click me', script: LEARN_SCRIPTS.whatIsAScript },
      { name: 'Next lesson', script: LEARN_SCRIPTS.nextLesson },
    ),
    lessonCard(
      2,
      'put and fields',
      '"put" copies a value into a field or a variable. Type your name in the ' +
        '"Your name" box, then click "Say hello". "who" is a variable: a named ' +
        'box that lasts while the script runs. "&" joins two pieces of text.',
      { name: 'Say hello', script: LEARN_SCRIPTS.putAndFields },
      { name: 'Next lesson', script: LEARN_SCRIPTS.nextLesson },
      [],
      false,
    ),
    lessonCard(
      3,
      'go and navigation',
      '"go" moves to another card. You can write go next card, go previous ' +
        'card, go to card 2 or go to card "What a script is". Click "Go to card 1" ' +
        'to jump to the first lesson, or "Next lesson" to continue.',
      { name: 'Go to card 1', script: LEARN_SCRIPTS.goAndNavigation },
      { name: 'Next lesson', script: LEARN_SCRIPTS.nextLesson },
      [],
      false,
    ),
    lessonCard(
      4,
      'ask agent',
      '"ask agent" sends a prompt to an AI model and puts its reply into a field. ' +
        'Click "Ask agent"; the button shows thinking... until the reply arrives. ' +
        'With no API key on the server, the reply starts with [demo]. ' +
        'Click "Start over" to go back to lesson 1.',
      {
        name: 'Ask agent',
        script: LEARN_SCRIPTS.askAgent,
        persona: 'You are a friendly teacher. Answer in one short sentence.',
      },
      { name: 'Start over', script: LEARN_SCRIPTS.goAndNavigation },
    ),
  ],
  currentCardIndex: 0,
  metadata: {
    createdAt: '2025-01-01T00:00:00.000Z',
    modifiedAt: '2025-01-01T00:00:00.000Z',
  },
};

// Lesson 2 needs an input box next to the output; insert it after the helper builds the card.
learnHyperTalkStack.cards[1].fields.push(
  { id: 'learn-fld-2-name', name: 'Your name', rect: { x: 10, y: 226, w: 200, h: 28 }, text: 'Ada' },
  { id: 'learn-fld-2-output', name: 'Output', rect: { x: 220, y: 226, w: 280, h: 64 }, text: '' },
);
