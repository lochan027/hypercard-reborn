/**
 * Learn HyperTalk stack: every example parses, validates and actually runs
 * in the real interpreter with the effect its lesson describes.
 */
import { describe, it, expect } from 'vitest';
import { validateStack, tokenize, parse, interpretAsync } from '../../engine/index';
import type { AsyncEnvironment, Card, Stack } from '../../engine/index';
import { stackRegistry } from './registry';
import { learnHyperTalkStack, LEARN_SCRIPTS } from './learn-hypertalk';

/** Conservative text metrics for the 12px card font: 8px per character, 15px per line. */
const CHAR_W = 8;
const LINE_H = 15;
/** 2px padding + 2px border on each side. */
const INSET = 8;

/** Greedy word wrap; returns the number of visual lines `text` needs at `maxChars` per line. */
function wrappedLines(text: string, maxChars: number): number {
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    let current = 0;
    lines += 1;
    for (const word of paragraph.split(' ')) {
      const len = word.length;
      if (current === 0) current = len;
      else if (current + 1 + len <= maxChars) current += 1 + len;
      else {
        lines += 1;
        current = len;
      }
      while (current > maxChars) {
        lines += 1;
        current -= maxChars;
      }
    }
  }
  return lines;
}

function handlersOf(script: string) {
  const toks = tokenize(script);
  if (!toks.ok) throw new Error(toks.error.message);
  const parsed = parse(toks.value);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

interface RunLog {
  fields: Record<string, string>;
  goTo: (number | string)[];
  next: number;
  asked: { prompt: string; persona: string }[];
}

/** Runs a button's mouseUp the way BrowseModeApp does: fields are looked up by name on the card. */
async function runButton(card: Card, buttonName: string, fieldValues: Record<string, string> = {}): Promise<RunLog> {
  const button = card.buttons.find((b) => b.name === buttonName)!;
  const fields: Record<string, string> = Object.fromEntries(card.fields.map((f) => [f.name, f.text]));
  Object.assign(fields, fieldValues);
  const log: RunLog = { fields, goTo: [], next: 0, asked: [] };
  const env: AsyncEnvironment = {
    persona: button.persona ?? '',
    getField: (n) => fields[n] ?? '',
    setField: (n, v) => {
      if (n in fields) fields[n] = v;
    },
    getButton: (n) => card.buttons.find((b) => b.name === n)?.name ?? '',
    setButton: () => {},
    goToCard: (t) => log.goTo.push(t),
    goToNext: () => {
      log.next += 1;
    },
    goToPrev: () => {},
    showDialog: () => {},
    setVisible: () => {},
    getCardCount: () => learnHyperTalkStack.cards.length,
    askAgent: async (prompt, persona) => {
      log.asked.push({ prompt, persona });
      return { ok: true, text: 'A reply.' };
    },
  };
  const result = await interpretAsync(handlersOf(button.script!), 'mouseUp', env);
  expect(result).toEqual({ kind: 'ok' });
  return log;
}

const stack: Stack = learnHyperTalkStack;
const [card1, card2, card3, card4] = stack.cards;

describe('Learn HyperTalk stack', () => {
  it('is listed in the registry under its name', () => {
    const entry = stackRegistry.find((e) => e.id === 'learn-hypertalk');
    expect(entry?.stack).toBe(learnHyperTalkStack);
    expect(entry?.name).toBe('Learn HyperTalk');
  });

  it('passes validateStack', () => {
    expect(validateStack(stack).ok).toBe(true);
  });

  it('has 4 cards, each with a title, a lesson, a script and an example button', () => {
    expect(stack.cards).toHaveLength(4);
    for (const card of stack.cards) {
      for (const name of ['Title', 'Lesson', 'Script']) {
        expect(card.fields.some((f) => f.name === name), `${card.name}: ${name}`).toBe(true);
      }
      expect(card.buttons.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('every button script parses and defines mouseUp', () => {
    for (const card of stack.cards) {
      for (const b of card.buttons) {
        expect(handlersOf(b.script ?? '').map((h) => h.name), `${card.name}/${b.name}`).toContain('mouseUp');
      }
    }
  });

  it('the Script field on each card shows exactly the example button script', () => {
    for (const card of stack.cards) {
      const shown = card.fields.find((f) => f.name === 'Script')!.text;
      expect(card.buttons.map((b) => b.script)).toContain(shown);
      expect(handlersOf(shown).length).toBe(1);
    }
  });

  it('all static text fits inside its field', () => {
    for (const card of stack.cards) {
      for (const f of card.fields) {
        const maxChars = Math.floor((f.rect.w - INSET) / CHAR_W);
        const maxLines = Math.floor((f.rect.h - INSET) / LINE_H);
        expect(wrappedLines(f.text, maxChars), `${card.name}/${f.name}`).toBeLessThanOrEqual(maxLines);
      }
    }
  });

  it('lesson 1: "Click me" puts text into the Output field', async () => {
    const log = await runButton(card1, 'Click me');
    expect(log.fields.Output).toBe('You ran a script!');
  });

  it('lesson 2: "Say hello" reads "Your name" and greets into Output', async () => {
    const log = await runButton(card2, 'Say hello', { 'Your name': 'Grace' });
    expect(log.fields.Output).toBe('Hello, Grace!');
  });

  it('lesson 3: "Go to card 1" goes to card 1', async () => {
    const log = await runButton(card3, 'Go to card 1');
    expect(log.goTo).toEqual([1]);
  });

  it('lesson 4: "Ask agent" sends the prompt with the button persona and fills Output', async () => {
    const log = await runButton(card4, 'Ask agent');
    expect(log.asked).toEqual([
      { prompt: 'Give one fun fact about HyperCard.', persona: card4.buttons[0].persona },
    ]);
    expect(log.fields.Output).toBe('A reply.');
  });

  it('"Next lesson" goes to the next card and "Start over" to card 1', async () => {
    for (const card of [card1, card2, card3]) expect((await runButton(card, 'Next lesson')).next).toBe(1);
    expect((await runButton(card4, 'Start over')).goTo).toEqual([1]);
    expect(LEARN_SCRIPTS.nextLesson).toContain('go next card');
  });
});
