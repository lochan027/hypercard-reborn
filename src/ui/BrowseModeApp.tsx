import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { CSSProperties } from 'react';
import {
  navigateNext,
  navigatePrev,
  setFieldText,
  dispatchMessage,
  tokenize,
  parse,
  interpretAsync,
  renameObject,
  setFieldTextValue,
  setObjectHidden,
  setObjectScript,
  setButtonPersona,
  addButton,
  addField,
  deleteObject,
  addCard,
  deleteCard,
  moveObject,
  resizeObject,
  saveStack,
  importStackFromText,
  createBlankStack,
} from '../engine/index';
import type { Stack } from '../engine/index';
import type { AsyncEnvironment, AgentHook } from '../engine/index';
import { createAgentHook } from './agent-client';
import { defaultStack } from './stacks/registry';
import type { StackEntry } from './stacks/registry';
import { loadFromStorage, clearStorage } from './stack-storage';
import { useAutosave } from './useAutosave';
import { RestorePrompt, OpenStackDialog, ConfirmDialog } from './LibraryDialogs';
import { MenuBar } from './MenuBar';
import CardView from './CardView';
import { SidePanel } from './SidePanel';
import type { SidePanelSelection } from './SidePanel';
import type { DragRect } from './useObjectDrag';

type Mode = 'browse' | 'author';

interface Selection {
  cardId: string;
  objectId: string;
  kind: 'button' | 'field';
}

const toolbarButtonStyle: CSSProperties = { padding: '2px 8px' };
/** Space kept between the card and the edges of its area, in screen pixels. */
const CARD_AREA_MARGIN = 16;

type RecordedOp =
  | { kind: 'setField'; cardId: string; fieldId: string; value: string }
  | { kind: 'goTo'; cardId: string }
  | {
      kind: 'setHidden';
      cardId: string;
      objectKind: 'button' | 'field';
      objectId: string;
      hidden: boolean;
    };

export interface BrowseModeAppProps {
  /** Optional agent hook; tests can inject one. Defaults to createAgentHook(). */
  agentHook?: AgentHook;
}

