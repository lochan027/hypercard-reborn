import type { Stack, Card, Button, Field, Rect } from './stack-types';
import { ok, err, type Result, type EngineError } from './result';

export const CANVAS_WIDTH = 512;
export const CANVAS_HEIGHT = 342;
export const MAX_PERSONA_LENGTH = 500;
export const MIN_OBJECT_WIDTH = 20;
export const MIN_OBJECT_HEIGHT = 16;

const BUTTON_SIZE = { w: 80, h: 24 };
const FIELD_SIZE = { w: 160, h: 48 };
const DEFAULT_POS = { x: 16, y: 16 };

const PLACE_STEP = 8;

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** First position (row-major, grid step) where a w x h object fits without overlapping; falls back to the default position. */
export function findFreeRect(card: Card, size: { w: number; h: number }): Rect {
  const taken = [...card.buttons, ...card.fields].map((o) => o.rect);
  for (let y = DEFAULT_POS.y; y + size.h <= CANVAS_HEIGHT; y += PLACE_STEP) {
    for (let x = DEFAULT_POS.x; x + size.w <= CANVAS_WIDTH; x += PLACE_STEP) {
      const r = { x, y, ...size };
      if (!taken.some((t) => overlaps(r, t))) return r;
    }
  }
  return { ...DEFAULT_POS, ...size };
}

type R<T = Stack> = Result<T, EngineError>;

function newId(): string {
  return crypto.randomUUID();
}

function findCardIndex(stack: Stack, cardId: string): number {
  return stack.cards.findIndex((c) => c.id === cardId);
}

/** Apply `fn` to the card with the given id; errs if not found. */
function updateCard(stack: Stack, cardId: string, fn: (card: Card) => R<Card>): R {
  const idx = findCardIndex(stack, cardId);
  if (idx < 0) return err('Card not found');
  const res = fn(stack.cards[idx]);
  if (!res.ok) return res;
  const cards = stack.cards.slice();
  cards[idx] = res.value;
  return ok({ ...stack, cards });
}

/** Apply `fn` to whichever of button/field has the id; errs with `notFound` if neither. */
function updateObject(
  stack: Stack,
  cardId: string,
  objectId: string,
  fn: {
    button?: (b: Button) => R<Button>;
    field?: (f: Field) => R<Field>;
  },
  notFound = 'Object not found',
): R {
  return updateCard(stack, cardId, (card) => {
    const bi = fn.button ? card.buttons.findIndex((b) => b.id === objectId) : -1;
    if (bi >= 0 && fn.button) {
      const res = fn.button(card.buttons[bi]);
      if (!res.ok) return res;
      const buttons = card.buttons.slice();
      buttons[bi] = res.value;
      return ok({ ...card, buttons });
    }
    const fi = fn.field ? card.fields.findIndex((f) => f.id === objectId) : -1;
    if (fi >= 0 && fn.field) {
      const res = fn.field(card.fields[fi]);
      if (!res.ok) return res;
      const fields = card.fields.slice();
      fields[fi] = res.value;
      return ok({ ...card, fields });
    }
    return err(notFound);
  });
}

export function addButton(stack: Stack, cardId: string): R {
  return updateCard(stack, cardId, (card) => {
    const button: Button = {
      id: newId(),
      name: 'New Button',
      rect: findFreeRect(card, BUTTON_SIZE),
      style: 'default',
    };
    return ok({ ...card, buttons: [...card.buttons, button] });
  });
}

export function addField(stack: Stack, cardId: string): R {
  return updateCard(stack, cardId, (card) => {
    const field: Field = {
      id: newId(),
      name: 'New Field',
      rect: findFreeRect(card, FIELD_SIZE),
      text: '',
    };
    return ok({ ...card, fields: [...card.fields, field] });
  });
}

export function deleteObject(stack: Stack, cardId: string, objectId: string): R {
  return updateCard(stack, cardId, (card) => {
    const hasButton = card.buttons.some((b) => b.id === objectId);
    const hasField = card.fields.some((f) => f.id === objectId);
    if (!hasButton && !hasField) return err('Object not found');
    return ok({
      ...card,
      buttons: card.buttons.filter((b) => b.id !== objectId),
      fields: card.fields.filter((f) => f.id !== objectId),
    });
  });
}

