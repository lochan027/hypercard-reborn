import { useEffect, useRef, useState } from 'react';
import type { Stack } from '../engine/index';
import { currentCard } from '../engine/index';
import ButtonComponent from './ButtonComponent';
import FieldComponent from './FieldComponent';
import type { ObjectDragHandlers } from './useObjectDrag';

interface CardViewProps {
  stack: Stack;
  onFieldChange: (cardId: string, fieldId: string, text: string) => void;
  onButtonClick: (cardId: string, buttonId: string) => void;
  mode?: 'browse' | 'author';
  selectedId?: string | null;
  onObjectSelect?: (id: string) => void;
  onCanvasBackgroundClick?: () => void;
  pendingButtonIds?: ReadonlySet<string>;
}

type Props = CardViewProps & ObjectDragHandlers;

const CANVAS_WIDTH = 512;
const CANVAS_HEIGHT = 342;
/** Smallest and largest uniform scale for the card. Below the minimum the area scrolls. */
export const MIN_CARD_SCALE = 0.5;
export const MAX_CARD_SCALE = 2;

/**
 * Uniform scale that fits the 512x342 card inside `width` x `height` (the
 * area's content box, margins already excluded). An unmeasured width (0)
 * gives 1; an unmeasured height fits by width only.
 */
export function fitCardScale(width: number, height: number): number {
  if (!(width > 0)) return 1;
  const byWidth = width / CANVAS_WIDTH;
  const byHeight = height > 0 ? height / CANVAS_HEIGHT : byWidth;
  return Math.min(MAX_CARD_SCALE, Math.max(MIN_CARD_SCALE, Math.min(byWidth, byHeight)));
}

/** Fills the available area, scrolls when the card is larger than it, and centres the card. */
const AREA_STYLE: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  minHeight: 0,
  overflow: 'auto',
  display: 'flex',
};

function CardView({
  stack,
  onFieldChange,
  onButtonClick,
  mode = 'browse',
  selectedId = null,
  onObjectSelect,
  onCanvasBackgroundClick,
  pendingButtonIds,
  onObjectDrag,
  onObjectDragEnd,
  onObjectArrowMove,
}: Props): React.JSX.Element {
  const card = stack.cards.length > 0 ? currentCard(stack) : null;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    function updateScale() {
      const el = wrapperRef.current;
      if (el) setScale(fitCardScale(el.offsetWidth, el.offsetHeight));
    }

    updateScale();

    const observer = new ResizeObserver(updateScale);
    if (wrapperRef.current) {
      observer.observe(wrapperRef.current);
    }

    return () => observer.disconnect();
  }, []);

  if (!card) {
    return (
      <div ref={wrapperRef} style={AREA_STYLE} data-testid="card-area">
        <div style={frameStyle(scale)} data-testid="card-frame">
          <div
            style={{
              width: CANVAS_WIDTH,
              height: CANVAS_HEIGHT,
              position: 'relative',
              transformOrigin: 'top left',
              transform: `scale(${scale})`,
              backgroundColor: '#FFFFFF',
              border: '2px solid #000000',
              boxSizing: 'border-box',
            }}
            aria-label="No card"
          />
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} style={AREA_STYLE} data-testid="card-area">
      <div style={frameStyle(scale)} data-testid="card-frame">
      <div
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          position: 'relative',
          transformOrigin: 'top left',
          transform: `scale(${scale})`,
          backgroundColor: '#FFFFFF',
          border: '2px solid #000000',
          boxSizing: 'border-box',
        }}
        aria-label={card.name}
        onClick={(e) => {
          if (mode === 'author' && e.target === e.currentTarget) {
            onCanvasBackgroundClick?.();
          }
        }}
      >
        {card.buttons.filter((b) => mode === 'author' || !b.hidden).map((button) => (
          <ButtonComponent
            key={button.id}
            button={button}
            hidden={mode === 'author' && button.hidden === true}
            cardId={card.id}
            onClick={onButtonClick}
            mode={mode}
            selected={selectedId === button.id}
            onSelect={onObjectSelect}
            scale={scale}
            pending={pendingButtonIds?.has(button.id) ?? false}
            onObjectDrag={onObjectDrag}
            onObjectDragEnd={onObjectDragEnd}
            onObjectArrowMove={onObjectArrowMove}
          />
        ))}
        {card.fields.filter((f) => mode === 'author' || !f.hidden).map((field) => (
          <FieldComponent
            key={field.id}
            field={field}
            hidden={mode === 'author' && field.hidden === true}
            cardId={card.id}
            stack={stack}
            onChange={onFieldChange}
            mode={mode}
            selected={selectedId === field.id}
            onSelect={onObjectSelect}
            scale={scale}
            onObjectDrag={onObjectDrag}
            onObjectDragEnd={onObjectDragEnd}
            onObjectArrowMove={onObjectArrowMove}
          />
        ))}
      </div>
      </div>
    </div>
  );
}

/** Box of the scaled card's visual size, centred by `margin: auto` so overflow still scrolls. */
function frameStyle(scale: number): React.CSSProperties {
  return {
    width: CANVAS_WIDTH * scale,
    height: CANVAS_HEIGHT * scale,
    margin: 'auto',
    flexShrink: 0,
    position: 'relative',
  };
}
export default CardView;
