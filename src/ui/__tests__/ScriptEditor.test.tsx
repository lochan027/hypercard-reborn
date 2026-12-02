// @vitest-environment jsdom
/**
 * Unit tests for ScriptEditor
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useState } from 'react';
import { ScriptEditor } from '../ScriptEditor';

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function Harness({ initial }: { initial: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return <ScriptEditor value={value} onChange={setValue} />;
}

function mount(initial: string): void {
  act(() => root.render(<Harness initial={initial} />));
}

const textarea = (): HTMLTextAreaElement => container.querySelector('textarea')!;
const gutter = (): HTMLElement => container.querySelector<HTMLElement>('[data-testid="script-gutter"]')!;
const status = (): HTMLElement => container.querySelector<HTMLElement>('[role="status"]')!;

function type(value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(textarea(), value);
    textarea().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const VALID = 'on mouseUp\nanswer "Hi"\nend mouseUp';

describe('ScriptEditor', () => {
  it('has the accessible name "Script"', () => {
    mount('');
    expect(textarea().getAttribute('aria-label')).toBe('Script');
  });

  it('renders one gutter line number per script line', () => {
    mount(VALID);
    const lines = Array.from(gutter().children).map((c) => c.textContent);
    expect(lines).toEqual(['1', '2', '3']);
    type('a\nb\nc\nd\ne');
    expect(gutter().children.length).toBe(5);
  });

  it('shows "Script OK" for a valid script', () => {
    mount(VALID);
    expect(status().textContent).toBe('Script OK');
  });

  it('shows "Script OK" for an empty script', () => {
    mount('');
    expect(status().textContent).toBe('Script OK');
    expect(gutter().children.length).toBe(1);
  });

  it('shows the tokenizer error message and line', () => {
    mount('');
    type('on foo\nput "abc\nend foo');
    expect(status().textContent).toBe('Unterminated string literal (line 2)');
  });

  it('shows the parser error message and line', () => {
    mount('');
    type('on foo\nbogus\nend foo');
    expect(status().textContent).toMatch(/^I didn't understand 'bogus'.* \(line 2\)$/);
  });

  it('updates the status live as the text changes', () => {
    mount(VALID);
    type('on foo\nbogus\nend foo');
    expect(status().textContent).not.toBe('Script OK');
    type(VALID);
    expect(status().textContent).toBe('Script OK');
  });

  it('keeps the gutter scrollTop in sync with the textarea', () => {
    mount(VALID);
    textarea().scrollTop = 42;
    act(() => {
      textarea().dispatchEvent(new Event('scroll', { bubbles: true }));
    });
    expect(gutter().scrollTop).toBe(42);
  });
});
