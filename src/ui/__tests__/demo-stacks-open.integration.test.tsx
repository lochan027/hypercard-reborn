/**
 * Integration tests for opening each registered stack (including the Demo_Stacks)
 * from the "Open Stack..." menu.
 * Requirements: 1.6, 1.7, 1.8, 7.4
 */

// @vitest-environment jsdom

import { describe, it, expect, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BrowseModeApp from '../BrowseModeApp';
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
  vi.restoreAllMocks();
});

async function click(el: Element): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function buttonByText(text: string, scope: ParentNode = document): HTMLButtonElement {
  const btn = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(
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

/** Switch to author mode and add a button: marks the stack Dirty. */
async function makeEdit(): Promise<void> {
  await click(container.querySelector('[data-testid="mode-toggle"]')!);
  await click(buttonByText('Add Button'));
}

function expectFirstCardShown(entry: (typeof stackRegistry)[number]): void {
  const stack = entry.stack;
  expect(container.textContent).toContain(`Card ${stack.currentCardIndex + 1} of ${stack.cards.length}`);
  for (const b of stack.cards[stack.currentCardIndex].buttons) {
    expect(buttonByText(b.name, container)).toBeDefined();
  }
}

describe('Open Stack dialog lists the registry (1.6)', () => {
  it('shows one button per registry entry, in order, followed by Cancel', async () => {
    mount();
    await click(buttonByText('Open Stack...'));
    const dlg = dialog();
    expect(dlg).not.toBeNull();
    const labels = Array.from(dlg!.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(labels).toEqual([...stackRegistry.map((e) => e.name), 'Cancel']);
  });
});

describe.each(stackRegistry.map((e) => [e.id, e] as const))('opening "%s"', (_id, entry) => {
  it('replaces the stack, shows its first card, shows the name, closes the dialog (1.7, 7.4)', async () => {
    mount();
    // Start from a different stack so a no-op would be detected.
    await click(buttonByText('New Stack'));
    expect(menuStackName()).toBe('Untitled');
    await click(buttonByText('Open Stack...'));
    await click(buttonByText(entry.name, dialog()!));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(entry.name);
    expectFirstCardShown(entry);
  });

  it('asks for confirmation when Dirty and loads only after Continue (1.8)', async () => {
    mount();
    await click(buttonByText('New Stack'));
    await makeEdit();
    await click(buttonByText('Open Stack...'));
    await click(buttonByText(entry.name, dialog()!));

    // Confirmation shown; nothing loaded yet.
    expect(dialog()?.textContent).toContain('unsaved changes');
    expect(menuStackName()).toBe('Untitled');

    await click(buttonByText('Continue', dialog()!));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(entry.name);
    expectFirstCardShown(entry);
  });
});

describe('Dirty confirmation for the default stack (1.8)', () => {
  it('Cancel leaves the current stack in place', async () => {
    mount();
    await makeEdit();
    const target = stackRegistry.find((e) => e.name !== defaultStack.name)!;
    await click(buttonByText('Open Stack...'));
    await click(buttonByText(target.name, dialog()!));
    await click(buttonByText('Cancel', dialog()!));
    expect(dialog()).toBeNull();
    expect(menuStackName()).toBe(defaultStack.name);
  });
});
