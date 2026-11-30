import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { CSSProperties } from 'react';
import {
  navigateNext,
  navigatePrev,
  setFieldText,
  dispatchMessage,
  tokenize,
  parse,
  interpret,
  renameObject,
  setFieldTextValue,
  setObjectScript,
  addButton,
  addField,
  deleteObject,
  addCard,
  deleteCard,
  moveObject,
  saveStack,
  importStackFromText,
} from '../engine/index';
import type { Stack } from '../engine/index';
import type { Environment } from '../engine/index';
import { sampleStack } from './sample-stack';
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

function BrowseModeApp(): JSX.Element {
  const [stack, setStack] = useState<Stack>(sampleStack);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('browse');
  const [selected, setSelected] = useState<Selection | null>(null);
  const [toolbarError, setToolbarError] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importButtonRef = useRef<HTMLButtonElement>(null);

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
      setStack(result.value);
      setPanelError(null);
    } else {
      setPanelError(result.error.message);
    }
  }

  function handleFieldText(text: string): void {
    if (!selected) return;
    const result = setFieldTextValue(stack, selected.cardId, selected.objectId, text);
    if (result.ok) {
      setStack(result.value);
      setPanelError(null);
    } else {
      setPanelError(result.error.message);
    }
  }

  function handleScript(script: string): void {
    if (!selected) return;
    const result = setObjectScript(stack, selected.cardId, selected.objectId, script);
    if (result.ok) {
      setStack(result.value);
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
    setStack(result.value);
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
    setStack(result.value);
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
    setStack(result.value);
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
    setStack(result.value);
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
        setStack(result.value);
        setSelected(null);
        setToolbarError(null);
        setPanelError(null);
        setImportError(null);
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
    if (result.ok) setStack(result.value);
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
      setStack(result.value);
    }
  }

  function handleButtonClick(cardId: string, buttonId: string): void {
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

    // Build environment that mutates stack state via React setters.
    let currentStack = stack;
    const env: Environment = {
      getField(name) {
        const c = currentStack.cards[currentStack.currentCardIndex];
        return c?.fields.find((f) => f.name === name)?.text ?? '';
      },
      setField(name, value) {
        const c = currentStack.cards[currentStack.currentCardIndex];
        if (!c) return;
        const field = c.fields.find((f) => f.name === name);
        if (!field) return;
        const r = setFieldText(currentStack, c.id, field.id, value);
        if (r.ok) { currentStack = r.value; }
      },
      getButton(name) {
        const c = currentStack.cards[currentStack.currentCardIndex];
        return c?.buttons.find((b) => b.name === name)?.name ?? '';
      },
      setButton(_name, _value) { /* no-op for now */ },
      goToCard(target) {
        const idx = typeof target === 'number'
          ? target - 1  // 1-based HyperTalk index → 0-based
          : currentStack.cards.findIndex((c) => c.name === target);
        if (idx >= 0 && idx < currentStack.cards.length) {
          currentStack = { ...currentStack, currentCardIndex: idx };
        }
      },
      goToNext() {
        const r = navigateNext(currentStack);
        if (r.ok) { currentStack = r.value; }
      },
      goToPrev() {
        const r = navigatePrev(currentStack);
        if (r.ok) { currentStack = r.value; }
      },
      showDialog(message) {
        // Surface answer() calls as script errors for now (they use the same error UI)
        setScriptError(message);
      },
    };

    // Execute
    const interpResult = interpret(parseResult.value, 'mouseUp', env);
    if (interpResult.kind === 'error' || interpResult.kind === 'stepLimitExceeded') {
      const msg = `Script error (line ${interpResult.error.line ?? '?'}): ${interpResult.error.message}`;
      console.error(msg);
      setScriptError(msg);
      return;
    }

    // Commit any stack mutations produced during execution.
    setStack(currentStack);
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
      />
      <div style={{ marginTop: 'var(--hc-menu-height)', flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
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
        <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div style={{ flex: 1, overflow: 'hidden' }}>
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
