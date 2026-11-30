/**
 * Unit tests for ButtonComponent
 * Requirements: 4.4, 4.5
 *
 * Tests:
 * - onClick fires with correct cardId and button.id on click event
 * - onClick fires on Enter key press (keyboard accessibility)
 */

// @vitest-environment happy-dom

import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import type { Button } from '../../engine/index';
import ButtonComponent from '../ButtonComponent';

// Tell React that this environment supports act() — suppresses the dev warning.
beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeButton(overrides?: Partial<Button>): Button {
  return {
    id: 'btn-1',
    name: 'My Button',
    rect: { x: 10, y: 20, w: 100, h: 30 },
    style: 'default',
    ...overrides,
  };
}

/** Renders a ButtonComponent into a fresh container and returns both. */
function render(element: React.ReactElement): { container: HTMLElement; root: ReturnType<typeof createRoot> } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return { container, root };
}

afterEach(() => {
  // Clean up all containers added during the test.
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ButtonComponent — onClick callback', () => {
  it('calls onClick with the correct cardId and button.id when clicked', () => {
    const onClick = vi.fn();
    const button = makeButton({ id: 'btn-42', name: 'Go' });
    const cardId = 'card-7';

    const { container } = render(
      <ButtonComponent button={button} cardId={cardId} onClick={onClick} />,
    );

    const btnEl = container.querySelector('button');
    expect(btnEl).not.toBeNull();

    act(() => {
      btnEl!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onClick).toHaveBeenCalledOnce();
    expect(onClick).toHaveBeenCalledWith(cardId, button.id);
  });

  it('calls onClick with correct arguments for a different button and card', () => {
    const onClick = vi.fn();
    const button = makeButton({ id: 'btn-99', name: 'Next Card' });
    const cardId = 'card-3';

    const { container } = render(
      <ButtonComponent button={button} cardId={cardId} onClick={onClick} />,
    );

    const btnEl = container.querySelector('button');
    act(() => {
      btnEl!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onClick).toHaveBeenCalledWith('card-3', 'btn-99');
  });
});

describe('ButtonComponent — keyboard accessibility (Enter key)', () => {
  it('calls onClick when the Enter key is pressed on the button', () => {
    const onClick = vi.fn();
    const button = makeButton({ id: 'btn-10', name: 'Submit' });
    const cardId = 'card-1';

    const { container } = render(
      <ButtonComponent button={button} cardId={cardId} onClick={onClick} />,
    );

    const btnEl = container.querySelector('button');
    expect(btnEl).not.toBeNull();

    act(() => {
      btnEl!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    expect(onClick).toHaveBeenCalledOnce();
    expect(onClick).toHaveBeenCalledWith(cardId, button.id);
  });

  it('does NOT call onClick when a key other than Enter is pressed', () => {
    const onClick = vi.fn();
    const button = makeButton();
    const cardId = 'card-1';

    const { container } = render(
      <ButtonComponent button={button} cardId={cardId} onClick={onClick} />,
    );

    const btnEl = container.querySelector('button');
    act(() => {
      btnEl!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Space', bubbles: true }));
      btnEl!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      btnEl!.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    });

    expect(onClick).not.toHaveBeenCalled();
  });
});
