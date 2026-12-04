import { useId, useRef } from 'react';
import { tokenize, parse } from '../engine/index';

export interface ScriptEditorProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  'aria-label'?: string;
  /** Which kind of object owns the script. Click hints are shown only for buttons. */
  objectKind?: 'button' | 'field';
}

export const EMPTY_SCRIPT_HINT =
  'This button has no script yet. A click runs the "mouseUp" handler, for example:\n' +
  'on mouseUp\n  go next card\nend mouseUp';

/**
 * A beginner hint for a button script, or null when none applies:
 * empty script, no handlers, a "mouseup" spelled with the wrong case, or
 * handlers that are not mouseUp (for example "on click"). Scripts with a
 * tokenizer or parser error get no hint; the status line explains those.
 */
export function scriptHint(source: string, objectKind: 'button' | 'field' = 'button'): string | null {
  if (objectKind !== 'button') return null;
  if (source.trim() === '') return EMPTY_SCRIPT_HINT;
  const tokens = tokenize(source);
  if (!tokens.ok) return null;
  const parsed = parse(tokens.value);
  if (!parsed.ok) return null;
  const names = parsed.value.map((h) => h.name);
  if (names.includes('mouseUp')) return null;
  if (names.length === 0) return EMPTY_SCRIPT_HINT;
  const wrongCase = names.find((n) => n.toLowerCase() === 'mouseup');
  if (wrongCase !== undefined) {
    return `Write "mouseUp" with a capital U. A click stops with an error when the handler is "on ${wrongCase}".`;
  }
  const listed = names.map((n) => `"on ${n}"`).join(', ');
  return `A click runs only "on mouseUp". This script has ${listed}, so clicking the button will not run it.`;
}

/** Returns "Script OK" or the tokenizer/parser error with its line number. */
export function scriptStatus(source: string): string {
  if (source === '') return 'Script OK';
  const tokens = tokenize(source);
  if (!tokens.ok) return formatError(tokens.error.message, tokens.error.line);
  const parsed = parse(tokens.value);
  if (!parsed.ok) return formatError(parsed.error.message, parsed.error.line);
  return 'Script OK';
}

function formatError(message: string, line: number | null): string {
  return line === null ? message : `${message} (line ${line})`;
}

export function ScriptEditor({
  value,
  onChange,
  id,
  'aria-label': ariaLabel = 'Script',
  objectKind = 'button',
}: ScriptEditorProps): React.JSX.Element {
  const gutterRef = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const hint = scriptHint(value, objectKind);
  const lineCount = value.split('\n').length;
  const status = scriptStatus(value);
  const isError = status !== 'Script OK';

  function handleScroll(e: React.UIEvent<HTMLTextAreaElement>): void {
    if (gutterRef.current) {
      gutterRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  }

  return (
    <div className="hc-script-editor">
      <div className="hc-script-editor-row">
        <div className="hc-script-gutter" ref={gutterRef} aria-hidden="true" data-testid="script-gutter">
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} className="hc-script-gutter-line">
              {i + 1}
            </div>
          ))}
        </div>
        <textarea
          id={id}
          aria-label={ariaLabel}
          aria-describedby={hint === null ? undefined : hintId}
          className="hc-textarea hc-script-textarea"
          spellCheck={false}
          wrap="off"
          rows={10}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
        />
      </div>
      <p
        role="status"
        className={isError ? 'hc-script-status hc-script-status-error' : 'hc-script-status'}
      >
        {status}
      </p>
      {hint !== null && (
        <p id={hintId} className="hc-script-hint" data-testid="script-hint">
          <strong>Hint:</strong> {hint}
        </p>
      )}
    </div>
  );
}

export default ScriptEditor;
