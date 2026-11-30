import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';

export interface DragRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ObjectDragHandlers {
  /** Called on every pointer move with the total delta (canvas pixels) since drag start. */
  onObjectDrag?: (id: string, dx: number, dy: number, startRect: DragRect) => void;
  onObjectDragEnd?: () => void;
  /** Called for an arrow key press on a selected object; dx/dy are canvas pixels. */
  onObjectArrowMove?: (id: string, dx: number, dy: number) => void;
}

export const ARROW_STEP = 4;

const ARROW_DELTAS: Record<string, [number, number]> = {
  ArrowLeft: [-ARROW_STEP, 0],
  ArrowRight: [ARROW_STEP, 0],
  ArrowUp: [0, -ARROW_STEP],
  ArrowDown: [0, ARROW_STEP],
};

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  startRect: DragRect;
}

/**
 * Pointer-drag and arrow-key tracking for an object in author mode.
 * The total delta from the drag start is divided by the canvas scale on each move.
 */
export function useObjectDrag<T extends HTMLElement>(options: {
  id: string;
  rect: DragRect;
  scale: number;
  enabled: boolean;
  selected: boolean;
  onSelect?: (id: string) => void;
} & ObjectDragHandlers) {
  const { id, rect, scale, enabled, selected, onSelect, onObjectDrag, onObjectDragEnd, onObjectArrowMove } = options;
  const drag = useRef<DragState | null>(null);

  function onPointerDown(e: ReactPointerEvent<T>): void {
    if (!enabled || (e.button !== undefined && e.button !== 0)) return;
    drag.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, startRect: { ...rect } };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Capture is best effort; moves still reach the element while the pointer is over it.
    }
    onSelect?.(id);
  }

  function onPointerMove(e: ReactPointerEvent<T>): void {
    const d = drag.current;
    if (!enabled || !d || e.pointerId !== d.pointerId) return;
    const s = scale > 0 ? scale : 1;
    onObjectDrag?.(id, (e.clientX - d.startX) / s, (e.clientY - d.startY) / s, d.startRect);
  }

  function endDrag(e: ReactPointerEvent<T>): void {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    onObjectDragEnd?.();
  }

  /** Returns true when the key was an arrow key handled as a move. */
  function handleArrowKey(e: ReactKeyboardEvent<T>): boolean {
    if (!enabled || !selected) return false;
    const delta = ARROW_DELTAS[e.key];
    if (!delta) return false;
    e.preventDefault();
    onObjectArrowMove?.(id, delta[0], delta[1]);
    return true;
  }

  return { onPointerDown, onPointerMove, onPointerUp: endDrag, onPointerCancel: endDrag, handleArrowKey };
}
