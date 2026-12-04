/**
 * Shared structure checks for every Demo_Stack.
 * Requirements: 2.1-2.14, 7.1, 7.2, 7.5, 7.6
 */
import { describe, it, expect } from 'vitest';
import { validateStack, tokenize, parse } from '../../engine/index';
import type { Stack, Rect } from '../../engine/index';
import { sampleStack } from '../sample-stack';
import { flashcardsStack } from './flashcards';
import { storyAdventureStack } from './story-adventure';
import { notesSummarizerStack } from './notes-summarizer';
import { learnHyperTalkStack } from './learn-hypertalk';

const CANVAS_W = 512;
const CANVAS_H = 342;
const CHAR_W = 8;
const PADDING = 16;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

interface Demo {
  label: string;
  stack: Stack;
  welcomeField: string;
  welcomeMentions: string[];
}

const demos: Demo[] = [
  {
    label: 'Flashcards',
    stack: flashcardsStack,
    welcomeField: 'Instructions',
    welcomeMentions: ['Reveal', 'Next', 'Previous'],
  },
  {
    label: 'Story Adventure',
    stack: storyAdventureStack,
    welcomeField: 'Welcome',
    welcomeMentions: ['Continue story', 'Roll the dice'],
  },
  {
    label: 'Notes Summarizer',
    stack: notesSummarizerStack,
    welcomeField: 'Welcome',
    welcomeMentions: ['Summarize'],
  },
  {
    label: 'Learn HyperTalk',
    stack: learnHyperTalkStack,
    welcomeField: 'Lesson',
    welcomeMentions: ['Click me', 'Next lesson'],
  },
];

function collectScripts(value: unknown, out: string[]): void {
  if (Array.isArray(value)) {
    value.forEach((v) => collectScripts(v, out));
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'script' && typeof v === 'string') out.push(v);
      else collectScripts(v, out);
    }
  }
}

