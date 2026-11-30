import type { Field, Stack } from '../engine/index';
import { getFieldText } from '../engine/index';
import './retro.css';

interface FieldComponentProps {
  field: Field;
  cardId: string;
  stack: Stack;
  onChange: (cardId: string, fieldId: string, text: string) => void;
}

function FieldComponent({ field, cardId, stack, onChange }: FieldComponentProps): JSX.Element {
  const result = getFieldText(stack, cardId, field.id);
  const value = result.ok ? result.value : '';

  if (!result.ok) {
    console.warn(`FieldComponent: getFieldText failed for card="${cardId}" field="${field.id}": ${result.error}`);
  }

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    onChange(cardId, field.id, e.target.value);
  }

  const { x, y, w, h } = field.rect;

  return (
    <textarea
      className="hc-textarea"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
      }}
      value={value}
      onChange={handleChange}
    />
  );
}

export default FieldComponent;
