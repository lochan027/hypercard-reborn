// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import * as fc from 'fast-check';
import { createElement } from 'react';
import type { FunctionComponent } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import BrowseModeApp from '../BrowseModeApp';
import type { BrowseModeAppProps } from '../BrowseModeApp';
import { STORAGE_KEY } from '../stack-storage';
import { validateStack, tokenize, parse } from '../../engine/index';
import { demoHook } from './demo-hook';
import { saveStack, loadStack } from '../../engine/stack-serialise';
import type { Stack } from '../../engine/index';
import { stackRegistry } from './registry';

const NUM_RUNS = 100;

describe('demo-stacks properties', () => {
  // Feature: demo-stacks, Property 1: Save/load round trip for every registered stack
  // **Validates: Requirements 8.1, 8.2, 8.8, 8.9**
  it('Property 1: Save/load round trip for every registered stack', () => {
    const arbInput = fc
      .constantFrom(...stackRegistry)
      .chain((entry) =>
        fc
          .integer({ min: 0, max: entry.stack.cards.length - 1 })
          .map((currentCardIndex) => ({ entry, currentCardIndex })),
      );

    fc.assert(
      fc.property(arbInput, ({ entry, currentCardIndex }) => {
        const modified: Stack = { ...entry.stack, currentCardIndex };
        const text = saveStack(modified);
        const loaded = loadStack(text);
        expect(loaded.ok).toBe(true);
        if (!loaded.ok) return;
        expect(loaded.value).toEqual(modified);
        // The validator may normalise key order, so the text of the loaded stack
        // is compared with the text of a second round trip (a fixed point).
        const text2 = saveStack(loaded.value);
        const reloaded = loadStack(text2);
        expect(reloaded.ok).toBe(true);
        if (!reloaded.ok) return;
        expect(reloaded.value).toEqual(modified);
        expect(saveStack(reloaded.value)).toBe(text2);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('demo-stacks click-sequence safety', () => {
  let container: HTMLDivElement;
  let root: Root;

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
    // Only the autosave debounce is faked; promises (the demo hook) are unaffected.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    document.body.innerHTML = '';
    localStorage.clear();
  });

  const click = async (el: Element): Promise<void> => {
    await act(async () => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
  };

  const buttonByText = (text: string, scope: ParentNode): HTMLButtonElement | undefined =>
    Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === text,
    );

  // Feature: demo-stacks, Property 2: Clicking never throws and never breaks validation
  // **Validates: Requirements 8.3, 8.4, 8.8, 8.9, 8.10**
  it('Property 2: Clicking never throws and never breaks validation', async () => {
    const arbInput = fc.record({
      entry: fc.constantFrom(...stackRegistry),
      steps: fc.array(fc.nat({ max: 1000 }), { minLength: 1, maxLength: 30 }),
    });

    await fc.assert(
      fc.asyncProperty(arbInput, async ({ entry, steps }) => {
        localStorage.clear();
        // Fresh app per run (the previous run's stack may be dirty).
        await act(async () => {
          root.render(null);
        });
        await act(async () => {
          root.render(
            createElement(BrowseModeApp as FunctionComponent<BrowseModeAppProps>, {
              agentHook: demoHook,
            }),
          );
        });

        // Open the entry through the registry-driven Open Stack dialog.
        await click(buttonByText('Open Stack...', container)!);
        const openDialog = document.querySelector<HTMLElement>('[role="dialog"]');
        expect(openDialog).not.toBeNull();
        await click(buttonByText(entry.name, openDialog!)!);
        expect(document.querySelector('[role="dialog"]')).toBeNull();

        const total = entry.stack.cards.length;
        for (const step of steps) {
          const m = /Card (\d+) of (\d+)/.exec(container.textContent ?? '');
          expect(m).not.toBeNull();
          const index = Number(m![1]) - 1;
          expect(Number(m![2])).toBe(total);
          expect(index).toBeGreaterThanOrEqual(0);
          expect(index).toBeLessThan(total);

          const card = entry.stack.cards[index];
          const cardEl =
            Array.from(container.querySelectorAll('[aria-label]')).find(
              (el) => el.getAttribute('aria-label') === card.name && el.querySelector('button'),
            ) ?? container;
          // Buttons present on the current card (scripts never add or remove buttons).
          const names = card.buttons.map((b) => b.name);
          if (names.length === 0) continue;
          const target = buttonByText(names[step % names.length], cardEl);
          expect(target, `button "${names[step % names.length]}" on card ${index + 1}`).toBeDefined();
          await click(target!);

          // Script Error dialog: non-empty message, dismissable with OK.
          const err = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Script Error"]');
          if (err) {
            const message = err.querySelectorAll('div > div')[2]?.textContent ?? '';
            expect(message.trim().length).toBeGreaterThan(0);
            await click(buttonByText('OK', err)!);
            expect(document.querySelector('[role="dialog"]')).toBeNull();
          }

          // Flush the autosave debounce, then validate the persisted stack.
          await act(async () => {
            vi.advanceTimersByTime(600);
          });
          const raw = localStorage.getItem(STORAGE_KEY);
          expect(raw).not.toBeNull();
          const saved = JSON.parse(raw!);
          const result = validateStack(saved);
          expect(result.ok).toBe(true);
          expect(saved.cards).toHaveLength(total);
          expect(saved.currentCardIndex).toBeGreaterThanOrEqual(0);
          expect(saved.currentCardIndex).toBeLessThan(total);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  }, 180_000);

  // Feature: demo-stacks, Property 3: Flashcards clicks never alter card text
  // **Validates: Requirements 8.5, 8.8**
  it('Property 3: Flashcards clicks never alter card text', async () => {
    const entry = stackRegistry.find((e) => e.id === 'flashcards')!;
    expect(entry).toBeDefined();
    const clickable = new Set(['Reveal', 'Previous', 'Next', 'Start over']);
    const arbSteps = fc.array(fc.nat({ max: 1000 }), { minLength: 1, maxLength: 30 });

    const textsOf = (stack: Stack): string[] =>
      stack.cards.flatMap((c) =>
        c.fields.filter((f) => f.name === 'Word' || f.name === 'Answer').map((f) => `${c.id}/${f.name}:${f.text}`),
      );
    const original = textsOf(entry.stack);
    expect(original.length).toBeGreaterThan(0);

    await fc.assert(
      fc.asyncProperty(arbSteps, async (steps) => {
        localStorage.clear();
        await act(async () => {
          root.render(null);
        });
        await act(async () => {
          root.render(
            createElement(BrowseModeApp as FunctionComponent<BrowseModeAppProps>, {
              agentHook: demoHook,
            }),
          );
        });

        await click(buttonByText('Open Stack...', container)!);
        const openDialog = document.querySelector<HTMLElement>('[role="dialog"]');
        expect(openDialog).not.toBeNull();
        await click(buttonByText(entry.name, openDialog!)!);
        expect(document.querySelector('[role="dialog"]')).toBeNull();

        for (const step of steps) {
          const m = /Card (\d+) of (\d+)/.exec(container.textContent ?? '');
          expect(m).not.toBeNull();
          const index = Number(m![1]) - 1;
          const card = entry.stack.cards[index];
          const cardEl =
            Array.from(container.querySelectorAll('[aria-label]')).find(
              (el) => el.getAttribute('aria-label') === card.name && el.querySelector('button'),
            ) ?? container;
          const names = card.buttons.map((b) => b.name).filter((n) => clickable.has(n));
          expect(names.length).toBeGreaterThan(0);
          const name = names[step % names.length];
          const target = buttonByText(name, cardEl);
          expect(target, `button "${name}" on card ${index + 1}`).toBeDefined();
          await click(target!);

          await act(async () => {
            vi.advanceTimersByTime(600);
          });
          const raw = localStorage.getItem(STORAGE_KEY);
          expect(raw).not.toBeNull();
          const saved = JSON.parse(raw!) as Stack;
          expect(textsOf(saved)).toEqual(original);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  }, 180_000);

  // Feature: demo-stacks, Property 4: Dice rolls stay in range
  // **Validates: Requirements 8.6, 8.8**
  it('Property 4: Dice rolls stay in range', async () => {
    const entry = stackRegistry.find((e) => e.id === 'story-adventure')!;
    expect(entry).toBeDefined();

    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (k) => {
        localStorage.clear();
        await act(async () => {
          root.render(null);
        });
        await act(async () => {
          root.render(
            createElement(BrowseModeApp as FunctionComponent<BrowseModeAppProps>, {
              agentHook: demoHook,
            }),
          );
        });

        await click(buttonByText('Open Stack...', container)!);
        const openDialog = document.querySelector<HTMLElement>('[role="dialog"]');
        expect(openDialog).not.toBeNull();
        await click(buttonByText(entry.name, openDialog!)!);
        expect(document.querySelector('[role="dialog"]')).toBeNull();

        for (let i = 0; i < k; i++) {
          const target = buttonByText('Roll the dice', container);
          expect(target, 'Roll the dice button').toBeDefined();
          await click(target!);
          expect(document.querySelector('[role="dialog"][aria-label="Script Error"]')).toBeNull();

          await act(async () => {
            vi.advanceTimersByTime(600);
          });
          const raw = localStorage.getItem(STORAGE_KEY);
          expect(raw).not.toBeNull();
          const saved = JSON.parse(raw!) as Stack;
          const dice = saved.cards.flatMap((c) => c.fields).find((f) => f.name === 'Dice');
          expect(dice).toBeDefined();
          expect(dice!.text).toMatch(/^\d+$/);
          const n = Number.parseInt(dice!.text, 10);
          expect(Number.isInteger(n)).toBe(true);
          expect(n).toBeGreaterThanOrEqual(1);
          expect(n).toBeLessThanOrEqual(6);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  }, 180_000);
});

describe('demo-stacks registry scripts', () => {
  // Collects every string `script` property found anywhere in the value.
  const collectScripts = (value: unknown, out: string[] = []): string[] => {
    if (Array.isArray(value)) {
      for (const v of value) collectScripts(v, out);
    } else if (value !== null && typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (k === 'script' && typeof v === 'string') out.push(v);
        else collectScripts(v, out);
      }
    }
    return out;
  };

  // Feature: demo-stacks, Property 5: Every non-welcome registry script parses
  // **Validates: Requirements 8.7, 8.8, 8.9**
  it('Property 5: Every non-welcome registry script parses', () => {
    const entries = stackRegistry.filter((e) => e.id !== 'welcome');
    expect(entries.length).toBeGreaterThan(0);

    fc.assert(
      fc.property(fc.constantFrom(...entries), (entry) => {
        const scripts = collectScripts(entry.stack);
        expect(scripts.length).toBeGreaterThan(0);
        for (const script of scripts) {
          const tokens = tokenize(script);
          expect(tokens.ok, `tokenize failed in ${entry.id}: ${script}`).toBe(true);
          if (!tokens.ok) return;
          const program = parse(tokens.value);
          expect(program.ok, `parse failed in ${entry.id}: ${script}`).toBe(true);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
