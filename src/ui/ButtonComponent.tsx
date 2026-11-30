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
}

type Props = ButtonComponentProps & ObjectDragHandlers;

/** 2px black outline with a white halo so it stays visible on white and black. */
export const SELECTED_STYLE = {
  outline: '2px solid #000000',
  outlineOffset: 2,
  boxShadow: '0 0 0 2px #FFFFFF',
} as const;

function ButtonComponent({
  button, cardId, onClick, mode = 'browse', selected = false, onSelect, scale = 1,
  onObjectDrag, onObjectDragEnd, onObjectArrowMove,
}: Props): JSX.Element {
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
      onClick(cardId, button.id);
    }
  }

  return (
    <button
      className="hc-button"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        ...(selected ? SELECTED_STYLE : {}),
        ...(mode === 'author' ? { touchAction: 'none' } : {}),
      }}
      aria-pressed={mode === 'author' ? selected : undefined}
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
}

export default ButtonComponent;
