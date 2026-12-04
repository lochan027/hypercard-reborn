/**
 * Unit tests for SidePanel
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { SidePanel } from '../SidePanel';
import BrowseModeApp from '../BrowseModeApp';
import { sampleStack } from '../sample-stack';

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
const button = card.buttons[0];
const field = card.fields[0];
const noop = (): void => {};

function panel(selected: Parameters<typeof SidePanel>[0]['selected'], error: string | null = null) {
  return (
    <SidePanel
      stack={sampleStack}
      cardId={card.id}
      selected={selected}
      onRename={noop}
      onFieldText={noop}
      error={error}
    />
  );
}

function labelTexts(): string[] {
  return Array.from(container.querySelectorAll('label')).map((l) => l.firstChild?.textContent ?? '');
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function canvasButtonTexts(): string[] {
  return Array.from(container.querySelectorAll('button[aria-pressed]')).map((b) => b.textContent ?? '');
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

describe('SidePanel — presentation', () => {
  it('shows "Nothing selected" when nothing is selected', () => {
    mount(panel(null));
    expect(container.textContent).toContain('Nothing selected');
    expect(container.querySelector('input')).toBeNull();
  });

  it('labels the name input "Name / Label" for a button and shows no text area', () => {
    mount(panel({ kind: 'button', button }));
    expect(labelTexts()).toEqual(['Name / Label', 'Persona', 'X', 'Y', 'Width', 'Height']);
    // Only the Script editor textarea is present; no field "Text" textarea.
    const areas = Array.from(container.querySelectorAll('textarea'));
    expect(areas.map((a) => a.getAttribute('aria-label'))).toEqual(['Script']);
    expect(container.querySelector('input')!.value).toBe(button.name);
  });

  it('labels the name input "Name" and adds a "Text" textarea for a field', () => {
    mount(panel({ kind: 'field', field }));
    expect(labelTexts()).toEqual(['Name', 'Text', 'X', 'Y', 'Width', 'Height']);
    expect(container.querySelector('textarea')!.value).toBe(field.text);
  });

  it('renders the error in a role="alert" element only when error is set', () => {
    mount(panel({ kind: 'button', button }, 'Name must not be empty'));
    expect(container.querySelector('[role="alert"]')!.textContent).toBe('Name must not be empty');
    act(() => root.render(panel({ kind: 'button', button })));
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('calls onRename and onFieldText with the typed values', () => {
    const onRename = vi.fn();
    const onFieldText = vi.fn();
    mount(
      <SidePanel
        stack={sampleStack}
        cardId={card.id}
        selected={{ kind: 'field', field }}
        onRename={onRename}
        onFieldText={onFieldText}
        error={null}
      />,
    );
    setValue(container.querySelector('input')!, 'X');
    setValue(container.querySelector('textarea')!, 'Y');
    expect(onRename).toHaveBeenCalledWith('X');
    expect(onFieldText).toHaveBeenCalledWith('Y');
  });
});

describe('SidePanel — wired in BrowseModeApp', () => {
  it('is not shown in browse mode', () => {
    mount(<BrowseModeApp />);
    expect(container.querySelector('.hc-side-panel')).toBeNull();
  });

  it('shows "Nothing selected" in author mode before selecting', () => {
    mount(<BrowseModeApp />);
    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="mode-toggle"]')!.click();
    });
    expect(container.textContent).toContain('Nothing selected');
  });

  it('renaming a button updates the stack', () => {
    enterAuthorAndSelect(button.name);
    setValue(container.querySelector<HTMLInputElement>('.hc-side-panel input')!, 'Renamed');
    expect(canvasButtonTexts()).toContain('Renamed');
    expect(canvasButtonTexts()).not.toContain(button.name);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('editing field text updates the stack', () => {
    enterAuthorAndSelect(field.text);
    setValue(container.querySelector<HTMLTextAreaElement>('.hc-side-panel textarea')!, 'New text');
    const canvasField = container.querySelector<HTMLTextAreaElement>('textarea:not(.hc-side-panel-input)')!;
    expect(canvasField.value).toBe('New text');
  });

  it('an empty name shows an error and leaves the stack unchanged', () => {
    enterAuthorAndSelect(button.name);
    setValue(container.querySelector<HTMLInputElement>('.hc-side-panel input')!, '   ');
    expect(container.querySelector('[role="alert"]')!.textContent).toBe('Name must not be empty');
    expect(canvasButtonTexts()).toContain(button.name);
    expect(container.querySelector<HTMLInputElement>('.hc-side-panel input')!.value).toBe(button.name);
  });
});
