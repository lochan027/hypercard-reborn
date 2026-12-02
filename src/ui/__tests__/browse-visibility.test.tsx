/**
 * Integration tests for show/hide and `the number of cards` in BrowseModeApp.
 * Requirements: 4.3, 4.4, 5.7, 7.6
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Stack } from '../../engine/index';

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

const script = (body: string) => `on mouseUp\n${body}\nend mouseUp`;
const rect = (y: number) => ({ x: 0, y, w: 80, h: 24 });
const btn = (id: string, name: string, body: string, y: number) => ({
  id,
  name,
  style: 'default' as const,
  rect: rect(y),
  script: script(body),
});

const TEST_STACK: Stack = {
  id: 'vis-stack',
  name: 'Vis Stack',
  backgrounds: [{ id: 'bg', name: 'BG', fields: [] }],
  cards: [
    {
      id: 'c1',
      name: 'One',
      backgroundId: 'bg',
      buttons: [
        btn('b-hide', 'HideIt', 'hide button "Reveal"', 0),
        btn('b-reveal', 'Reveal', 'put "x" into field "Log"', 30),
        btn('b-show', 'ShowIt', 'show field "Answer"', 60),
        btn('b-missing', 'Missing', 'hide button "Nope"\nshow field "Nada"', 90),
        btn('b-err', 'HideErr', 'hide button "Reveal"\nput 1 + "a" into field "Log"', 120),
        btn('b-last', 'Last', 'go to card the number of cards', 150),
      ],
      fields: [
        { id: 'f-answer', name: 'Answer', rect: rect(200), text: 'hi', hidden: true },
        { id: 'f-log', name: 'Log', rect: rect(240), text: '' },
      ],
    },
    { id: 'c2', name: 'Two', backgroundId: 'bg', buttons: [], fields: [] },
    { id: 'c3', name: 'Three', backgroundId: 'bg', buttons: [], fields: [] },
  ],
  currentCardIndex: 0,
  metadata: { createdAt: '2025-01-01T00:00:00.000Z', modifiedAt: '2025-01-01T00:00:00.000Z' },
};

vi.mock('../sample-stack', () => ({ sampleStack: TEST_STACK }));
const { default: BrowseModeApp } = await import('../BrowseModeApp');

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const reveal = () => screen.queryByRole('button', { name: 'Reveal' });
const answer = () => screen.queryByRole('textbox', { name: 'Answer' });

describe('show/hide and card count in BrowseModeApp', () => {
  it('hide button removes the button after the click (4.3)', async () => {
    render(<BrowseModeApp />);
    expect(reveal()).not.toBeNull();
    await click('HideIt');
    expect(reveal()).toBeNull();
  });

  it('show field reveals a hidden field (4.3)', async () => {
    render(<BrowseModeApp />);
    expect(answer()).toBeNull();
    await click('ShowIt');
    expect(answer()).not.toBeNull();
  });

  it('a missing named object is a silent no-op (4.4)', async () => {
    render(<BrowseModeApp />);
    await click('Missing');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(reveal()).not.toBeNull();
    expect(answer()).toBeNull();
  });

  it('a script that hides an object and then errors changes nothing (5.7)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<BrowseModeApp />);
    await click('HideErr');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(reveal()).not.toBeNull();
  });

  it('go to card the number of cards lands on the last card (7.6)', async () => {
    render(<BrowseModeApp />);
    await click('Last');
    expect(screen.getByText('Card 3 of 3')).toBeTruthy();
  });
});
