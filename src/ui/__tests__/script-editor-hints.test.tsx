// @vitest-environment jsdom
/** Beginner hints under the script editor. */
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useState } from 'react';
import { ScriptEditor, scriptHint, EMPTY_SCRIPT_HINT } from '../ScriptEditor';

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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

function Harness({ initial, kind }: { initial: string; kind?: 'button' | 'field' }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return <ScriptEditor value={value} onChange={setValue} objectKind={kind} />;
}
const mount = (initial: string, kind?: 'button' | 'field') =>
  act(() => root.render(<Harness initial={initial} kind={kind} />));
const hint = () => container.querySelector<HTMLElement>('[data-testid="script-hint"]');
const textarea = () => container.querySelector('textarea')!;
const status = () => container.querySelector<HTMLElement>('[role="status"]')!;
function type(value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(textarea(), value);
    textarea().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('scriptHint', () => {
  it('suggests on mouseUp / go next card / end mouseUp for an empty or blank script', () => {
    for (const src of ['', '   ', '\n\n']) expect(scriptHint(src)).toBe(EMPTY_SCRIPT_HINT);
    expect(EMPTY_SCRIPT_HINT).toContain('on mouseUp\n  go next card\nend mouseUp');
  });

  it('treats a script with only comments as empty', () => {
    expect(scriptHint('-- todo')).toBe(EMPTY_SCRIPT_HINT);
  });

  it('flags handlers that are not mouseUp, naming them', () => {
    const h = scriptHint('on click\n  go next card\nend click');
    expect(h).toContain('"on click"');
    expect(h).toContain('only "on mouseUp"');
    expect(scriptHint('on a\nend a\non b\nend b')).toContain('"on a", "on b"');
  });

  it('flags mouseup spelled with the wrong case', () => {
    expect(scriptHint('on mouseup\n  go next card\nend mouseup')).toMatch(/capital U.*"on mouseup"/);
  });

  it('gives no hint when mouseUp is defined, alongside other handlers or not', () => {
    expect(scriptHint('on mouseUp\n  go next card\nend mouseUp')).toBeNull();
    expect(scriptHint('on click\nend click\non mouseUp\nend mouseUp')).toBeNull();
  });

  it('gives no hint for a script with a syntax error (the status line covers it)', () => {
    expect(scriptHint('on click\n  put "x\nend click')).toBeNull();
    expect(scriptHint('on click\n  go somewhere\nend click')).toBeNull();
  });

  it('gives no click hints for field scripts', () => {
    expect(scriptHint('', 'field')).toBeNull();
    expect(scriptHint('on click\nend click', 'field')).toBeNull();
  });
});

describe('ScriptEditor hint display', () => {
  it('shows the empty-script hint, linked to the textarea, and keeps "Script OK"', () => {
    mount('');
    expect(hint()?.textContent).toContain('on mouseUp');
    expect(hint()?.textContent).toContain('go next card');
    expect(textarea().getAttribute('aria-describedby')).toBe(hint()!.id);
    expect(status().textContent).toBe('Script OK');
  });

  it('switches to the "on click" hint and clears once mouseUp is written', () => {
    mount('');
    type('on click\n  go next card\nend click');
    expect(hint()?.textContent).toContain('"on click"');
    type('on mouseUp\n  go next card\nend mouseUp');
    expect(hint()).toBeNull();
    expect(textarea().hasAttribute('aria-describedby')).toBe(false);
  });

  it('shows no hint in a field script editor', () => {
    mount('', 'field');
    expect(hint()).toBeNull();
  });
});

describe('SidePanel passes the object kind to the script editor', () => {
  const button = { id: 'b', name: 'B', style: 'default' as const, rect: { x: 0, y: 0, w: 80, h: 24 } };
  const field = { id: 'f', name: 'F', rect: { x: 0, y: 40, w: 80, h: 24 }, text: '' };
  const stack = {
    id: 's', name: 'S', backgrounds: [{ id: 'bg', name: 'bg', fields: [] }],
    cards: [{ id: 'c', name: 'C', backgroundId: 'bg', buttons: [button], fields: [field] }],
    currentCardIndex: 0,
    metadata: { createdAt: '2025-01-01T00:00:00.000Z', modifiedAt: '2025-01-01T00:00:00.000Z' },
  };
  const noop = (): void => {};

  it('shows the hint for a button without a script and not for a field', async () => {
    const { SidePanel } = await import('../SidePanel');
    act(() =>
      root.render(
        <SidePanel stack={stack} cardId="c" selected={{ kind: 'button', button }} onRename={noop} onFieldText={noop} error={null} />,
      ),
    );
    expect(hint()?.textContent).toContain('no script yet');
    act(() =>
      root.render(
        <SidePanel stack={stack} cardId="c" selected={{ kind: 'field', field }} onRename={noop} onFieldText={noop} error={null} />,
      ),
    );
    expect(hint()).toBeNull();
  });
});
