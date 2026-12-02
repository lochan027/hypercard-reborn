import { useRef } from 'react';
import { tokenize, parse } from '../engine/index';

export interface ScriptEditorProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  'aria-label'?: string;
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
}: ScriptEditorProps): React.JSX.Element {
  const gutterRef = useRef<HTMLDivElement>(null);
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
    </div>
  );
}

export default ScriptEditor;
