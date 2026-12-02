/**
 * Unit tests for LibraryDialogs
 * Requirements: 4.4, 6.2, 6.3
 */

// @vitest-environment happy-dom

import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import userEvent from '@testing-library/user-event';
import { RestorePrompt, OpenStackDialog, ConfirmDialog } from '../LibraryDialogs';
import { stackRegistry } from '../stacks/registry';

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  document.body.innerHTML = '';
});

function render(element: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(element));
  cleanups.push(() => act(() => root.unmount()));
  return container;
}

function buttons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button'));
}
function byName(name: string): HTMLButtonElement {
  const b = buttons().find((x) => x.textContent === name);
  if (!b) throw new Error(`no button ${name}`);
  return b;
}

function expectDialogSemantics(): HTMLElement {
  const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
  expect(dialog).not.toBeNull();
  expect(dialog.getAttribute('aria-modal')).toBe('true');
  const labelId = dialog.getAttribute('aria-labelledby');
  expect(labelId).toBeTruthy();
  expect(document.getElementById(labelId!)?.textContent).toBeTruthy();
  return dialog;
}

describe('RestorePrompt', () => {
  it('has dialog semantics, labelled buttons, and focuses the first button', () => {
    render(<RestorePrompt onRestore={vi.fn()} onStartFresh={vi.fn()} />);
    expectDialogSemantics();
    expect(buttons().map((b) => b.textContent)).toEqual(['Restore', 'Start fresh']);
    expect(document.activeElement).toBe(byName('Restore'));
  });

  it('activates Restore with the keyboard and calls onClose', async () => {
    const user = userEvent.setup();
    const onRestore = vi.fn();
    const onStartFresh = vi.fn();
    const onClose = vi.fn();
    render(<RestorePrompt onRestore={onRestore} onStartFresh={onStartFresh} onClose={onClose} />);
    await user.keyboard('{Enter}');
    expect(onRestore).toHaveBeenCalledTimes(1);
    expect(onStartFresh).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('treats Escape as Start fresh', async () => {
    const user = userEvent.setup();
    const onRestore = vi.fn();
    const onStartFresh = vi.fn();
    const onClose = vi.fn();
    render(<RestorePrompt onRestore={onRestore} onStartFresh={onStartFresh} onClose={onClose} />);
    await user.keyboard('{Escape}');
    expect(onStartFresh).toHaveBeenCalledTimes(1);
    expect(onRestore).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps Tab focus inside the dialog', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button>outside</button>
        <RestorePrompt onRestore={vi.fn()} onStartFresh={vi.fn()} />
      </div>,
    );
    await user.tab();
    expect(document.activeElement).toBe(byName('Start fresh'));
    await user.tab();
    expect(document.activeElement).toBe(byName('Restore'));
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(byName('Start fresh'));
  });
});

describe('OpenStackDialog', () => {
  it('has dialog semantics and one button per registry entry plus Cancel', () => {
    render(<OpenStackDialog onSelect={vi.fn()} onCancel={vi.fn()} />);
    expectDialogSemantics();
    expect(buttons().map((b) => b.textContent)).toEqual([...stackRegistry.map((e) => e.name), 'Cancel']);
    expect(document.activeElement).toBe(buttons()[0]);
  });

  it('selects an entry via keyboard', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(<OpenStackDialog onSelect={onSelect} onCancel={vi.fn()} onClose={onClose} />);
    await user.keyboard(' ');
    expect(onSelect).toHaveBeenCalledWith(stackRegistry[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape and on Cancel', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onClose = vi.fn();
    render(<OpenStackDialog onSelect={vi.fn()} onCancel={onCancel} onClose={onClose} />);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.click(byName('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('ConfirmDialog', () => {
  it('shows the message, is described by it, and focuses Continue', () => {
    render(<ConfirmDialog message="Discard changes?" onContinue={vi.fn()} onCancel={vi.fn()} />);
    const dialog = expectDialogSemantics();
    const descId = dialog.getAttribute('aria-describedby');
    expect(document.getElementById(descId!)?.textContent).toBe('Discard changes?');
    expect(buttons().map((b) => b.textContent)).toEqual(['Continue', 'Cancel']);
    expect(document.activeElement).toBe(byName('Continue'));
  });

  it('Continue calls onContinue; Escape cancels', async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    const onCancel = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog message="m" onContinue={onContinue} onCancel={onCancel} onClose={onClose} />);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('wraps Tab from the last button to the first', async () => {
    const user = userEvent.setup();
    render(<ConfirmDialog message="m" onContinue={vi.fn()} onCancel={vi.fn()} />);
    await user.tab();
    expect(document.activeElement).toBe(byName('Cancel'));
    await user.tab();
    expect(document.activeElement).toBe(byName('Continue'));
  });
});
