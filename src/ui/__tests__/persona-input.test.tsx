/**
 * Unit tests for the Persona input in SidePanel / BrowseModeApp.
 * Requirements: 8.4, 8.5, 8.6, 8.7
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { SidePanel } from '../SidePanel';
import BrowseModeApp from '../BrowseModeApp';
import { sampleStack } from '../sample-stack';
import { MAX_PERSONA_LENGTH } from '../../engine/index';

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

function mount(el: React.JSX.Element): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(el);
  });
}

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.innerHTML = '';
});

const card = sampleStack.cards[0];
const button = { ...card.buttons[0], persona: 'a pirate' };
const field = card.fields[0];
const noop = (): void => {};

function panel(
  selected: Parameters<typeof SidePanel>[0]['selected'],
  onPersona: (p: string) => void = noop,
  error: string | null = null,
) {
  return (
    <SidePanel
      stack={sampleStack}
      cardId={card.id}
      selected={selected}
      onRename={noop}
      onFieldText={noop}
      onPersona={onPersona}
      error={error}
    />
  );
}

function personaInput(): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>('input[aria-label="Persona"]');
}

function setValue(el: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function enterAuthorAndSelect(name: string): void {
  mount(<BrowseModeApp />);
  act(() => {
    container.querySelector<HTMLButtonElement>('[data-testid="mode-toggle"]')!.click();
  });
  const target = Array.from(container.querySelectorAll<HTMLElement>('button, textarea')).find(
    (el) => el.textContent === name || (el as HTMLTextAreaElement).value === name,
  );
  act(() => {
    target!.click();
  });
}

describe('Persona input — presentation (8.4)', () => {
  it('is shown with the current persona for a selected button', () => {
    mount(panel({ kind: 'button', button }));
    expect(personaInput()).not.toBeNull();
    expect(personaInput()!.value).toBe('a pirate');
  });

  it('is empty when the button has no persona', () => {
    mount(panel({ kind: 'button', button: card.buttons[1] }));
    expect(personaInput()!.value).toBe('');
  });

  it('is absent for a selected field', () => {
    mount(panel({ kind: 'field', field }));
    expect(personaInput()).toBeNull();
  });
});

describe('Persona input — editing (8.5)', () => {
  it('calls onPersona with the typed value', () => {
    const onPersona = vi.fn();
    mount(panel({ kind: 'button', button }, onPersona));
    setValue(personaInput()!, 'a poet');
    expect(onPersona).toHaveBeenCalledWith('a poet');
  });

  it('updates the stack through BrowseModeApp in author mode', () => {
    enterAuthorAndSelect('About');
    expect(personaInput()!.value).toBe('');
    setValue(personaInput()!, 'a pirate');
    expect(personaInput()!.value).toBe('a pirate');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('Persona input — over-length value (8.6, 8.7)', () => {
  it('shows a panel error and leaves the stack unchanged', () => {
    enterAuthorAndSelect('About');
    setValue(personaInput()!, 'a pirate');

    setValue(personaInput()!, 'x'.repeat(MAX_PERSONA_LENGTH + 1));
    const alert = container.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert!.textContent).toContain(String(MAX_PERSONA_LENGTH));
    // Controlled input reverts to the stored (unchanged) persona.
    expect(personaInput()!.value).toBe('a pirate');
  });

  it('clears the error after a valid edit', () => {
    enterAuthorAndSelect('About');
    setValue(personaInput()!, 'x'.repeat(MAX_PERSONA_LENGTH + 1));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    setValue(personaInput()!, 'ok');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(personaInput()!.value).toBe('ok');
  });
});
