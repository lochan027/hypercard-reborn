import type { Button } from '../engine/index';
import { useObjectDrag } from './useObjectDrag';
import type { ObjectDragHandlers } from './useObjectDrag';
import './retro.css';

interface ButtonComponentProps {
  button: Button;
  cardId: string;
  onClick: (cardId: string, buttonId: string) => void;
  mode?: 'browse' | 'author';
  selected?: boolean;
  onSelect?: (id: string) => void;
  scale?: number;
  pending?: boolean;
  /** Author mode only: marks the object as hidden in the stack. */
  hidden?: boolean;
}

type Props = ButtonComponentProps & ObjectDragHandlers;

/** 2px black outline with a white halo so it stays visible on white and black. */
export const SELECTED_STYLE = {
  outline: '2px solid #000000',
  outlineOffset: 2,
  boxShadow: '0 0 0 2px #FFFFFF',
  zIndex: 3,
} as const;

function ButtonComponent({
  button, cardId, onClick, mode = 'browse', selected = false, onSelect, scale = 1, pending = false, hidden = false,
  onObjectDrag, onObjectDragEnd, onObjectArrowMove,
}: Props): React.JSX.Element {
  const { x, y, w, h } = button.rect;
  const dragProps = useObjectDrag<HTMLButtonElement>({
    id: button.id, rect: button.rect, scale, enabled: mode === 'author', selected,
    onSelect, onObjectDrag, onObjectDragEnd, onObjectArrowMove,
  });

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    if (mode === 'author') {
      e.stopPropagation();
      onSelect?.(button.id);
      return;
    }
    if (pending) return;
    onClick(cardId, button.id);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (mode === 'author') {
      if (dragProps.handleArrowKey(e)) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect?.(button.id);
      }
      return;
    }
    if (e.key === 'Enter') {
      if (pending) {
        e.preventDefault();
        return;
      }
      onClick(cardId, button.id);
    }
  }

  const markHidden = hidden && mode === 'author';
  const showPending = pending && mode !== 'author';

  const buttonEl = (
    <button
      className={[
        'hc-button',
        showPending ? 'hc-button--pending' : '',
        markHidden ? 'hc-hidden-object' : '',
      ].filter(Boolean).join(' ')}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        zIndex: 2,
        ...(selected ? SELECTED_STYLE : {}),
        ...(mode === 'author' ? { touchAction: 'none' } : {}),
      }}
      aria-label={markHidden ? `${button.name}, hidden` : undefined}
      aria-pressed={mode === 'author' ? selected : undefined}
      aria-disabled={showPending ? true : undefined}
      aria-busy={showPending ? true : undefined}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerDown={dragProps.onPointerDown}
      onPointerMove={dragProps.onPointerMove}
      onPointerUp={dragProps.onPointerUp}
      onPointerCancel={dragProps.onPointerCancel}
    >
      {button.name}
    </button>
  );

  const tagEl = markHidden ? (
    <span aria-hidden="true" className="hc-hidden-tag" style={{ position: 'absolute', left: x, top: y }}>
      hidden
    </span>
  ) : null;

  if (!showPending) {
    return tagEl ? <>{buttonEl}{tagEl}</> : buttonEl;
  }

  return (
    <>
      {buttonEl}
      {tagEl}
      <span
        role="status"
        className="hc-button-status"
        style={{ position: 'absolute', left: x, top: y + h + 2 }}
      >
        thinking...
      </span>
    </>
  );
}

export default ButtonComponent;
