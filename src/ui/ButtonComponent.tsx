import type { Button } from '../engine/index';
import './retro.css';

interface ButtonComponentProps {
  button: Button;
  cardId: string;
  onClick: (cardId: string, buttonId: string) => void;
}

function ButtonComponent({ button, cardId, onClick }: ButtonComponentProps): JSX.Element {
  const { x, y, w, h } = button.rect;

  function handleClick() {
    onClick(cardId, button.id);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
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
      }}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      {button.name}
    </button>
  );
}

export default ButtonComponent;
