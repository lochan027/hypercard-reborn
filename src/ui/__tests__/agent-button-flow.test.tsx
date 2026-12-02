/**
 * Integration tests for the end-to-end "ask agent" flow in BrowseModeApp.
 * Requirements: 8.2, 8.3, 9.1-9.5, 10.1-10.5, 11.5-11.7
 *
 * A fake Agent_Hook is injected through the `agentHook` prop, so no network is used.
 * BrowseModeApp is hardwired to sampleStack, so we swap it via vi.mock.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, within, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Stack, AgentHook, AgentHookResult } from '../../engine/index';

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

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

// ─── Test stack ───────────────────────────────────────────────────────────────

const TEST_STACK: Stack = {
  id: 'agent-stack',
  name: 'Agent Stack',
  backgrounds: [{ id: 'bg', name: 'BG', fields: [] }],
  cards: [
    {
      id: 'c1',
      name: 'Card One',
      backgroundId: 'bg',
      script: 'on mouseUp\nask agent "card question" into field "Answer"\nend mouseUp',
      buttons: [
        {
          id: 'btn-ask',
          name: 'Ask',
          style: 'default',
          persona: 'pirate',
          rect: { x: 0, y: 0, w: 80, h: 24 },
          script: 'on mouseUp\nask agent "hi" into field "Answer"\nend mouseUp',
        },
        {
          id: 'btn-ask-plain',
          name: 'Ask Plain',
          style: 'default',
          rect: { x: 90, y: 0, w: 80, h: 24 },
          script: 'on mouseUp\nask agent "plain" into field "Answer"\nend mouseUp',
        },
        {
          id: 'btn-ask-log',
          name: 'Ask Log',
          style: 'default',
          persona: 'pirate',
          rect: { x: 180, y: 0, w: 80, h: 24 },
          script:
            'on mouseUp\nput "kept" into field "Log"\nask agent "hi" into field "Answer"\nput "never" into field "After"\nend mouseUp',
        },
        {
          id: 'btn-other',
          name: 'Other',
          style: 'default',
          rect: { x: 270, y: 0, w: 80, h: 24 },
          script: 'on mouseUp\nput "done" into field "Other"\nend mouseUp',
        },
        {
          // No script of its own: the Card script handles mouseUp.
          id: 'btn-card',
          name: 'Card Ask',
          style: 'default',
          persona: 'wizard',
          rect: { x: 360, y: 0, w: 80, h: 24 },
        },
      ],
      fields: [
        { id: 'f-answer', name: 'Answer', rect: { x: 0, y: 40, w: 300, h: 30 }, text: 'orig' },
        { id: 'f-log', name: 'Log', rect: { x: 0, y: 80, w: 300, h: 30 }, text: '' },
        { id: 'f-after', name: 'After', rect: { x: 0, y: 120, w: 300, h: 30 }, text: '' },
        { id: 'f-other', name: 'Other', rect: { x: 0, y: 160, w: 300, h: 30 }, text: '' },
        { id: 'f-notes', name: 'Notes', rect: { x: 0, y: 200, w: 300, h: 30 }, text: '' },
      ],
    },
    {
      id: 'c2',
      name: 'Card Two',
      backgroundId: 'bg',
      buttons: [],
      fields: [{ id: 'f2-answer', name: 'Answer', rect: { x: 0, y: 40, w: 300, h: 30 }, text: 'card2' }],
    },
  ],
  currentCardIndex: 0,
  metadata: {
    createdAt: '2025-01-01T00:00:00.000Z',
    modifiedAt: '2025-01-01T00:00:00.000Z',
  },
};

vi.mock('../sample-stack', () => ({ sampleStack: TEST_STACK }));

const { default: BrowseModeApp } = await import('../BrowseModeApp');

// ─── Helpers ──────────────────────────────────────────────────────────────────

interface Deferred {
  hook: AgentHook;
  mock: ReturnType<typeof vi.fn>;
  resolve: (r: AgentHookResult) => void;
  reject: (e: unknown) => void;
}

/** A hook whose single pending call is settled manually by the test. */
function deferredHook(): Deferred {
  let resolve!: (r: AgentHookResult) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<AgentHookResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const mock = vi.fn((_prompt: string, _persona: string) => promise);
  return { hook: mock as unknown as AgentHook, mock, resolve, reject };
}

function field(name: string): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name }) as HTMLTextAreaElement;
}

function thinking(): HTMLElement | null {
  return screen.queryByRole('status');
}

async function settle(fn: () => void): Promise<void> {
  await act(async () => {
    fn();
  });
}

