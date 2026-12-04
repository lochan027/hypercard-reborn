/**
 * Unit tests for author-mode Import.
 * Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.7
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
  act(() => {
    container
      .querySelector('[data-testid="mode-toggle"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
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

function importButton(): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')).find(
    (b) => b.textContent === 'Import',
  );
}

function fileInput(): HTMLInputElement {
  return container.querySelector<HTMLInputElement>('[data-testid="import-file-input"]')!;
}

function stackName(): string {
  return container.querySelector('[data-mode]')!.textContent ?? '';
}

async function chooseFile(content: string): Promise<void> {
  const input = fileInput();
  const file = new File([content], 'stack.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 50));
  });
}

const alertEl = (): Element | null => container.querySelector('[role="alert"]');

describe('Import', () => {
  it('shows an Import button only in author mode', () => {
    expect(importButton()).toBeDefined();
    click(container.querySelector('[data-testid="mode-toggle"]')!);
    expect(importButton()).toBeUndefined();
  });

  it('opens the file chooser when Import is activated', () => {
    const spy = vi.spyOn(fileInput(), 'click').mockImplementation(() => {});
    click(importButton()!);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('replaces the stack with a valid imported file and clears any error', async () => {
    await chooseFile('not json');
    expect(alertEl()).not.toBeNull();

    const imported = { ...sampleStack, name: 'Imported Stack Name' };
    await chooseFile(saveStack(imported));

    expect(alertEl()).toBeNull();
    expect(stackName()).toContain('Imported Stack Name');
  });

  it('shows the loadStack message for invalid JSON and keeps the stack', async () => {
    await chooseFile('{ nope');
    const el = alertEl();
    expect(el).not.toBeNull();
    expect(el!.textContent!.length).toBeGreaterThan('Dismiss'.length);
    expect(stackName()).toContain(sampleStack.name);
  });

  it('shows an error for JSON that is not a valid stack and keeps the stack', async () => {
    await chooseFile(JSON.stringify({ name: 'x', cards: [] }));
    expect(alertEl()).not.toBeNull();
    expect(stackName()).toContain(sampleStack.name);
  });

  it('shows a could-not-read message when the file read fails', async () => {
    class FailingReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      result: string | null = null;
      readAsText(): void {
        setTimeout(() => this.onerror?.(), 0);
      }
    }
    vi.stubGlobal('FileReader', FailingReader);
    try {
      await chooseFile('{}');
    } finally {
      vi.unstubAllGlobals();
    }
    expect(alertEl()!.textContent).toContain('Could not read the file.');
    expect(stackName()).toContain(sampleStack.name);
  });

  it('dismissing the error hides it and focuses the Import button', async () => {
    await chooseFile('garbage');
    const dismiss = Array.from(alertEl()!.querySelectorAll('button')).find(
      (b) => b.textContent === 'Dismiss',
    )!;
    expect(dismiss).toBeDefined();
    click(dismiss);
    expect(alertEl()).toBeNull();
    expect(document.activeElement).toBe(importButton());
  });
});
