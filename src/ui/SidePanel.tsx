import { useEffect, useState } from 'react';
import type { Stack, Button, Field, Rect } from '../engine/index';
import { ScriptEditor } from './ScriptEditor';

type Axis = 'x' | 'y' | 'w' | 'h';
const AXIS_LABELS: Record<Axis, string> = { x: 'X', y: 'Y', w: 'Width', h: 'Height' };

/** Parse a whole-number entry; returns null for empty or non-numeric text. */
export function parseCoordinate(raw: string): number | null {
  const t = raw.trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

interface NumberInputProps {
  axis: Axis;
  value: number;
  onCommit: (axis: Axis, value: number) => void;
  onInvalid: (message: string) => void;
}

/** Text input that edits a draft and commits on Enter or blur; Escape reverts. */
function NumberInput({ axis, value, onCommit, onInvalid }: NumberInputProps): React.JSX.Element {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  function commit(): void {
    if (draft === String(value)) return;
    const n = parseCoordinate(draft);
    if (n === null) {
      onInvalid(`${AXIS_LABELS[axis]} must be a number`);
      setDraft(String(value));
      return;
    }
    onCommit(axis, n);
    // If clamping leaves the value unchanged, the effect won't fire; show the stored value.
    setDraft(String(value));
  }
  return (
    <label className="hc-side-panel-label">
      {AXIS_LABELS[axis]}
      <input
        type="text"
        inputMode="numeric"
        className="hc-textarea hc-side-panel-input"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(String(value));
          }
        }}
      />
    </label>
  );
}

export type SidePanelSelection =
  | { kind: 'button'; button: Button }
  | { kind: 'field'; field: Field }
  | null;

export interface SidePanelProps {
  stack: Stack;
  cardId: string;
  selected: SidePanelSelection;
  onRename: (name: string) => void;
  onFieldText: (text: string) => void;
  onScript?: (script: string) => void;
  onPersona?: (persona: string) => void;
  /** Request a move to (x, y); the editor clamps to the card. */
  onMove?: (x: number, y: number) => void;
  /** Request a resize to w x h; the editor clamps to the card and minimum size. */
  onResize?: (w: number, h: number) => void;
  error: string | null;
}

export function SidePanel({
  selected,
  onRename,
  onFieldText,
  onScript,
  onPersona,
  onMove,
  onResize,
  error,
}: SidePanelProps): React.JSX.Element {
  const [inputError, setInputError] = useState<string | null>(null);
  const objectId = selected === null ? null : selected.kind === 'button' ? selected.button.id : selected.field.id;
  useEffect(() => setInputError(null), [objectId]);
  function handleGeometry(rect: Rect, axis: Axis, n: number): void {
    setInputError(null);
    if (axis === 'x') onMove?.(n, rect.y);
    else if (axis === 'y') onMove?.(rect.x, n);
    else if (axis === 'w') onResize?.(n, rect.h);
    else onResize?.(rect.w, n);
  }
  const shownError = inputError ?? error;
  return (
    <aside className="hc-side-panel" aria-label="Object properties">
      <div className="hc-side-panel-title"><span>Properties</span></div>
      <div className="hc-side-panel-body">
        {selected === null ? (
          <p>Nothing selected</p>
        ) : (
          <>
            <label className="hc-side-panel-label">
              {selected.kind === 'button' ? 'Name / Label' : 'Name'}
              <input
                type="text"
                className="hc-textarea hc-side-panel-input"
                value={selected.kind === 'button' ? selected.button.name : selected.field.name}
                onChange={(e) => onRename(e.target.value)}
              />
            </label>
            {selected.kind === 'field' && (
              <label className="hc-side-panel-label">
                Text
                <textarea
                  className="hc-textarea hc-side-panel-input"
                  rows={4}
                  value={selected.field.text}
                  onChange={(e) => onFieldText(e.target.value)}
                />
              </label>
            )}
            {selected.kind === 'button' && (
              <label className="hc-side-panel-label">
                Persona
                <input
                  type="text"
                  className="hc-textarea hc-side-panel-input"
                  aria-label="Persona"
                  value={selected.button.persona ?? ''}
                  onChange={(e) => onPersona?.(e.target.value)}
                />
              </label>
            )}
            {(() => {
              const rect = selected.kind === 'button' ? selected.button.rect : selected.field.rect;
              return (
                <fieldset className="hc-side-panel-geometry">
                  <legend>Position and size</legend>
                  {(['x', 'y', 'w', 'h'] as const).map((axis) => (
                    <NumberInput
                      key={`${objectId}-${axis}`}
                      axis={axis}
                      value={rect[axis]}
                      onCommit={(a, n) => handleGeometry(rect, a, n)}
                      onInvalid={setInputError}
                    />
                  ))}
                </fieldset>
              );
            })()}
            <div className="hc-side-panel-label">
              Script
              <ScriptEditor
                value={selected.kind === 'button' ? selected.button.script ?? '' : selected.field.script ?? ''}
                onChange={(s) => onScript?.(s)}
                aria-label="Script"
                objectKind={selected.kind}
              />
            </div>
          </>
        )}
        {shownError !== null && (
          <p role="alert" className="hc-side-panel-error">
            {shownError}
          </p>
        )}
      </div>
    </aside>
  );
}

export default SidePanel;
