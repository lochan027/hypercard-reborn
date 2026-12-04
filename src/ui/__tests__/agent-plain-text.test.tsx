/**
 * Agent text is always plain text, never HTML.
 * The provider side (api/) returns choices[0].message.content verbatim as a
 * JSON string; this test covers the browser side end to end: real
 * createAgentHook with a mocked /api/agent reply, then the field on screen.
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Stack } from '../../engine/index';
import { createAgentHook } from '../agent-client';

const PAYLOAD = '<img src=x onerror=alert(1)>';

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TEST_STACK: Stack = {
  id: 'xss-stack',
  name: 'XSS Stack',
  backgrounds: [{ id: 'bg', name: 'BG', fields: [] }],
  cards: [
    {
      id: 'c1',
      name: 'Card One',
      backgroundId: 'bg',
      buttons: [
        {
          id: 'btn-ask',
          name: 'Ask',
          style: 'default',
          rect: { x: 0, y: 0, w: 80, h: 24 },
          script: 'on mouseUp\nask agent "hi" into field "Answer"\nend mouseUp',
        },
      ],
      fields: [{ id: 'f-answer', name: 'Answer', rect: { x: 0, y: 40, w: 300, h: 60 }, text: '' }],
    },
  ],
  currentCardIndex: 0,
  metadata: { createdAt: '2025-01-01T00:00:00.000Z', modifiedAt: '2025-01-01T00:00:00.000Z' },
};
vi.mock('../sample-stack', () => ({ sampleStack: TEST_STACK }));
const { default: BrowseModeApp } = await import('../BrowseModeApp');

describe('agent answers render as plain text', () => {
  it(`shows ${PAYLOAD} as literal text and creates no element`, async () => {
    const alertSpy = vi.fn();
    vi.stubGlobal('alert', alertSpy);
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ text: PAYLOAD }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { container } = render(<BrowseModeApp agentHook={createAgentHook()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/agent', expect.anything());
    const field = screen.getByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement;
    expect(field.value).toBe(PAYLOAD);
    expect(container.querySelector('img')).toBeNull();
    expect(document.querySelector('img')).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
