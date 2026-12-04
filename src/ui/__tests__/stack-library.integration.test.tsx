/**
 * Integration tests for the stack library wiring in BrowseModeApp.
 * Requirements: 1.2, 1.4, 1.5, 2.2, 2.3, 2.4, 4.1, 4.2, 4.3, 4.5
 */

// @vitest-environment jsdom

import { describe, it, expect, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';
import { createBlankStack } from '../../engine/index';
import { saveToStorage, loadFromStorage, STORAGE_KEY } from '../stack-storage';
import { defaultStack, stackRegistry } from '../stacks/registry';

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

function mount(): void {
  container = document.createElement('div');
  container.style.width = '512px';
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(<BrowseModeApp />);
  });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function click(el: Element): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function buttonByText(text: string): HTMLButtonElement {
  const btn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => b.textContent?.trim() === text,
  );
  expect(btn, `Expected a button "${text}"`).toBeDefined();
  return btn!;
}

function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

function menuStackName(): string {
  return container.querySelector('.hc-menu-bar span')!.textContent ?? '';
}

async function pressEscape(): Promise<void> {
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
  });
}

/** Switch to author mode and add a button: marks the stack Dirty. */
async function makeEdit(): Promise<void> {
  await click(container.querySelector('[data-testid="mode-toggle"]')!);
  await click(buttonByText('Add Button'));
}

function saveSaved(name = 'Saved Stack') {
  const saved = { ...createBlankStack(), name };
  expect(saveToStorage(saved)).toBe(true);
  return saved;
}

describe('restore prompt', () => {
  it('is not shown when storage is empty (4.5)', () => {
    mount();
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(defaultStack.name);
  });

  it('is not shown for corrupt storage', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    mount();
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(defaultStack.name);
  });

  it('is shown for a valid saved stack and does not overwrite it before answering (4.1, 3.5)', async () => {
    vi.useFakeTimers();
    const saved = saveSaved();
    const before = localStorage.getItem(STORAGE_KEY);
    mount();
    expect(dialog()).not.toBeNull();
    expect(buttonByText('Restore')).toBeDefined();
    expect(buttonByText('Start fresh')).toBeDefined();
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
    expect(saved.name).toBe('Saved Stack');
  });

  it('Restore loads the saved stack (4.2)', async () => {
    saveSaved();
    mount();
    await click(buttonByText('Restore'));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe('Saved Stack');
  });

  it('Start fresh keeps the default and clears storage (4.3)', async () => {
    saveSaved();
    mount();
    await click(buttonByText('Start fresh'));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(defaultStack.name);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('Escape acts as Start fresh', async () => {
    saveSaved();
    mount();
    await pressEscape();
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(defaultStack.name);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('restored stack is not Dirty, so New Stack needs no confirmation (4.2)', async () => {
    saveSaved();
    mount();
    await click(buttonByText('Restore'));
    await click(buttonByText('New Stack'));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe('Untitled');
  });
});

describe('Open Stack', () => {
  it('lists one button per registry entry (1.2)', async () => {
    mount();
    await click(buttonByText('Open Stack...'));
    expect(dialog()).not.toBeNull();
    for (const entry of stackRegistry) {
      expect(buttonByText(entry.name)).toBeDefined();
    }
  });

  it('loads the chosen stack when clean and closes the dialog (1.4)', async () => {
    mount();
    await click(buttonByText('New Stack'));
    expect(menuStackName()).toBe('Untitled');
    await click(buttonByText('Open Stack...'));
    await click(buttonByText(stackRegistry[0].name));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(stackRegistry[0].name);
    expect(container.textContent).toContain(`Card ${stackRegistry[0].stack.currentCardIndex + 1} of`);
  });

  it('Escape closes the list and returns focus to the opener', async () => {
    mount();
    const opener = buttonByText('Open Stack...');
    opener.focus();
    await click(opener);
    await pressEscape();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('asks for confirmation when Dirty; Cancel leaves the stack unchanged (1.5)', async () => {
    mount();
    await makeEdit();
    const editedButtons = container.querySelectorAll('button').length;
    await click(buttonByText('Open Stack...'));
    await click(buttonByText(stackRegistry[0].name));
    expect(dialog()?.textContent).toContain('unsaved changes');
    await click(buttonByText('Cancel'));
    expect(dialog()).toBeNull();
    expect(container.querySelectorAll('button').length).toBe(editedButtons);
  });

  it('Continue after confirmation loads the entry and clears Dirty (1.4, 1.5)', async () => {
    mount();
    await makeEdit();
    await click(buttonByText('New Stack')); // confirm-new
    await click(buttonByText('Cancel'));
    await click(buttonByText('Open Stack...'));
    await click(buttonByText(stackRegistry[0].name));
    await click(buttonByText('Continue'));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(stackRegistry[0].name);
    // Dirty was cleared: New Stack now needs no confirmation.
    await click(buttonByText('New Stack'));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe('Untitled');
  });
});

describe('New Stack', () => {
  it('replaces the stack with a blank one when clean (2.2)', async () => {
    mount();
    await click(buttonByText('New Stack'));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe('Untitled');
    expect(container.textContent).toContain('Card 1 of 1');
  });

  it('asks for confirmation when Dirty (2.3) and Continue replaces the stack', async () => {
    mount();
    await makeEdit();
    await click(buttonByText('New Stack'));
    expect(dialog()?.textContent).toContain('unsaved changes');
    expect(menuStackName()).toBe(defaultStack.name);
    await click(buttonByText('Continue'));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe('Untitled');
  });

  it('Cancel keeps the current stack and returns focus (2.4)', async () => {
    mount();
    await makeEdit();
    const opener = buttonByText('New Stack');
    opener.focus();
    await click(opener);
    await click(buttonByText('Cancel'));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(defaultStack.name);
    expect(document.activeElement).toBe(opener);
  });

  it('Escape in the confirm dialog cancels', async () => {
    mount();
    await makeEdit();
    await click(buttonByText('New Stack'));
    await pressEscape();
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(defaultStack.name);
  });
});

describe('autosave', () => {
  it('writes the edited stack once after the debounce', async () => {
    vi.useFakeTimers();
    mount();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    await makeEdit();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    const saved = loadFromStorage();
    expect(saved).not.toBeNull();
    expect(saved!.cards[saved!.currentCardIndex].buttons.length).toBe(
      defaultStack.cards[defaultStack.currentCardIndex].buttons.length + 1,
    );
  });

  it('saves a new stack after Start fresh', async () => {
    vi.useFakeTimers();
    saveSaved();
    mount();
    await click(buttonByText('Start fresh'));
    await click(buttonByText('New Stack'));
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(loadFromStorage()?.name).toBe('Untitled');
  });
});
