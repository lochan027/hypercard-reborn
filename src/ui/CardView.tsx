import { useEffect, useRef, useState } from 'react';
import type { Stack } from '../engine/index';
import { currentCard } from '../engine/index';
import ButtonComponent from './ButtonComponent';
import FieldComponent from './FieldComponent';

interface CardViewProps {
  stack: Stack;
  onFieldChange: (cardId: string, fieldId: string, text: string) => void;
  onButtonClick: (cardId: string, buttonId: string) => void;
}

const CANVAS_WIDTH = 512;
const CANVAS_HEIGHT = 342;

function CardView({ stack, onFieldChange, onButtonClick }: CardViewProps): JSX.Element {
  const card = stack.cards.length > 0 ? currentCard(stack) : null;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    function updateScale() {
      if (wrapperRef.current) {
        const availableWidth = wrapperRef.current.offsetWidth;
        setScale(Math.min(1, availableWidth / CANVAS_WIDTH));
      }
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
      <div
        ref={wrapperRef}
        style={{ overflow: 'hidden', width: '100%' }}
      >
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
    );
  }

  return (
    <div
      ref={wrapperRef}
      style={{
        overflow: 'hidden',
        width: '100%',
        height: CANVAS_HEIGHT * scale,
      }}
    >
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
      >
        {card.buttons.map((button) => (
          <ButtonComponent
            key={button.id}
            button={button}
            cardId={card.id}
            onClick={onButtonClick}
          />
        ))}
        {card.fields.map((field) => (
          <FieldComponent
            key={field.id}
            field={field}
            cardId={card.id}
            stack={stack}
            onChange={onFieldChange}
          />
        ))}
      </div>
    </div>
  );
}

export default CardView;
