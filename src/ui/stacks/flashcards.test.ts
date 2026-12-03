/**
 * Example tests for the Flashcards demo stack.
 * Requirements: 2.1, 2.2, 3.7-3.13, 3.15, 3.16, 7.1, 7.2, 7.7, 7.12
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import type { FunctionComponent } from 'react';
import type { BrowseModeAppProps } from '../BrowseModeApp';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { validateStack, tokenize, parse } from '../../engine/index';
import type { Stack, AgentHook } from '../../engine/index';
import type { Mock } from 'vitest';
import { flashcardsStack } from './flashcards';
import { failingDemoHook } from './demo-hook';

// The registry is not wired yet, so make the Library_App start on the Flashcards stack.
vi.mock('../sample-stack', async () => ({
  sampleStack: (await import('./flashcards')).flashcardsStack,
}));
const { default: BrowseModeApp } = await import('../BrowseModeApp');

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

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

const fieldText = (stack: Stack, cardIdx: number, name: string): string | undefined =>
  stack.cards[cardIdx].fields.find((f) => f.name === name)?.text;

describe('Flashcards stack data', () => {
  it('is accepted by validateStack (2.1, 7.1)', () => {
    expect(validateStack(flashcardsStack).ok).toBe(true);
  });

  it('every script tokenizes and parses (2.2, 7.2)', () => {
    const scripts: string[] = [];
    collectScripts(flashcardsStack, scripts);
    expect(scripts.length).toBeGreaterThan(0);
    for (const src of scripts) {
      const toks = tokenize(src);
      expect(toks.ok).toBe(true);
      if (toks.ok) expect(parse(toks.value).ok).toBe(true);
    }
  });

  it('has no duplicate or empty Word or Answer text (3.15)', () => {
    const words = flashcardsStack.cards.map((_, i) => fieldText(flashcardsStack, i, 'Word'));
    const answers = flashcardsStack.cards.map((_, i) => fieldText(flashcardsStack, i, 'Answer'));
    for (const t of [...words, ...answers]) expect((t ?? '').trim()).not.toBe('');
    expect(new Set(words).size).toBe(words.length);
    expect(new Set(answers).size).toBe(answers.length);
  });

  it('card 6 has "Start over" instead of "Next"; cards 1-5 have "Next" (3.6)', () => {
    const names = (i: number) => flashcardsStack.cards[i].buttons.map((b) => b.name);
    expect(flashcardsStack.cards).toHaveLength(6);
    expect(names(5)).toContain('Start over');
    expect(names(5)).not.toContain('Next');
    for (let i = 0; i < 5; i++) {
      expect(names(i)).toContain('Next');
      expect(names(i)).not.toContain('Start over');
    }
  });

  it('has Instructions only on card 1 (3.4)', () => {
    flashcardsStack.cards.forEach((card, i) => {
      const has = card.fields.some((f) => f.name === 'Instructions');
      expect(has).toBe(i === 0);
    });
  });

  it('has no ask agent statement and no persona (3.13)', () => {
    const scripts: string[] = [];
    collectScripts(flashcardsStack, scripts);
    for (const s of scripts) expect(s).not.toMatch(/ask\s+agent/i);
    for (const card of flashcardsStack.cards) {
      for (const b of card.buttons) expect(b.persona).toBeUndefined();
    }
  });
});

describe('Flashcards stack in the Library_App (failing agent hook must never be called)', () => {
  const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
  const answer = () => screen.queryByRole('textbox', { name: 'Answer' });
  const word = () => (screen.getByRole('textbox', { name: 'Word' }) as HTMLTextAreaElement).value;
  const position = (n: number) => expect(screen.getByText(`Card ${n} of 6`)).toBeTruthy();

  let hook: Mock<AgentHook>;
  beforeEach(() => {
    hook = vi.fn(failingDemoHook);
    render(createElement(BrowseModeApp as FunctionComponent<BrowseModeAppProps>, { agentHook: hook }));
  });
  afterEach(() => {
    expect(hook).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Script Error' })).toBeNull();
  });

  it('starts on card 1 with the Answer hidden', () => {
    position(1);
    expect(word()).toBe('hola');
    expect(answer()).toBeNull();
  });

  it('Reveal shows the Answer (3.7)', async () => {
    await click('Reveal');
    const el = answer() as HTMLTextAreaElement | null;
    expect(el).not.toBeNull();
    expect(el?.value).toBe('hello');
  });

  it('Reveal a second time keeps the Answer shown with no error (3.8)', async () => {
    await click('Reveal');
    await click('Reveal');
    expect(answer()).not.toBeNull();
  });

  it('Next hides the Answer and goes to the next card (3.9, 3.12)', async () => {
    await click('Reveal');
    await click('Next');
    position(2);
    expect(word()).toBe('gracias');
    expect(answer()).toBeNull();
    await click('Previous');
    position(1);
    expect(word()).toBe('hola');
    expect(answer()).toBeNull();
  });

  it('Previous on card 1 wraps to card 6 and hides the Answer (3.10)', async () => {
    await click('Reveal');
    await click('Previous');
    position(6);
    expect(word()).toBe('hasta luego');
    expect(answer()).toBeNull();
    // Back to card 1 with the menu bar; card 1's Answer was hidden by Previous.
    await userEvent.click(screen.getByRole('button', { name: 'Next card' }));
    position(1);
    expect(answer()).toBeNull();
  });

  it('Start over on card 6 hides the Answer and goes to card 1 (3.11, 3.12)', async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Previous card' }));
    position(6);
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    await click('Reveal');
    expect(answer()).not.toBeNull();
    await click('Start over');
    position(1);
    expect(word()).toBe('hola');
    // Return to card 6 via the menu bar (which does not hide): Answer is still hidden.
    await userEvent.click(screen.getByRole('button', { name: 'Previous card' }));
    position(6);
    expect(answer()).toBeNull();
  });

  it('Word and Answer text never change across Reveal and navigation (3.16)', async () => {
    const expectedWords = flashcardsStack.cards.map((_, i) => fieldText(flashcardsStack, i, 'Word'));
    const expectedAnswers = flashcardsStack.cards.map((_, i) => fieldText(flashcardsStack, i, 'Answer'));
    for (let i = 0; i < 6; i++) {
      expect(word()).toBe(expectedWords[i]);
      await click('Reveal');
      expect((answer() as HTMLTextAreaElement).value).toBe(expectedAnswers[i]);
      await click(i === 5 ? 'Start over' : 'Next');
    }
    position(1);
    expect(word()).toBe(expectedWords[0]);
    await click('Reveal');
    expect((answer() as HTMLTextAreaElement).value).toBe(expectedAnswers[0]);
  });

  it('Reveal changes only that card\'s Answer hidden flag (7.12)', async () => {
    const menuNext = () => userEvent.click(screen.getByRole('button', { name: 'Next card' }));
    const menuPrev = () => userEvent.click(screen.getByRole('button', { name: 'Previous card' }));
    // Reveal on card 3 only; the menu bar navigation does not touch hidden flags.
    await menuNext();
    await menuNext();
    position(3);
    await click('Reveal');
    expect(answer()).not.toBeNull();
    expect(word()).toBe('por favor');

    // Every other card still has its Answer hidden.
    await menuNext();
    for (let n = 4; n <= 6; n++) {
      position(n);
      expect(answer()).toBeNull();
      await menuNext();
    }
    position(1);
    expect(answer()).toBeNull();
    await menuNext();
    position(2);
    expect(answer()).toBeNull();

    // Card 3 keeps its Answer shown.
    await menuNext();
    position(3);
    expect(answer()).not.toBeNull();
    await menuPrev();
    position(2);
  });
});
