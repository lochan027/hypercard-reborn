/**
 * Unit tests for author-mode Export.
 * Requirements: 7.1, 7.2
 */
// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';
import { sampleStack } from '../sample-stack';
import { saveStack } from '../../engine/index';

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

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  container.style.width = '512px';
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(<BrowseModeApp />);
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function exportButton(): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')).find(
    (b) => b.textContent === 'Export',
  );
}

describe('Export', () => {
  it('is not shown in browse mode', () => {
    expect(exportButton()).toBeUndefined();
  });

  it('downloads <stack name>.json containing saveStack(stack), then revokes the URL', async () => {
    click(container.querySelector('[data-testid="mode-toggle"]')!);

    const createUrl = vi.fn(() => 'blob:mock-url');
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createUrl, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeUrl, configurable: true, writable: true });

    let anchor: HTMLAnchorElement | undefined;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        anchor = this;
      });

    const btn = exportButton();
    expect(btn).toBeDefined();
    click(btn!);

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(anchor?.download).toBe(`${sampleStack.name}.json`);
    expect(anchor?.href).toBe('blob:mock-url');

    expect(createUrl).toHaveBeenCalledTimes(1);
    const blob = (createUrl.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.type).toBe('application/json');
    expect(await blob.text()).toBe(saveStack(sampleStack));

    expect(revokeUrl).toHaveBeenCalledWith('blob:mock-url');
  });
});
