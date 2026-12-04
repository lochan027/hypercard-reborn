import { useEffect, useRef } from 'react';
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
  /** Reports the bar's rendered height, which grows if it wraps at narrow widths. */
  onHeightChange?: (height: number) => void;
}
/** Visible label of the mode toggle: the mode you get by clicking it. */
export function modeToggleLabel(mode: 'browse' | 'author'): string {
  return mode === 'author' ? 'Browse Mode' : 'Author Mode';
}
export function MenuBar(props: MenuBarProps): React.JSX.Element {
  const { stackName, currentCardIndex, totalCards, onPrev, onNext, mode = 'browse', onToggleMode, onOpenStack, onNewStack, onHeightChange } = props;
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!el || !onHeightChange) return;
    const report = () => {
      if (el.offsetHeight > 0) onHeightChange(el.offsetHeight);
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onHeightChange]);
  return (
    <div className="hc-menu-bar" ref={barRef}>
      {/* Stack name; truncates instead of pushing the buttons past the right padding. */}
      <span className="hc-menu-bar__name">{stackName}</span>
      {/* Card position indicator */}
      <span className="hc-menu-bar__position">{`Card ${currentCardIndex + 1} of ${totalCards}`}</span>
      {/* Menu buttons */}
      <div className="hc-menu-bar__actions">
        {onOpenStack && (
          <button type="button" onClick={onOpenStack} className="hc-button">
            Open Stack...
          </button>
        )}
        {onNewStack && (
          <button type="button" onClick={onNewStack} className="hc-button">
            New Stack
          </button>
        )}
        {onToggleMode && (
          // A plain button whose accessible name is its visible label (the action it performs).
          <button
            type="button"
            onClick={onToggleMode}
            className="hc-button hc-menu-bar__mode"
            data-testid="mode-toggle"
          >
            {modeToggleLabel(mode)}
          </button>
        )}
        <button type="button" aria-label="Previous card" onClick={onPrev} className="hc-button">
          ◀
        </button>
        <button type="button" aria-label="Next card" onClick={onNext} className="hc-button">
          ▶
        </button>
      </div>
    </div>
  );
}
