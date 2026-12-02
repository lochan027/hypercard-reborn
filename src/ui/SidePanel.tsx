import type { Stack, Button, Field } from '../engine/index';
import { ScriptEditor } from './ScriptEditor';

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
  error: string | null;
}

export function SidePanel({
  selected,
  onRename,
  onFieldText,
  onScript,
  onPersona,
  error,
}: SidePanelProps): React.JSX.Element {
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
            <div className="hc-side-panel-label">
              Script
              <ScriptEditor
                value={selected.kind === 'button' ? selected.button.script ?? '' : selected.field.script ?? ''}
                onChange={(s) => onScript?.(s)}
                aria-label="Script"
              />
            </div>
          </>
        )}
        {error !== null && (
          <p role="alert" className="hc-side-panel-error">
            {error}
          </p>
        )}
      </div>
    </aside>
  );
}

export default SidePanel;