export function addCard(stack: Stack, afterCardId: string): R {
  const idx = findCardIndex(stack, afterCardId);
  if (idx < 0) return err('Card not found');
  const card: Card = {
    id: newId(),
    name: 'New Card',
    backgroundId: stack.cards[idx].backgroundId,
    buttons: [],
    fields: [],
  };
  const cards = [...stack.cards.slice(0, idx + 1), card, ...stack.cards.slice(idx + 1)];
  return ok({ ...stack, cards, currentCardIndex: idx + 1 });
}

export function deleteCard(stack: Stack, cardId: string): R {
  const idx = findCardIndex(stack, cardId);
  if (idx < 0) return err('Card not found');
  if (stack.cards.length <= 1) return err('A stack must keep at least one card');
  const cards = stack.cards.filter((c) => c.id !== cardId);
  let current = stack.currentCardIndex;
  if (idx < current) current -= 1;
  current = Math.max(0, Math.min(current, cards.length - 1));
  return ok({ ...stack, cards, currentCardIndex: current });
}

function clampAxis(value: number, size: number, canvas: number): number {
  const rounded = Number.isNaN(value) ? 0 : Math.round(value);
  return Math.max(0, Math.min(rounded, canvas - size));
}

function moveRect(rect: Rect, x: number, y: number): Rect {
  return {
    ...rect,
    x: clampAxis(x, rect.w, CANVAS_WIDTH),
    y: clampAxis(y, rect.h, CANVAS_HEIGHT),
  };
}

export function moveObject(
  stack: Stack,
  cardId: string,
  objectId: string,
  x: number,
  y: number,
): R {
  return updateObject(stack, cardId, objectId, {
    button: (b) => ok({ ...b, rect: moveRect(b.rect, x, y) }),
    field: (f) => ok({ ...f, rect: moveRect(f.rect, x, y) }),
  });
}

function clampSize(value: number, min: number, canvas: number): number {
  return Math.max(min, Math.min(Math.round(value), canvas));
}
function resizeRect(rect: Rect, w: number, h: number): Rect {
  const nw = clampSize(w, MIN_OBJECT_WIDTH, CANVAS_WIDTH);
  const nh = clampSize(h, MIN_OBJECT_HEIGHT, CANVAS_HEIGHT);
  // Keep the top-left corner where possible; shift it only if the new size would overflow.
  return {
    x: Math.max(0, Math.min(rect.x, CANVAS_WIDTH - nw)),
    y: Math.max(0, Math.min(rect.y, CANVAS_HEIGHT - nh)),
    w: nw,
    h: nh,
  };
}
/**
 * Resize an object, clamping to MIN_OBJECT_WIDTH x MIN_OBJECT_HEIGHT and to
 * the canvas. The object is shifted up/left only when needed to stay inside.
 */
export function resizeObject(
  stack: Stack,
  cardId: string,
  objectId: string,
  w: number,
  h: number,
): R {
  if (!Number.isFinite(w) || !Number.isFinite(h)) return err('Size must be a number');
  return updateObject(stack, cardId, objectId, {
    button: (b) => ok({ ...b, rect: resizeRect(b.rect, w, h) }),
    field: (f) => ok({ ...f, rect: resizeRect(f.rect, w, h) }),
  });
}
export function renameObject(
  stack: Stack,
  cardId: string,
  objectId: string,
  name: string,
): R {
  if (name.trim().length === 0) return err('Name must not be empty');
  return updateObject(stack, cardId, objectId, {
    button: (b) => ok({ ...b, name }),
    field: (f) => ok({ ...f, name }),
  });
}

export function setFieldTextValue(
  stack: Stack,
  cardId: string,
  fieldId: string,
  text: string,
): R {
  return updateObject(
    stack,
    cardId,
    fieldId,
    { field: (f) => ok({ ...f, text }) },
    'Field not found',
  );
}

export function setObjectScript(
  stack: Stack,
  cardId: string,
  objectId: string,
  script: string,
): R {
  return updateObject(stack, cardId, objectId, {
    button: (b) => ok({ ...b, script }),
    field: (f) => ok({ ...f, script }),
  });
}

export function setButtonPersona(
  stack: Stack,
  cardId: string,
  buttonId: string,
  persona: string,
): R {
  return updateObject(
    stack,
    cardId,
    buttonId,
    {
      button: (b) => {
        if (persona.length > MAX_PERSONA_LENGTH) {
          return err(`Persona must be at most ${MAX_PERSONA_LENGTH} characters`);
        }
        if (persona === '') {
          const { persona: _drop, ...rest } = b;
          return ok(rest);
        }
        return ok({ ...b, persona });
      },
    },
    'Button not found',
  );
}
