/**
 * Example tests for the Story Adventure stack.
 * Requirements: 2.1, 2.2, 4.9, 4.11-4.13, 4.15, 4.16, 7.1, 7.2, 7.8, 7.10, 7.11
 *
 * BrowseModeApp is hardwired to sampleStack, so the sample stack is swapped
 * for the Story stack with vi.mock (the registry is not wired yet).
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { render, screen, within, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { tokenize, parse, validateStack } from '../../engine/index';
import type { AgentHook, AgentHookResult } from '../../engine/index';
import { storyAdventureStack } from './story-adventure';
import { failingDemoHook } from './demo-hook';

vi.mock('../sample-stack', async () => {
  const { storyAdventureStack: stack } = await import('./story-adventure');
  return { sampleStack: stack };
});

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

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

const card = storyAdventureStack.cards[0];
const continueButton = card.buttons.find((b) => b.name === 'Continue story')!;
const initialStory = card.fields.find((f) => f.name === 'Story')!.text;

interface Call {
  prompt: string;
  persona: string;
}

/** Records every call and resolves with a fixed reply. */
function recordingHook(reply: string): { hook: AgentHook; calls: Call[] } {
  const calls: Call[] = [];
  const hook: AgentHook = async (prompt, persona) => {
    calls.push({ prompt, persona });
    return { ok: true, text: reply } as AgentHookResult;
  };
  return { hook, calls };
}

function renderApp(hook: AgentHook) {
  const App = BrowseModeApp as unknown as ComponentType<{ agentHook: AgentHook }>;
  return render(createElement(App, { agentHook: hook }));
}

function field(name: string): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name }) as HTMLTextAreaElement;
}

async function click(name: string): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name }));
}

// ─── Stack data ───────────────────────────────────────────────────────────────

describe('Story Adventure stack data', () => {
  it('is accepted by validateStack (2.1, 7.1)', () => {
    expect(validateStack(storyAdventureStack).ok).toBe(true);
  });

  it('has scripts that all tokenize and parse (2.2, 7.2)', () => {
    const scripts = card.buttons.map((b) => b.script).filter((s): s is string => typeof s === 'string');
    expect(scripts.length).toBe(2);
    for (const script of scripts) {
      const tokens = tokenize(script);
      expect(tokens.ok).toBe(true);
      if (tokens.ok) expect(parse(tokens.value).ok).toBe(true);
    }
  });

  it('keeps field lengths within bounds', () => {
    const text = (name: string) => card.fields.find((f) => f.name === name)!.text;
    expect(text('Story').length).toBeGreaterThanOrEqual(100);
    expect(text('Story').length).toBeLessThanOrEqual(600);
    expect(text('Welcome').length).toBeLessThanOrEqual(300);
    expect(text('Your idea')).toBe('');
    expect(text('Dice')).toBe('');
    expect((continueButton.persona ?? '').length).toBeGreaterThan(0);
    expect((continueButton.persona ?? '').length).toBeLessThanOrEqual(500);
  });
});

// ─── Continue story ───────────────────────────────────────────────────────────

describe('"Continue story"', () => {
  it('sends Story and idea text with the button persona, then appends the reply after a blank line (4.9, 7.8)', async () => {
    const { hook, calls } = recordingHook('The bottle began to hum.');
    renderApp(hook);

    await userEvent.type(field('Your idea'), 'a friendly dragon');
    await click('Continue story');

    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain(initialStory);
    expect(calls[0].prompt).toContain('a friendly dragon');
    expect(calls[0].persona).toBe(continueButton.persona);
    expect(field('Story').value).toBe(`${initialStory}\n\nThe bottle began to hum.`);
    expect(field('Your idea').value).toBe('a friendly dragon');
  });

  it('still sends a non-empty prompt when "Your idea" is empty (4.12)', async () => {
    const { hook, calls } = recordingHook('Reply.');
    renderApp(hook);

    await click('Continue story');

    expect(calls).toHaveLength(1);
    expect(calls[0].prompt.trim().length).toBeGreaterThan(0);
    expect(calls[0].prompt).toContain(initialStory);
    expect(field('Story').value).toBe(`${initialStory}\n\nReply.`);
  });

  it('ignores further clicks while the call is pending (4.13)', async () => {
    let resolve!: (r: AgentHookResult) => void;
    const pending = new Promise<AgentHookResult>((res) => {
      resolve = res;
    });
    const hook = vi.fn(() => pending) as unknown as AgentHook;
    renderApp(hook);

    const btn = screen.getByRole('button', { name: 'Continue story' });
    await userEvent.click(btn);
    await userEvent.click(btn);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toBe('thinking...');

    await act(async () => {
      resolve({ ok: true, text: 'Done.' });
    });
    expect(screen.queryByRole('status')).toBeNull();
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it('leaves Story unchanged and shows the Script Error dialog when the agent fails (4.11, 7.10)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderApp(failingDemoHook);

    await click('Continue story');

    expect(field('Story').value).toBe(initialStory);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Script error/)).toBeTruthy();
    expect(dialog.textContent).toContain('demo hook failure');
  });
});

// ─── Roll the dice ────────────────────────────────────────────────────────────

describe('"Roll the dice"', () => {
  it('always yields an integer from 1 to 6 and never calls the agent (4.15, 4.16, 7.11)', async () => {
    const hook = vi.fn(async () => ({ ok: true, text: 'x' }) as AgentHookResult);
    renderApp(hook as unknown as AgentHook);

    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      await click('Roll the dice');
      const text = field('Dice').value;
      expect(text).toMatch(/^[1-6]$/);
      seen.add(Number(text));
    }
    expect(seen.size).toBeGreaterThan(1);
    expect(hook).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
