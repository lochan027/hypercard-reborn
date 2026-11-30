/**
 * Accessibility unit tests for the author-mode UI.
 * Requirements: 9.3, 9.4, 9.5, 9.6
 */
// @vitest-environment jsdom
/// <reference types="node" />
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BrowseModeApp from '../BrowseModeApp';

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

afterEach(() => cleanup());

const INTERACTIVE = 'button, input, textarea, select, [tabindex]';

function interactiveElements(): HTMLElement[] {
  return Array.from(document.body.querySelectorAll<HTMLElement>(INTERACTIVE)).filter(
    (el) => !(el as HTMLButtonElement).disabled && !el.hidden && el.tabIndex >= 0,
  );
}

function roleOf(el: HTMLElement): string {
  const explicit = el.getAttribute('role');
  if (explicit) return explicit;
  return el.tagName === 'BUTTON' ? 'button' : 'textbox';
}

function enterAuthorMode(): void {
  fireEvent.click(screen.getByRole('switch', { name: 'Author mode' }));
}

/** Tabs through the document once and returns every element that received focus. */
async function tabThrough(): Promise<Set<Element>> {
  const user = userEvent.setup();
  const visited = new Set<Element>();
  const limit = interactiveElements().length + 5;
  for (let i = 0; i < limit; i++) {
    await user.tab();
    if (visited.has(document.activeElement!)) break;
    visited.add(document.activeElement!);
  }
  return visited;
}

function expectNamedAndTabbable(visited: Set<Element>): void {
  const elements = interactiveElements();
  expect(elements.length).toBeGreaterThan(0);
  for (const el of elements) {
    const named = screen.queryAllByRole(roleOf(el), { name: /\S/ });
    expect(named, `no accessible name: ${el.outerHTML.slice(0, 80)}`).toContain(el);
    expect(visited.has(el), `not reachable via Tab: ${el.outerHTML.slice(0, 80)}`).toBe(true);
  }
}

describe('author-mode accessibility', () => {
  it('toggle, toolbar, Export and Import buttons have names and are Tab-reachable', async () => {
    render(<BrowseModeApp />);
    enterAuthorMode();
    for (const name of [
      'Add Button', 'Add Field', 'Add Card', 'Delete Card', 'Export', 'Import',
    ]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(screen.getByRole('toolbar', { name: 'Author tools' })).toBeTruthy();
    expectNamedAndTabbable(await tabThrough());
  });

  it('Side Panel inputs for a selected button are named and Tab-reachable', async () => {
    render(<BrowseModeApp />);
    enterAuthorMode();
    fireEvent.click(screen.getByRole('button', { name: 'About' }));
    expect(screen.getByRole('textbox', { name: 'Name / Label' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Script' })).toBeTruthy();
    expectNamedAndTabbable(await tabThrough());
  });

  it('Side Panel text input for a selected field is named and Tab-reachable', async () => {
    render(<BrowseModeApp />);
    enterAuthorMode();
    fireEvent.click(screen.getByRole('textbox', { name: 'Body' }));
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Text' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Script' })).toBeTruthy();
    expectNamedAndTabbable(await tabThrough());
  });

  it('Script status uses role="status"', () => {
    render(<BrowseModeApp />);
    enterAuthorMode();
    fireEvent.click(screen.getByRole('button', { name: 'About' }));
    expect(screen.getByRole('status').textContent).toBe('Script OK');
  });

  it('import error uses role="alert" and its Dismiss button is named and Tab-reachable', async () => {
    render(<BrowseModeApp />);
    enterAuthorMode();
    const input = screen.getByLabelText('Import stack file') as HTMLInputElement;
    const file = new File(['not json'], 'bad.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    const alert = await waitFor(() => screen.getByRole('alert'));
    expect(alert.textContent).toMatch(/Could not import/);
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    expectNamedAndTabbable(await tabThrough());
  });
});

describe('retro.css focus conventions', () => {
  const css = readFileSync('src/ui/retro.css', 'utf8');

  it('buttons and text inputs draw a 2px black focus outline', () => {
    expect(css).toMatch(/\.hc-button:focus\s*\{[^}]*outline:\s*2px solid var\(--hc-black\)/);
    expect(css).toMatch(/\.hc-textarea:focus\s*\{[^}]*outline:\s*2px solid var\(--hc-black\)/);
  });

  it('menu bar buttons use a white 2px focus outline on the black bar', () => {
    expect(css).toMatch(/\.hc-menu-bar \.hc-button:focus\s*\{[^}]*outline:\s*2px solid var\(--hc-white\)/);
  });
});
