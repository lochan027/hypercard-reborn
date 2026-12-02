import React, { useEffect, useId, useRef } from 'react';
import { stackRegistry } from './stacks/registry';
import type { StackEntry } from './stacks/registry';
import './library-dialogs.css';

const FOCUSABLE = 'button:not([disabled])';

interface ModalProps {
  title: string;
  /** Called when Escape is pressed. */
  onEscape: () => void;
  children: React.ReactNode;
  message?: string;
}

/** Shared modal shell: role, labelling, initial focus, Tab trap, Escape. */
function Modal({ title, message, onEscape, children }: ModalProps): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onEscape();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !ref.current?.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !ref.current?.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="hc-dialog-backdrop">
      <div
        ref={ref}
        className="hc-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="hc-dialog__title">{title}</h2>
        {message ? <p id={messageId} className="hc-dialog__message">{message}</p> : null}
        <div className="hc-dialog__actions">{children}</div>
      </div>
    </div>
  );
}

function DialogButton(props: { onClick: () => void; children: React.ReactNode }): React.ReactElement {
  return (
    <button type="button" className="hc-dialog__button" onClick={props.onClick}>
      {props.children}
    </button>
  );
}

export interface RestorePromptProps {
  onRestore: () => void;
  onStartFresh: () => void;
  /** Called after either choice (including Escape) so the parent can return focus. */
  onClose?: () => void;
}

export function RestorePrompt({ onRestore, onStartFresh, onClose }: RestorePromptProps): React.ReactElement {
  const restore = (): void => { onRestore(); onClose?.(); };
  const fresh = (): void => { onStartFresh(); onClose?.(); };
  return (
    <Modal title="Restore your last stack?" onEscape={fresh}>
      <DialogButton onClick={restore}>Restore</DialogButton>
      <DialogButton onClick={fresh}>Start fresh</DialogButton>
    </Modal>
  );
}

export interface OpenStackDialogProps {
  onSelect: (entry: StackEntry) => void;
  onCancel: () => void;
  /** Called after any dismissal (selection, Cancel, Escape). */
  onClose?: () => void;
}

export function OpenStackDialog({ onSelect, onCancel, onClose }: OpenStackDialogProps): React.ReactElement {
  const cancel = (): void => { onCancel(); onClose?.(); };
  return (
    <Modal title="Open Stack" onEscape={cancel}>
      {stackRegistry.map((entry) => (
        <DialogButton key={entry.id} onClick={() => { onSelect(entry); onClose?.(); }}>
          {entry.name}
        </DialogButton>
      ))}
      <DialogButton onClick={cancel}>Cancel</DialogButton>
    </Modal>
  );
}

export interface ConfirmDialogProps {
  message: string;
  onContinue: () => void;
  onCancel: () => void;
  /** Called after either choice (including Escape). */
  onClose?: () => void;
}

export function ConfirmDialog({ message, onContinue, onCancel, onClose }: ConfirmDialogProps): React.ReactElement {
  const proceed = (): void => { onContinue(); onClose?.(); };
  const cancel = (): void => { onCancel(); onClose?.(); };
  return (
    <Modal title="Confirm" message={message} onEscape={cancel}>
      <DialogButton onClick={proceed}>Continue</DialogButton>
      <DialogButton onClick={cancel}>Cancel</DialogButton>
    </Modal>
  );
}
