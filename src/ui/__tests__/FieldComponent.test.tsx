/**
 * Unit tests for FieldComponent
 * Requirements: 5.3, 5.4
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import type { Stack, Field } from '../../engine/index';
import FieldComponent from '../FieldComponent';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeStack(fieldText: string): Stack {
  return {
    id: 'stack-1',
    name: 'Test Stack',
    backgrounds: [{ id: 'bg-1', name: 'Background', fields: [] }],
    cards: [
      {
        id: 'card-1',
        name: 'Card One',
        backgroundId: 'bg-1',
        buttons: [],
        fields: [
          {
            id: 'fld-1',
            name: 'My Field',
            rect: { x: 10, y: 20, w: 200, h: 50 },
            text: fieldText,
          },
        ],
      },
    ],
    currentCardIndex: 0,
    metadata: {
      createdAt: '2024-01-01T00:00:00.000Z',
      modifiedAt: '2024-01-01T00:00:00.000Z',
    },
  };
}

const validField: Field = {
  id: 'fld-1',
  name: 'My Field',
  rect: { x: 10, y: 20, w: 200, h: 50 },
  text: 'initial text',
};

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

let container: HTMLDivElement;

afterEach(() => {
  if (container && document.body.contains(container)) {
    document.body.removeChild(container);
  }
});

function renderField(
  field: Field,
  cardId: string,
  stack: Stack,
  onChange: (cardId: string, fieldId: string, text: string) => void,
) {
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <FieldComponent field={field} cardId={cardId} stack={stack} onChange={onChange} />,
    );
  });
  return container;
}

// ---------------------------------------------------------------------------
// Tests: onChange fires with correct ids and new value (Requirement 5.3)
// ---------------------------------------------------------------------------

describe('FieldComponent — onChange callback', () => {
  it('calls onChange with the correct cardId, fieldId and new value when the textarea changes', () => {
    const onChange = vi.fn();
    const stack = makeStack('hello');

    renderField(validField, 'card-1', stack, onChange);

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();

    act(() => {
      // Set the DOM value then fire the native `input` event, which React maps
      // to its synthetic onChange for <textarea>.
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        textarea,
        'new text',
      );
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith('card-1', 'fld-1', 'new text');
  });

  it('passes the cardId and fieldId through unchanged when the textarea value is empty', () => {
    const onChange = vi.fn();
    const stack = makeStack('some text');

    renderField(validField, 'card-1', stack, onChange);

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        textarea,
        '',
      );
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(onChange).toHaveBeenCalledWith('card-1', 'fld-1', '');
  });
});

// ---------------------------------------------------------------------------
// Tests: fallback to '' when getFieldText returns err (Requirement 5.4)
// ---------------------------------------------------------------------------

describe('FieldComponent — err fallback', () => {
  it('renders textarea with value "" when cardId does not match anything in the stack', () => {
    const onChange = vi.fn();
    const stack = makeStack('some text');

    // Pass a cardId that does not exist — getFieldText will return err
    renderField(validField, 'non-existent-card', stack, onChange);

    const textarea = container.querySelector('textarea');
    expect(textarea).not.toBeNull();
    expect((textarea as HTMLTextAreaElement).value).toBe('');
  });

  it('renders textarea with value "" when fieldId does not match anything in the stack', () => {
    const onChange = vi.fn();
    const stack = makeStack('some text');

    const unknownField: Field = {
      id: 'non-existent-field',
      name: 'Ghost Field',
      rect: { x: 0, y: 0, w: 100, h: 30 },
      text: '',
    };

    renderField(unknownField, 'card-1', stack, onChange);

    const textarea = container.querySelector('textarea');
    expect(textarea).not.toBeNull();
    expect((textarea as HTMLTextAreaElement).value).toBe('');
  });

  it('renders textarea with the actual field text when ids are valid', () => {
    const onChange = vi.fn();
    const stack = makeStack('expected text');

    renderField(validField, 'card-1', stack, onChange);

    const textarea = container.querySelector('textarea');
    expect((textarea as HTMLTextAreaElement).value).toBe('expected text');
  });
});
