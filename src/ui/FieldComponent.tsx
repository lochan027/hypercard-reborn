import type { Field, Stack } from '../engine/index';
import { getFieldText } from '../engine/index';
import { SELECTED_STYLE } from './ButtonComponent';
import { useObjectDrag } from './useObjectDrag';
import type { ObjectDragHandlers } from './useObjectDrag';
import './retro.css';

interface FieldComponentProps {
  field: Field;
  cardId: string;
  stack: Stack;
  onChange: (cardId: string, fieldId: string, text: string) => void;
  mode?: 'browse' | 'author';
  selected?: boolean;
  onSelect?: (id: string) => void;
  scale?: number;
  /** Author mode only: marks the object as hidden in the stack. */
  hidden?: boolean;
}

type Props = FieldComponentProps & ObjectDragHandlers;

function FieldComponent({
  field, cardId, stack, onChange, mode = 'browse', selected = false, onSelect, scale = 1, hidden = false,
  onObjectDrag, onObjectDragEnd, onObjectArrowMove,
}: Props): React.JSX.Element {
  const dragProps = useObjectDrag<HTMLTextAreaElement>({
    id: field.id, rect: field.rect, scale, enabled: mode === 'author', selected,
    onSelect, onObjectDrag, onObjectDragEnd, onObjectArrowMove,
  });
  const result = getFieldText(stack, cardId, field.id);
  const value = result.ok ? result.value : '';

  if (!result.ok) {
    console.warn(`FieldComponent: getFieldText failed for card="${cardId}" field="${field.id}": ${result.error}`);
  }

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    onChange(cardId, field.id, e.target.value);
  }

  const author = mode === 'author';

  function handleClick(e: React.MouseEvent<HTMLTextAreaElement>) {
    if (!author) return;
    e.stopPropagation();
    onSelect?.(field.id);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (author && dragProps.handleArrowKey(e)) return;
    if (author && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onSelect?.(field.id);
    }
  }

  const { x, y, w, h } = field.rect;

  const markHidden = hidden && author;

  const textareaEl = (
    <textarea
      className={markHidden ? 'hc-textarea hc-hidden-object' : 'hc-textarea'}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        zIndex: 1,
        ...(selected ? SELECTED_STYLE : {}),
        ...(author ? { touchAction: 'none' } : {}),
      }}
      value={value}
      readOnly={author}
      aria-label={markHidden ? `${field.name}, hidden` : field.name}
      onChange={handleChange}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerDown={dragProps.onPointerDown}
      onPointerMove={dragProps.onPointerMove}
      onPointerUp={dragProps.onPointerUp}
      onPointerCancel={dragProps.onPointerCancel}
    />
  );

  if (!markHidden) return textareaEl;

  return (
    <>
      {textareaEl}
      <span aria-hidden="true" className="hc-hidden-tag" style={{ position: 'absolute', left: x, top: y }}>
        hidden
      </span>
    </>
  );
}

export default FieldComponent;
