/**
 * Unit tests for useAutosave
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5
 */

// @vitest-environment happy-dom

import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useAutosave } from '../useAutosave';
import { sampleStack } from '../sample-stack';
import { STORAGE_KEY } from '../stack-storage';
import type { Stack } from '../../engine/stack-types';

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});

function Harness({ stack, enabled }: { stack: Stack; enabled: boolean }) {
  useAutosave(stack, enabled);
  return null;
}

let root: Root | null = null;
let setItem: ReturnType<typeof vi.fn>;

function mount(stack: Stack, enabled: boolean): Root {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(<Harness stack={stack} enabled={enabled} />);
  });
  return root;
}

function rerender(stack: Stack, enabled: boolean): void {
  act(() => {
    root!.render(<Harness stack={stack} enabled={enabled} />);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  setItem = vi.fn();
  vi.stubGlobal('localStorage', {
    getItem: vi.fn(),
    setItem,
    removeItem: vi.fn(),
  });
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useAutosave', () => {
  it('writes once after the delay for several rapid edits', () => {
    mount(sampleStack, true);
    act(() => vi.advanceTimersByTime(300));
    rerender({ ...sampleStack, name: 'A' }, true);
    act(() => vi.advanceTimersByTime(300));
    rerender({ ...sampleStack, name: 'B' }, true);
    expect(setItem).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(500));
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(setItem.mock.calls[0][0]).toBe(STORAGE_KEY);
    expect(String(setItem.mock.calls[0][1])).toContain('"B"');
  });

  it('does not write when disabled', () => {
    mount(sampleStack, false);
    act(() => vi.advanceTimersByTime(2000));
    expect(setItem).not.toHaveBeenCalled();
  });

  it('writes after being enabled, and cancels a pending write when disabled', () => {
    mount(sampleStack, true);
    rerender(sampleStack, false);
    act(() => vi.advanceTimersByTime(2000));
    expect(setItem).not.toHaveBeenCalled();

    rerender(sampleStack, true);
    act(() => vi.advanceTimersByTime(500));
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it('cancels the pending write on unmount', () => {
    mount(sampleStack, true);
    act(() => root!.unmount());
    root = null;
    act(() => vi.advanceTimersByTime(2000));
    expect(setItem).not.toHaveBeenCalled();
  });

  it('does not throw when setItem throws', () => {
    setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    mount(sampleStack, true);
    expect(() => act(() => vi.advanceTimersByTime(500))).not.toThrow();
    expect(setItem).toHaveBeenCalledTimes(1);
  });
});
