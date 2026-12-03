/**
 * Example tests for the Notes Summarizer demo stack.
 * Requirements: 2.1, 2.2, 5.6, 5.7, 5.8, 5.9, 5.10, 7.1, 7.2, 7.9, 7.10
 *
 * The stack is imported directly (registry not involved). BrowseModeApp is
 * hardwired to sampleStack, so the sample stack module is mocked to this stack.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, type ComponentType } from 'react';
import type { BrowseModeAppProps } from '../BrowseModeApp';
import { parse, tokenize, validateStack } from '../../engine/index';
import type { AgentHook } from '../../engine/index';
import { notesSummarizerStack } from './notes-summarizer';
import { failingDemoHook } from './demo-hook';

vi.mock('../sample-stack', async () => ({
  sampleStack: (await import('./notes-summarizer')).notesSummarizerStack,
}));

const { default: BrowseModeApp } = await import('../BrowseModeApp');

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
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
  localStorage.clear();
  vi.restoreAllMocks();
});

const card = notesSummarizerStack.cards[0];
const summarizeButton = card.buttons.find((b) => b.name === 'Summarize')!;

function fieldText(name: string): string {
  return card.fields.find((f) => f.name === name)!.text;
}

/** Hook defined here that records every call and replies with a fixed text. */
function recordingHook(reply: string) {
  const calls: Array<{ prompt: string; persona: string }> = [];
  const hook: AgentHook = async (prompt, persona) => {
    calls.push({ prompt, persona });
    return { ok: true, text: reply };
  };
  return { hook, calls };
}

function renderApp(agentHook: AgentHook): void {
  render(createElement(BrowseModeApp as ComponentType<BrowseModeAppProps>, { agentHook }));
}

function field(name: string): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name }) as HTMLTextAreaElement;
}

async function clickSummarize(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'Summarize' }));
}

describe('Notes Summarizer stack data', () => {
  it('is accepted by validateStack (2.1, 7.1)', () => {
    expect(validateStack(notesSummarizerStack).ok).toBe(true);
  });

  it('has scripts that all tokenize and parse (2.2, 7.2)', () => {
    const scripts = [summarizeButton.script, ...card.fields.map((f) => f.script)].filter(
      (s): s is string => typeof s === 'string',
    );
    expect(scripts.length).toBeGreaterThan(0);
    for (const src of scripts) {
      const toks = tokenize(src);
      expect(toks.ok).toBe(true);
      if (toks.ok) expect(parse(toks.value).ok).toBe(true);
    }
  });

  it('keeps field text within length bounds', () => {
    expect(fieldText('Notes').length).toBeGreaterThanOrEqual(200);
    expect(fieldText('Notes').length).toBeLessThanOrEqual(1200);
    expect(fieldText('Summary')).toBe('');
    expect(fieldText('Welcome')).toContain('Summarize');
    expect(fieldText('Welcome').length).toBeLessThanOrEqual(300);
    expect(summarizeButton.persona).toBe('You are a precise note-taker.');
  });
});

describe('Summarize button in the Library_App', () => {
  it('sends the Notes text, a one-sentence request and the persona, then replaces Summary (5.6, 5.7, 7.9)', async () => {
    const { hook, calls } = recordingHook('A one-sentence summary.');
    renderApp(hook);

    await clickSummarize();

    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain(fieldText('Notes'));
    expect(calls[0].prompt.toLowerCase()).toContain('one sentence');
    expect(calls[0].persona).toBe(summarizeButton.persona);
    expect(field('Summary').value).toBe('A one-sentence summary.');
    expect(field('Notes').value).toBe(fieldText('Notes'));

    // A second run replaces rather than appends.
    await clickSummarize();
    expect(field('Summary').value).toBe('A one-sentence summary.');
  });

  it('uses the edited Notes text on a later run (5.9)', async () => {
    const { hook, calls } = recordingHook('ok');
    renderApp(hook);

    await clickSummarize();
    await userEvent.clear(field('Notes'));
    await userEvent.type(field('Notes'), 'Edited notes about cats');
    await clickSummarize();

    expect(calls).toHaveLength(2);
    expect(calls[1].prompt).toContain('Edited notes about cats');
    expect(calls[1].prompt).not.toContain(fieldText('Notes'));
  });

  it('still sends a non-empty prompt when Notes is empty (5.10)', async () => {
    const { hook, calls } = recordingHook('nothing to summarize');
    renderApp(hook);

    await userEvent.clear(field('Notes'));
    await clickSummarize();

    expect(calls).toHaveLength(1);
    expect(calls[0].prompt.trim().length).toBeGreaterThan(0);
  });

  it('leaves Summary unchanged and shows the Script Error dialog on failure (5.8, 7.10)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderApp(failingDemoHook);

    await clickSummarize();

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Script error/)).toBeTruthy();
    expect(dialog.textContent).toContain('demo hook failure');
    expect(field('Summary').value).toBe('');
  });
});