function collectIds(stack: Stack): string[] {
  const ids: string[] = [stack.id];
  for (const bg of stack.backgrounds) {
    ids.push(bg.id);
    bg.fields.forEach((f) => ids.push(f.id));
  }
  for (const card of stack.cards) {
    ids.push(card.id);
    card.buttons.forEach((b) => ids.push(b.id));
    card.fields.forEach((f) => ids.push(f.id));
  }
  return ids;
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const BUTTON_KEYS = new Set(['id', 'name', 'rect', 'script', 'style', 'persona', 'hidden']);
const FIELD_KEYS = new Set(['id', 'name', 'rect', 'text', 'script', 'hidden']);
const CARD_KEYS = new Set(['id', 'name', 'backgroundId', 'script', 'buttons', 'fields']);

describe('overlap helper', () => {
  it('detects intersection and treats touching edges as non-overlapping', () => {
    expect(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(true);
    expect(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(false);
  });
});

describe.each(demos)('$label structure', ({ stack, welcomeField, welcomeMentions }) => {
  it('is accepted by validateStack (2.1, 7.1)', () => {
    expect(validateStack(stack).ok).toBe(true);
  });

  it('every script tokenizes and parses (2.2, 7.2)', () => {
    const scripts: string[] = [];
    collectScripts(stack, scripts);
    expect(scripts.length).toBeGreaterThan(0);
    for (const src of scripts) {
      const toks = tokenize(src);
      expect(toks.ok).toBe(true);
      if (toks.ok) expect(parse(toks.value).ok).toBe(true);
    }
  });

  it('starts on card 0 with ISO timestamps (2.3)', () => {
    expect(stack.currentCardIndex).toBe(0);
    for (const ts of [stack.metadata.createdAt, stack.metadata.modifiedAt]) {
      expect(ts).not.toBe('');
      expect(ts).toMatch(ISO);
      expect(Number.isNaN(Date.parse(ts))).toBe(false);
    }
  });

  it('ids are unique in the stack and differ from sampleStack (2.4)', () => {
    const ids = collectIds(stack);
    expect(new Set(ids).size).toBe(ids.length);
    const other = new Set(collectIds(sampleStack));
    expect(ids.filter((id) => other.has(id))).toEqual([]);
  });

  it('first card has a visible Welcome_Text of at most 300 chars naming the buttons (2.5, 2.6)', () => {
    const card = stack.cards[0];
    const field = card.fields.find((f) => f.name === welcomeField);
    expect(field).toBeDefined();
    expect(field?.hidden).toBeUndefined();
    expect(field!.text.length).toBeGreaterThan(0);
    expect(field!.text.length).toBeLessThanOrEqual(300);
    for (const name of welcomeMentions) {
      expect(field!.text).toContain(name);
      expect(card.buttons.some((b) => b.name === name)).toBe(true);
    }
  });

  it('every rect lies inside the 512x342 canvas (2.7)', () => {
    for (const card of stack.cards) {
      for (const o of [...card.buttons, ...card.fields]) {
        const { x, y, w, h } = o.rect;
        expect(x, `${card.id}/${o.id}`).toBeGreaterThanOrEqual(0);
        expect(y, `${card.id}/${o.id}`).toBeGreaterThanOrEqual(0);
        expect(w, `${card.id}/${o.id}`).toBeGreaterThan(0);
        expect(h, `${card.id}/${o.id}`).toBeGreaterThan(0);
        expect(x + w, `${card.id}/${o.id}`).toBeLessThanOrEqual(CANVAS_W);
        expect(y + h, `${card.id}/${o.id}`).toBeLessThanOrEqual(CANVAS_H);
      }
    }
  });

  it('no two rects on a card overlap (2.8)', () => {
    for (const card of stack.cards) {
      const objs = [...card.buttons, ...card.fields];
      for (let i = 0; i < objs.length; i++) {
        for (let j = i + 1; j < objs.length; j++) {
          expect(
            overlaps(objs[i].rect, objs[j].rect),
            `${card.id}: ${objs[i].name} overlaps ${objs[j].name}`,
          ).toBe(false);
        }
      }
    }
  });

  it('button names fit their rect at 8px/char + 16px padding (2.9)', () => {
    for (const card of stack.cards) {
      for (const b of card.buttons) {
        expect(b.name.length * CHAR_W + PADDING, `${card.id}/${b.name}`).toBeLessThanOrEqual(b.rect.w);
      }
    }
  });

  it('uses no images, inline colour or other element kinds (2.10, 2.11)', () => {
    for (const card of stack.cards) {
      expect(Object.keys(card).filter((k) => !CARD_KEYS.has(k))).toEqual([]);
      for (const b of card.buttons) {
        expect(Object.keys(b).filter((k) => !BUTTON_KEYS.has(k))).toEqual([]);
      }
      for (const f of card.fields) {
        expect(Object.keys(f).filter((k) => !FIELD_KEYS.has(k))).toEqual([]);
      }
    }
    const json = JSON.stringify(stack);
    expect(json).not.toMatch(/"(image|img|src|color|colour|background-?color|fill)"/i);
    expect(json).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  it('names are unique per card across buttons and fields (2.12)', () => {
    for (const card of stack.cards) {
      const names = [...card.buttons, ...card.fields].map((o) => o.name);
      expect(new Set(names).size, card.id).toBe(names.length);
    }
  });

  it('script text is ASCII only (2.13)', () => {
    const scripts: string[] = [];
    collectScripts(stack, scripts);
    for (const src of scripts) {
      // eslint-disable-next-line no-control-regex
      expect(src).toMatch(/^[\x00-\x7F]*$/);
    }
  });
});

describe('Flashcards navigation forms (2.14)', () => {
  const scripts: string[] = [];
  collectScripts(flashcardsStack, scripts);
  const all = scripts.join('\n');

  it('uses go next card / go to previous card form', () => {
    expect(all).toMatch(/\bgo\s+(next|previous)\s+card\b/i);
  });

  it('uses go to card N form', () => {
    expect(all).toMatch(/\bgo\s+to\s+card\s+\d+/i);
  });
});