function silenceConsoleError() {
  return vi.spyOn(console, 'error').mockImplementation(() => {});
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Agent button flow in BrowseModeApp', () => {
  it('shows thinking... while pending, then applies the answer and removes it (9.1-9.3)', async () => {
    const d = deferredHook();
    render(<BrowseModeApp agentHook={d.hook} />);

    expect(thinking()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(thinking()?.textContent).toBe('thinking...');
    expect(field('Answer').value).toBe('orig');

    await settle(() => d.resolve({ ok: true, text: 'Arr!' }));

    expect(thinking()).toBeNull();
    expect(field('Answer').value).toBe('Arr!');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ignores a second click on the same button while pending (9.4)', async () => {
    const d = deferredHook();
    render(<BrowseModeApp agentHook={d.hook} />);
    const btn = screen.getByRole('button', { name: 'Ask' });

    await userEvent.click(btn);
    await userEvent.click(btn);
    await userEvent.click(btn);

    expect(d.mock).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('status')).toHaveLength(1);

    await settle(() => d.resolve({ ok: true, text: 'once' }));
    expect(field('Answer').value).toBe('once');
    expect(d.mock).toHaveBeenCalledTimes(1);
  });

  it('shows a Script_Error for a failing hook, keeps prior effects, and focuses OK (10.1-10.4)', async () => {
    silenceConsoleError();
    const d = deferredHook();
    render(<BrowseModeApp agentHook={d.hook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ask Log' }));
    await settle(() => d.resolve({ ok: false, message: 'The agent is busy' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Script error (line 3): The agent is busy')).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'OK' }));

    // Container unchanged, earlier statement kept, later statement never ran.
    expect(field('Answer').value).toBe('orig');
    expect(field('Log').value).toBe('kept');
    expect(field('After').value).toBe('');
  });

  it('treats a rejecting hook like a script error (10.1, 10.2)', async () => {
    silenceConsoleError();
    const d = deferredHook();
    render(<BrowseModeApp agentHook={d.hook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await settle(() => d.reject(new Error('network down')));

    expect(screen.getByRole('dialog').textContent).toContain('Script error (line 2)');
    expect(field('Answer').value).toBe('orig');
    expect(thinking()).toBeNull();
  });

  it('dismissing the dialog returns to the pre-click state without thinking... (10.5)', async () => {
    silenceConsoleError();
    const d = deferredHook();
    render(<BrowseModeApp agentHook={d.hook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await settle(() => d.resolve({ ok: false, message: 'nope' }));
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(thinking()).toBeNull();
    expect(field('Answer').value).toBe('orig');

    // The button is usable again.
    const d2 = deferredHook();
    cleanup();
    render(<BrowseModeApp agentHook={d2.hook} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(d2.mock).toHaveBeenCalledTimes(1);
  });

  it('keeps other buttons, field editing and navigation usable while pending (9.5)', async () => {
    const d = deferredHook();
    render(<BrowseModeApp agentHook={d.hook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(thinking()).not.toBeNull();

    // Another button runs its script.
    await userEvent.click(screen.getByRole('button', { name: 'Other' }));
    expect(field('Other').value).toBe('done');

    // Field editing works.
    await userEvent.type(field('Notes'), 'abc');
    expect(field('Notes').value).toBe('abc');

    // Navigation works.
    await userEvent.click(screen.getByRole('button', { name: 'Next card' }));
    expect(screen.getByText('Card 2 of 2')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Previous card' }));
    expect(screen.getByText('Card 1 of 2')).toBeTruthy();

    // Edits made while waiting survive the answer (11.7).
    await settle(() => d.resolve({ ok: true, text: 'late' }));
    expect(field('Answer').value).toBe('late');
    expect(field('Notes').value).toBe('abc');
    expect(field('Other').value).toBe('done');
  });

  it('applies the answer to the original card after navigating away (11.5)', async () => {
    const d = deferredHook();
    render(<BrowseModeApp agentHook={d.hook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next card' }));
    expect(screen.getByText('Card 2 of 2')).toBeTruthy();

    await settle(() => d.resolve({ ok: true, text: 'for card one' }));

    // Card 2 is untouched and still shown.
    expect(screen.getByText('Card 2 of 2')).toBeTruthy();
    expect(field('Answer').value).toBe('card2');

    await userEvent.click(screen.getByRole('button', { name: 'Previous card' }));
    expect(field('Answer').value).toBe('for card one');
  });

  it('discards the result without error when unmounted while pending (11.6)', async () => {
    const errSpy = silenceConsoleError();
    const d = deferredHook();
    const { unmount } = render(<BrowseModeApp agentHook={d.hook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    unmount();

    await settle(() => d.resolve({ ok: true, text: 'too late' }));
    expect(errSpy).not.toHaveBeenCalled();

    // Same for a failing result.
    const d2 = deferredHook();
    const second = render(<BrowseModeApp agentHook={d2.hook} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    second.unmount();
    await settle(() => d2.resolve({ ok: false, message: 'late failure' }));
    expect(errSpy).not.toHaveBeenCalled();
  });

  it('passes the persona of a button script to the hook (8.2)', async () => {
    const hook = vi.fn(async () => ({ ok: true, text: 'ok' }) as AgentHookResult);
    render(<BrowseModeApp agentHook={hook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(hook).toHaveBeenLastCalledWith('hi', 'pirate');

    await userEvent.click(screen.getByRole('button', { name: 'Ask Plain' }));
    expect(hook).toHaveBeenLastCalledWith('plain', '');
  });

  it('passes the clicked button persona when a Card script runs the ask (8.3)', async () => {
    const hook = vi.fn(async () => ({ ok: true, text: 'from card' }) as AgentHookResult);
    render(<BrowseModeApp agentHook={hook} />);

    await userEvent.click(screen.getByRole('button', { name: 'Card Ask' }));

    expect(hook).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenLastCalledWith('card question', 'wizard');
    expect(field('Answer').value).toBe('from card');
  });
});
