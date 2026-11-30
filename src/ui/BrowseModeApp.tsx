import { useState } from 'react';
import {
  navigateNext,
  navigatePrev,
  setFieldText,
  dispatchMessage,
  tokenize,
  parse,
  interpret,
} from '../engine/index';
import type { Stack } from '../engine/index';
import type { Environment } from '../engine/index';
import { sampleStack } from './sample-stack';
import { MenuBar } from './MenuBar';
import CardView from './CardView';

function BrowseModeApp(): JSX.Element {
  const [stack, setStack] = useState<Stack>(sampleStack);
  const [scriptError, setScriptError] = useState<string | null>(null);

  function handleNext(): void {
    const result = navigateNext(stack);
    if (result.ok) {
      setStack(result.value);
    }
  }

  function handlePrev(): void {
    const result = navigatePrev(stack);
    if (result.ok) {
      setStack(result.value);
    }
  }

  function handleFieldChange(cardId: string, fieldId: string, text: string): void {
    const result = setFieldText(stack, cardId, fieldId, text);
    if (result.ok) {
      setStack(result.value);
    }
  }

  function handleButtonClick(cardId: string, buttonId: string): void {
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
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <MenuBar
        stackName={stack.name}
        currentCardIndex={stack.currentCardIndex}
        totalCards={stack.cards.length}
        onPrev={handlePrev}
        onNext={handleNext}
      />
      <div style={{ marginTop: 'var(--hc-menu-height)', flex: 1, overflow: 'hidden' }}>
        <CardView
          stack={stack}
          onFieldChange={handleFieldChange}
          onButtonClick={handleButtonClick}
        />
      </div>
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
