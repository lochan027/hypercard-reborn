/**
 * Property test: a slow or failing agent call never leaves the UI stuck.
 *
 * Feature: agent-buttons, Property 15: A slow or failing agent call never leaves the UI stuck
 *
 * **Validates: Requirements 11.4**
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';
import type { AgentHook } from '../../engine/index';

// Replace the sample stack with one that has an agent button, a second card,
// and two fields (output and a probe field for edits).
vi.mock('../sample-stack', () => {
  const rect = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
  return {
    sampleStack: {
      id: 'stack-p15',
      name: 'Pending Stack',
      backgrounds: [{ id: 'bg-1', name: 'BG', fields: [] }],
      cards: [
        {
          id: 'card-1',
          name: 'One',
          backgroundId: 'bg-1',
          buttons: [
            {
              id: 'btn-ask',
              name: 'Ask',
              style: 'default',
              rect: rect(10, 300, 80, 28),
              script: 'on mouseUp\n  ask agent "hi" into field "Out"\nend mouseUp',
            },
          ],
          fields: [
            { id: 'fld-out', name: 'Out', rect: rect(10, 10, 300, 40), text: '' },
            { id: 'fld-probe', name: 'Probe', rect: rect(10, 60, 300, 40), text: '' },
          ],
        },
        {
          id: 'card-2',
          name: 'Two',
          backgroundId: 'bg-1',
          buttons: [],
          fields: [{ id: 'fld-2', name: 'Note', rect: rect(10, 10, 300, 40), text: '' }],
        },
      ],
      currentCardIndex: 0,
      metadata: { createdAt: '2025-01-01T00:00:00.000Z', modifiedAt: '2025-01-01T00:00:00.000Z' },
    },
  };
});

const AGENT_TIMEOUT_MS = 20_000;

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
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Generated hook behaviours
// ---------------------------------------------------------------------------

type Behaviour =
  | { kind: 'resolveOk'; delay: number }
  | { kind: 'resolveError'; delay: number }
  | { kind: 'reject'; delay: number }
  | { kind: 'throw' }
  | { kind: 'timeoutSim' };

const behaviourArb: fc.Arbitrary<Behaviour> = fc.oneof(
  fc.record({ kind: fc.constant('resolveOk' as const), delay: fc.integer({ min: 0, max: 19_500 }) }),
  fc.record({ kind: fc.constant('resolveError' as const), delay: fc.integer({ min: 0, max: 19_500 }) }),
  fc.record({ kind: fc.constant('reject' as const), delay: fc.integer({ min: 0, max: 19_500 }) }),
  fc.constant<Behaviour>({ kind: 'throw' }),
  fc.constant<Behaviour>({ kind: 'timeoutSim' }),
);

function delayed<T>(ms: number, fn: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(fn());
      } catch (e) {
        reject(e);
      }
    }, ms);
  });
}

function makeHook(b: Behaviour): AgentHook {
  switch (b.kind) {
    case 'resolveOk':
      return () => delayed(b.delay, () => ({ ok: true as const, text: 'answer' }));
    case 'resolveError':
      return () => delayed(b.delay, () => ({ ok: false as const, message: 'agent failed' }));
    case 'reject':
      return () =>
        delayed(b.delay, () => {
          throw new Error('boom');
        });
    case 'throw':
      return () => {
        throw new Error('sync boom');
      };
    case 'timeoutSim':
      // Mimics createAgentHook: never settles until the timeout, then {ok:false}.
      return () => delayed(AGENT_TIMEOUT_MS, () => ({ ok: false as const, message: 'timed out' }));
  }
}

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function findButton(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => b.textContent === label,
  );
}

function thinking(container: HTMLElement): boolean {
  return Array.from(container.querySelectorAll('[role="status"]')).some((s) =>
    (s.textContent ?? '').includes('thinking...'),
  );
}

function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function typeInto(textarea: HTMLTextAreaElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, value);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** Edits the probe field and navigates away and back; returns whether the UI responded. */
function probeInteractions(container: HTMLElement, text: string): boolean {
  const probe = container.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined;
  if (!probe) return false;
  typeInto(probe, text);
  const edited = (container.querySelectorAll('textarea')[1] as HTMLTextAreaElement).value === text;

  const next = container.querySelector<HTMLButtonElement>('[aria-label="Next card"]');
  const prev = container.querySelector<HTMLButtonElement>('[aria-label="Previous card"]');
  if (!next || !prev) return false;
  click(next);
  const moved = (container.textContent ?? '').includes('Card 2 of 2');
  click(prev);
  const back = (container.textContent ?? '').includes('Card 1 of 2');
  return edited && moved && back;
}

// ---------------------------------------------------------------------------
// Property 15
// ---------------------------------------------------------------------------

describe('Property 15: a slow or failing agent call never leaves the UI stuck', () => {
  it('clears the pending state within Agent_Timeout + 1s and keeps the UI interactive', async () => {
    await fc.assert(
      fc.asyncProperty(
        behaviourArb,
        fc.string({ minLength: 1, maxLength: 12 }).filter((s) => !/[\r\n]/.test(s)),
        async (behaviour, probeText) => {
          const container = document.createElement('div');
          container.style.width = '512px';
          document.body.appendChild(container);
          const root: Root = createRoot(container);
          try {
            await act(async () => {
              root.render(<BrowseModeApp agentHook={makeHook(behaviour)} />);
            });

            const ask = findButton(container, 'Ask');
            if (!ask) return false;
            click(ask);
            await act(async () => {
              await vi.advanceTimersByTimeAsync(0);
            });

            // Interactions while the call may still be pending.
            if (!probeInteractions(container, probeText)) return false;

            // Wait out the timeout window plus one second.
            await act(async () => {
              await vi.advanceTimersByTimeAsync(AGENT_TIMEOUT_MS + 1000);
            });

            if (thinking(container)) return false;
            if (container.querySelector('[aria-busy="true"]')) return false;

            // The UI still accepts input afterwards.
            return probeInteractions(container, probeText + 'x');
          } finally {
            await act(async () => {
              root.unmount();
            });
            container.remove();
          }
        },
      ),
      { numRuns: 25 },
    );
  });

  it('shows the thinking state while a slow call is pending, then clears it', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(<BrowseModeApp agentHook={makeHook({ kind: 'timeoutSim' })} />);
      });
      click(findButton(container, 'Ask')!);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(thinking(container)).toBe(true);
      expect(probeInteractions(container, 'while pending')).toBe(true);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AGENT_TIMEOUT_MS + 1000);
      });
      expect(thinking(container)).toBe(false);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });
});