function BrowseModeApp({ agentHook }: BrowseModeAppProps = {}): React.JSX.Element {
  const defaultHook = useMemo(() => createAgentHook(), []);
  const hook = agentHook ?? defaultHook;
  // Synchronous guard so rapid double clicks can't start two runs before state updates.
  const pendingRef = useRef<Set<string>>(new Set());
  const [stack, setStack] = useState<Stack>(defaultStack);
  const [dirty, setDirty] = useState(false);
  const [dialog, setDialog] = useState<null | 'open' | 'confirm-open' | 'confirm-new'>(null);
  const [pendingEntry, setPendingEntry] = useState<StackEntry | null>(null);
  const [restoreCandidate, setRestoreCandidate] = useState<Stack | null>(() => loadFromStorage());
  const autosaveEnabled = restoreCandidate === null;
  const openerRef = useRef<HTMLElement | null>(null);
  useAutosave(stack, autosaveEnabled);
  const [scriptError, setScriptError] = useState<string | null>(null);
  /** Measured menu bar height; 0 until measured, then the CSS default is replaced. */
  const [menuHeight, setMenuHeight] = useState(0);
  const [mode, setMode] = useState<Mode>('browse');
  const [selected, setSelected] = useState<Selection | null>(null);
  const [toolbarError, setToolbarError] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const [pendingAgentButtons, setPendingAgentButtons] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  // Tracks mount state so async agent calls never set state after unmount (Req 11.6).
  // Set true on every mount so React StrictMode's mount/unmount/mount cycle ends true.
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Immutable updates; no-ops after unmount. Used by the async click handler.
  function addPending(buttonId: string): void {
    if (!isMountedRef.current) return;
    setPendingAgentButtons((prev) => {
      if (prev.has(buttonId)) return prev;
      const next = new Set(prev);
      next.add(buttonId);
      return next;
    });
  }

  function removePending(buttonId: string): void {
    if (!isMountedRef.current) return;
    setPendingAgentButtons((prev) => {
      if (!prev.has(buttonId)) return prev;
      const next = new Set(prev);
      next.delete(buttonId);
      return next;
    });
  }

  // Edits mark the stack Dirty; accepts a value or an updater like setStack.
  function editStack(next: Stack | ((prev: Stack) => Stack)): void {
    setStack(next);
    setDirty(true);
  }

  // Replaces the whole stack (open, new, restore, import) and resets transient state.
  function replaceStack(next: Stack): void {
    setStack(next);
    setSelected(null);
    setToolbarError(null);
    setPanelError(null);
    setImportError(null);
    setScriptError(null);
    setDirty(false);
  }

  function rememberOpener(): void {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  function restoreFocus(): void {
    openerRef.current?.focus();
  }

  function handleOpenStack(): void {
    rememberOpener();
    setDialog('open');
  }

  function handleNewStack(): void {
    rememberOpener();
    if (dirty) {
      setDialog('confirm-new');
    } else {
      replaceStack(createBlankStack());
    }
  }

  function handleSelectEntry(entry: StackEntry): void {
    if (dirty) {
      setPendingEntry(entry);
      setDialog('confirm-open');
    } else {
      replaceStack(entry.stack);
      setDialog(null);
    }
  }

  function closeDialog(): void {
    setDialog(null);
    setPendingEntry(null);
  }

  function handleConfirmContinue(): void {
    if (dialog === 'confirm-open' && pendingEntry) replaceStack(pendingEntry.stack);
    else if (dialog === 'confirm-new') replaceStack(createBlankStack());
    closeDialog();
  }

  function handleRestore(): void {
    if (restoreCandidate) replaceStack(restoreCandidate);
    setRestoreCandidate(null);
  }

  function handleStartFresh(): void {
    clearStorage();
    setRestoreCandidate(null);
  }

  function resolveSelected(): SidePanelSelection {
    if (!selected) return null;
    const card = stack.cards.find((c) => c.id === selected.cardId);
    if (!card) return null;
    if (selected.kind === 'button') {
      const button = card.buttons.find((b) => b.id === selected.objectId);
      return button ? { kind: 'button', button } : null;
    }
    const field = card.fields.find((f) => f.id === selected.objectId);
    return field ? { kind: 'field', field } : null;
  }

  function handleRename(name: string): void {
    if (!selected) return;
    const result = renameObject(stack, selected.cardId, selected.objectId, name);
    if (result.ok) {
      editStack(result.value);
      setPanelError(null);
    } else {
      setPanelError(result.error.message);
    }
  }

  function handleFieldText(text: string): void {
    if (!selected) return;
    const result = setFieldTextValue(stack, selected.cardId, selected.objectId, text);
    if (result.ok) {
      editStack(result.value);
      setPanelError(null);
    } else {
      setPanelError(result.error.message);
    }
  }

  function handleScript(script: string): void {
    if (!selected) return;
    const result = setObjectScript(stack, selected.cardId, selected.objectId, script);
    if (result.ok) {
      editStack(result.value);
      setPanelError(null);
    } else {
      setPanelError(result.error.message);
    }
  }

  function handlePersona(persona: string): void {
    if (!selected || selected.kind !== 'button') return;
    const result = setButtonPersona(stack, selected.cardId, selected.objectId, persona);
    if (result.ok) {
      editStack(result.value);
      setPanelError(null);
    } else {
      setPanelError(result.error.message);
    }
  }

  function handlePanelMove(x: number, y: number): void {
    if (!selected) return;
    const result = moveObject(stack, selected.cardId, selected.objectId, x, y);
    if (result.ok) {
      editStack(result.value);
      setPanelError(null);
    } else {
      setPanelError(result.error.message);
    }
  }
  function handlePanelResize(w: number, h: number): void {
    if (!selected) return;
    const result = resizeObject(stack, selected.cardId, selected.objectId, w, h);
    if (result.ok) {
      editStack(result.value);
      setPanelError(null);
    } else {
      setPanelError(result.error.message);
    }
  }
  function handleToggleMode(): void {
    if (mode === 'author') {
      // Leaving author mode: drop selection and any toolbar error.
      setSelected(null);
      setToolbarError(null);
      setPanelError(null);
      setImportError(null);
      setMode('browse');
    } else {
      setMode('author');
    }
  }

  function currentCard() {
    return stack.cards[stack.currentCardIndex];
  }

  function handleAddObject(kind: 'button' | 'field'): void {
    const card = currentCard();
    if (!card) return;
    const result = kind === 'button' ? addButton(stack, card.id) : addField(stack, card.id);
    if (!result.ok) {
      setToolbarError(result.error.message);
      return;
    }
    const updated = result.value.cards.find((c) => c.id === card.id);
    const list = kind === 'button' ? updated?.buttons : updated?.fields;
    const oldIds = new Set((kind === 'button' ? card.buttons : card.fields).map((o) => o.id));
    const created = list?.find((o) => !oldIds.has(o.id));
    editStack(result.value);
    setToolbarError(null);
    setPanelError(null);
    if (created) setSelected({ cardId: card.id, objectId: created.id, kind });
  }

  function handleDeleteSelected(): void {
    if (!selected) return;
    const result = deleteObject(stack, selected.cardId, selected.objectId);
    if (!result.ok) {
      setToolbarError(result.error.message);
      return;
    }
    editStack(result.value);
    setSelected(null);
    setToolbarError(null);
    setPanelError(null);
  }

  function handleAddCard(): void {
    const card = currentCard();
    if (!card) return;
    const result = addCard(stack, card.id);
    if (!result.ok) {
      setToolbarError(result.error.message);
      return;
    }
    editStack(result.value);
    setSelected(null);
    setToolbarError(null);
    setPanelError(null);
  }

  function handleDeleteCard(): void {
    const card = currentCard();
    if (!card) return;
    const result = deleteCard(stack, card.id);
    if (!result.ok) {
      setToolbarError(result.error.message);
      return;
    }
    editStack(result.value);
    setSelected(null);
    setToolbarError(null);
    setPanelError(null);
  }

  function handleExport(): void {
    const json = saveStack(stack);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${stack.name}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDirty(false);
  }

  function handleImportClick(): void {
    fileInputRef.current?.click();
  }

  function handleImportFile(e: ChangeEvent<HTMLInputElement>): void {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const result = importStackFromText(text);
      if (result.ok) {
        replaceStack(result.value);
      } else {
        setImportError(`Could not import the file: ${result.error.message}`);
      }
    };
    reader.onerror = () => {
      setImportError('Could not read the file.');
    };
    reader.readAsText(file);
    // Allow re-choosing the same file later.
    input.value = '';
  }

  function handleDismissImportError(): void {
    setImportError(null);
    importButtonRef.current?.focus();
  }

  function handleNext(): void {
    const result = navigateNext(stack);
    if (result.ok) {
      setStack(result.value);
      setSelected(null);
      setPanelError(null);
    }
  }

  function handlePrev(): void {
    const result = navigatePrev(stack);
    if (result.ok) {
      setStack(result.value);
      setSelected(null);
      setPanelError(null);
    }
  }

  function handleObjectSelect(id: string): void {
    if (mode !== 'author') return;
    setPanelError(null);
    const card = stack.cards[stack.currentCardIndex];
    if (!card) return;
    if (card.buttons.some((b) => b.id === id)) {
      setSelected({ cardId: card.id, objectId: id, kind: 'button' });
    } else if (card.fields.some((f) => f.id === id)) {
      setSelected({ cardId: card.id, objectId: id, kind: 'field' });
    }
  }

  function applyMove(objectId: string, x: number, y: number): void {
    const card = currentCard();
    if (!card) return;
    // Stale ids (object deleted mid-drag) return an error; keep the last good stack.
    const result = moveObject(stack, card.id, objectId, x, y);
    if (result.ok) editStack(result.value);
  }

  function handleObjectDrag(id: string, dx: number, dy: number, startRect: DragRect): void {
    if (mode !== 'author') return;
    handleObjectSelect(id);
    applyMove(id, startRect.x + dx, startRect.y + dy);
  }

  function handleObjectArrowMove(id: string, dx: number, dy: number): void {
    if (mode !== 'author') return;
    const card = currentCard();
    const obj = card?.buttons.find((b) => b.id === id) ?? card?.fields.find((f) => f.id === id);
    if (!obj) return;
    applyMove(id, obj.rect.x + dx, obj.rect.y + dy);
  }

  function handleCanvasBackgroundClick(): void {
    setSelected(null);
    setPanelError(null);
  }

  function handleFieldChange(cardId: string, fieldId: string, text: string): void {
    const result = setFieldText(stack, cardId, fieldId, text);
    if (result.ok) {
      editStack(result.value);
    }
  }

  async function handleButtonClick(cardId: string, buttonId: string): Promise<void> {
    // Scripts only run in browse mode.
    if (mode !== 'browse') return;
    // Check whether any level in the hierarchy handles mouseUp.
    const dispatch = dispatchMessage(
      { kind: 'button', cardId, objectId: buttonId },
      { handlerName: 'mouseUp', args: [] },
      stack,
    );
    if (!dispatch.handled) return;

    // Locate the script that owns the handler.
    const card = stack.cards.find((c) => c.id === cardId);
    if (!card) return;
    const btn = card.buttons.find((b) => b.id === buttonId);

    let scriptSource: string | undefined;
    switch (dispatch.handledBy) {
      case 'button':
        scriptSource = btn?.script;
        break;
      case 'card':
        scriptSource = card.script;
        break;
      case 'background':
        scriptSource = stack.backgrounds.find((bg) => bg.id === card.backgroundId)?.script;
        break;
      case 'stack':
        scriptSource = stack.script;
        break;
    }

    if (!scriptSource) return;

    // Tokenize
    const tokResult = tokenize(scriptSource);
    if (!tokResult.ok) {
      const msg = `Script error (line ${tokResult.error.line ?? '?'}): ${tokResult.error.message}`;
      console.error(msg);
      setScriptError(msg);
      return;
    }

    // Parse
    const parseResult = parse(tokResult.value);
    if (!parseResult.ok) {
      const msg = `Script error (line ${parseResult.error.line ?? '?'}): ${parseResult.error.message}`;
      console.error(msg);
      setScriptError(msg);
      return;
    }

    // Ignore clicks on a button whose agent call is still running.
    if (pendingRef.current.has(buttonId)) return;
    pendingRef.current.add(buttonId);
    addPending(buttonId);

    // Record operations keyed by id; `working` only serves reads and name lookups.
    let working = stack;
    const ops: RecordedOp[] = [];
    let askFailed = false;
    const workingCard = () => working.cards[working.currentCardIndex];
    const recordGoTo = (idx: number) => {
      const target = working.cards[idx];
      if (!target) return;
      working = { ...working, currentCardIndex: idx };
      ops.push({ kind: 'goTo', cardId: target.id });
    };
    const env: AsyncEnvironment = {
      persona: btn?.persona ?? '',
      askAgent: async (prompt, persona) => {
        try {
          const r = await hook(prompt, persona);
          if (!r.ok) askFailed = true;
          return r;
        } catch (e) {
          askFailed = true;
          throw e;
        }
      },
      getField(name) {
        return workingCard()?.fields.find((f) => f.name === name)?.text ?? '';
      },
      setField(name, value) {
        const c = workingCard();
        const field = c?.fields.find((f) => f.name === name);
        if (!c || !field) return;
        const r = setFieldText(working, c.id, field.id, value);
        if (!r.ok) return;
        working = r.value;
        ops.push({ kind: 'setField', cardId: c.id, fieldId: field.id, value });
      },
      getButton(name) {
        return workingCard()?.buttons.find((b) => b.name === name)?.name ?? '';
      },
      setButton(_name, _value) { /* no-op for now */ },
      goToCard(target) {
        const idx = typeof target === 'number'
          ? target - 1  // 1-based HyperTalk index → 0-based
          : working.cards.findIndex((c) => c.name === target);
        if (idx >= 0 && idx < working.cards.length) recordGoTo(idx);
      },
      goToNext() {
        const r = navigateNext(working);
        if (r.ok) recordGoTo(r.value.currentCardIndex);
      },
      goToPrev() {
        const r = navigatePrev(working);
        if (r.ok) recordGoTo(r.value.currentCardIndex);
      },
      setVisible(kind, name, visible) {
        const c = workingCard();
        if (!c) return;
        const obj = (kind === 'button' ? c.buttons : c.fields).find((o) => o.name === name);
        if (!obj) return; // Missing object: silent no-op (REQ 4.4).
        const r = setObjectHidden(working, c.id, kind, obj.id, !visible);
        if (!r.ok) return;
        working = r.value;
        ops.push({ kind: 'setHidden', cardId: c.id, objectKind: kind, objectId: obj.id, hidden: !visible });
      },
      getCardCount() {
        return working.cards.length;
      },
      showDialog(message) {
        // Surface answer() calls as script errors for now (they use the same error UI)
        if (isMountedRef.current) setScriptError(message);
      },
    };

    const applyOps = (latest: Stack): Stack => {
      let next = latest;
      for (const op of ops) {
        if (op.kind === 'setField') {
          const r = setFieldText(next, op.cardId, op.fieldId, op.value);
          if (r.ok) next = r.value;
        } else if (op.kind === 'setHidden') {
          const r = setObjectHidden(next, op.cardId, op.objectKind, op.objectId, op.hidden);
          if (r.ok) next = r.value;
        } else {
          const idx = next.cards.findIndex((c) => c.id === op.cardId);
          if (idx >= 0) next = { ...next, currentCardIndex: idx };
        }
      }
      return next;
    };

    try {
      const interpResult = await interpretAsync(parseResult.value, 'mouseUp', env);
      if (!isMountedRef.current) return;
      if (interpResult.kind === 'error' || interpResult.kind === 'stepLimitExceeded') {
        const msg = `Script error (line ${interpResult.error.line ?? '?'}): ${interpResult.error.message}`;
        console.error(msg);
        // Req 10.3: keep changes made before a failed ask-agent statement.
        // Other script errors discard all changes, as before.
        if (askFailed && ops.length > 0) editStack(applyOps);
        setScriptError(msg);
        return;
      }
      if (ops.length > 0) editStack(applyOps);
    } finally {
      pendingRef.current.delete(buttonId);
      removePending(buttonId);
    }
  }

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}
      data-mode={mode}
      data-selected-id={selected?.objectId}
    >
      <MenuBar
        stackName={stack.name}
        currentCardIndex={stack.currentCardIndex}
        totalCards={stack.cards.length}
        onPrev={handlePrev}
        onNext={handleNext}
        mode={mode}
        onToggleMode={handleToggleMode}
        onOpenStack={handleOpenStack}
        onNewStack={handleNewStack}
        onHeightChange={setMenuHeight}
      />
      {restoreCandidate !== null && (
        <RestorePrompt onRestore={handleRestore} onStartFresh={handleStartFresh} />
      )}
      {restoreCandidate === null && dialog === 'open' && (
        <OpenStackDialog
          onSelect={handleSelectEntry}
          onCancel={closeDialog}
          onClose={restoreFocus}
        />
      )}
      {restoreCandidate === null && (dialog === 'confirm-open' || dialog === 'confirm-new') && (
        <ConfirmDialog
          message="You have unsaved changes. Replace the current stack?"
          onContinue={handleConfirmContinue}
          onCancel={closeDialog}
          onClose={restoreFocus}
        />
      )}
      <div style={{ marginTop: menuHeight > 0 ? menuHeight : 'var(--hc-menu-height)', flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {mode === 'author' && (
          <div
            role="toolbar"
            aria-label="Author tools"
            style={{
              display: 'flex',
              gap: 8,
              padding: '4px 8px',
              borderBottom: 'var(--hc-border)',
              background: 'var(--hc-white)',
              fontFamily: 'var(--hc-font)',
            }}
          >
            <button type="button" className="hc-button" style={toolbarButtonStyle} onClick={() => handleAddObject('button')}>Add Button</button>
            <button type="button" className="hc-button" style={toolbarButtonStyle} onClick={() => handleAddObject('field')}>Add Field</button>
            <button type="button" className="hc-button" style={toolbarButtonStyle} disabled={selected === null} onClick={handleDeleteSelected}>Delete Selected</button>
            <button type="button" className="hc-button" style={toolbarButtonStyle} onClick={handleAddCard}>Add Card</button>
            <button type="button" className="hc-button" style={toolbarButtonStyle} onClick={handleDeleteCard}>Delete Card</button>
            <button type="button" className="hc-button" style={toolbarButtonStyle} onClick={handleExport}>Export</button>
            <button type="button" className="hc-button" style={toolbarButtonStyle} ref={importButtonRef} onClick={handleImportClick}>Import</button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              aria-label="Import stack file"
              data-testid="import-file-input"
              hidden
              tabIndex={-1}
              onChange={handleImportFile}
            />
          </div>
        )}
        {mode === 'author' && importError !== null && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 8px',
              border: 'var(--hc-border)',
              background: 'var(--hc-white)',
              color: 'var(--hc-black)',
              fontFamily: 'var(--hc-font)',
            }}
          >
            <span style={{ flex: 1 }}>{importError}</span>
            <button type="button" className="hc-button" style={toolbarButtonStyle} onClick={handleDismissImportError}>Dismiss</button>
          </div>
        )}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
        {/* Card area: everything below the menu bar (and left of the side panel in author mode).
            The padding is the card's margin; CardView fits and centres the card inside it. */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            padding: CARD_AREA_MARGIN,
            boxSizing: 'border-box',
            overflow: 'hidden',
          }}
        >
        <CardView
          stack={stack}
          onFieldChange={handleFieldChange}
          onButtonClick={handleButtonClick}
          mode={mode}
          selectedId={selected?.objectId ?? null}
          onObjectSelect={handleObjectSelect}
          onCanvasBackgroundClick={handleCanvasBackgroundClick}
          onObjectDrag={handleObjectDrag}
          onObjectArrowMove={handleObjectArrowMove}
          pendingButtonIds={pendingAgentButtons}
        />
        </div>
        {mode === 'author' && (
          <SidePanel
            stack={stack}
            cardId={stack.cards[stack.currentCardIndex]?.id ?? ''}
            selected={resolveSelected()}
            onRename={handleRename}
            onFieldText={handleFieldText}
            onScript={handleScript}
            onPersona={handlePersona}
            onMove={handlePanelMove}
            onResize={handlePanelResize}
            error={panelError}
          />
        )}
        </div>
      </div>
      {toolbarError !== null && <p role="alert" className="hc-alert">{toolbarError}</p>}
      {scriptError !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Script Error"
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.5)',
            zIndex: 9999,
            fontFamily: 'var(--hc-font)',
          }}
        >
          <div
            style={{
              background: 'var(--hc-white)',
              border: 'var(--hc-border)',
              padding: '16px 20px',
              maxWidth: '400px',
              width: '90%',
            }}
          >
            <div style={{ fontWeight: 'bold', marginBottom: 8 }}>Script Error</div>
            <div style={{ marginBottom: 16, whiteSpace: 'pre-wrap' }}>{scriptError}</div>
            <button
              className="hc-button"
              onClick={() => setScriptError(null)}
              autoFocus
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BrowseModeApp;
