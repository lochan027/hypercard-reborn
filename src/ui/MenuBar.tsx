import './retro.css';

interface MenuBarProps {
  stackName: string;
  currentCardIndex: number; // 0-based
  totalCards: number;
  onPrev: () => void;
  onNext: () => void;
  mode?: 'browse' | 'author';
  onToggleMode?: () => void;
  onOpenStack?: () => void;
  onNewStack?: () => void;
}

export function MenuBar(props: MenuBarProps): React.JSX.Element {
  const { stackName, currentCardIndex, totalCards, onPrev, onNext, mode = 'browse', onToggleMode, onOpenStack, onNewStack } = props;
  const isAuthor = mode === 'author';

  return (
    <div
      className="hc-menu-bar"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 'var(--hc-menu-height)',
        backgroundColor: 'var(--hc-black)',
        color: 'var(--hc-white)',
        borderBottom: 'var(--hc-border)',
        fontFamily: 'var(--hc-font)',
        fontSize: '12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        padding: '0 8px',
        zIndex: 1000,
        boxSizing: 'border-box',
      }}
    >
      {/* Stack name */}
      {/* minWidth 0 lets a long name truncate instead of pushing the buttons past the right padding. */}
      <span style={{ fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
        {stackName}
      </span>

      {/* Card position indicator */}
      <span style={{ flexShrink: 0 }}>
        {`Card ${currentCardIndex + 1} of ${totalCards}`}
      </span>

      {/* Navigation buttons */}
      <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
        {onOpenStack && (
          <button
            type="button"
            onClick={onOpenStack}
            className="hc-button"
            style={{ padding: '0 6px', height: '16px', fontSize: '11px' }}
          >
            Open Stack...
          </button>
        )}
        {onNewStack && (
          <button
            type="button"
            onClick={onNewStack}
            className="hc-button"
            style={{ padding: '0 6px', height: '16px', fontSize: '11px' }}
          >
            New Stack
          </button>
        )}
        {onToggleMode && (
        <button
          type="button"
          role="switch"
          aria-checked={isAuthor}
          aria-label="Author mode"
          onClick={onToggleMode}
          className="hc-button"
          style={{
            padding: '0 6px',
            height: '16px',
            fontSize: '11px',
            ...(isAuthor
              ? {
                  backgroundColor: 'var(--hc-black)',
                  color: 'var(--hc-white)',
                  border: '2px solid var(--hc-white)',
                }
              : {}),
          }}
        >
          {isAuthor ? 'Author' : 'Browse'}
        </button>
        )}
        <button
          aria-label="Previous card"
          onClick={onPrev}
          className="hc-button"
          style={{ padding: '0 6px', height: '16px', fontSize: '11px' }}
        >
          ◀
        </button>
        <button
          aria-label="Next card"
          onClick={onNext}
          className="hc-button"
          style={{ padding: '0 6px', height: '16px', fontSize: '11px' }}
        >
          ▶
        </button>
      </div>
    </div>
  );
}
