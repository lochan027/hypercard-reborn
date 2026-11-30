# Design Document: Author Mode

## Overview

Author mode adds a second UI mode to the existing single-page app. The app already renders a Stack in `BrowseModeApp` using `MenuBar` and `CardView`. This feature:

1. Adds pure, immutable editing functions to `src/engine` (a new module `stack-editor.ts`) that add/delete buttons, fields and cards, move objects with clamping, and rename/set text/set script. All return `Result<Stack, EngineError>` and never touch the DOM.
2. Adds a UI layer on top of the existing components: a mode toggle in `MenuBar`, selection state and a drag handler in a new `AuthorModeApp` (or shared container) wrapping `CardView`, a `SidePanel` component with a `ScriptEditor` sub-component, and export/import controls that call `saveStack`/`loadStack` and browser file APIs.

No new runtime dependencies are needed: `fast-check` and `vitest` are already dev dependencies, React and the existing engine cover everything else.

## Architecture

```mermaid
flowchart TD
    subgraph UI["src/ui (React, has DOM)"]
        App[App.tsx]
        MenuBar[MenuBar.tsx]
        CardView[CardView.tsx]
        ButtonComponent
        FieldComponent
        SidePanel[SidePanel.tsx]
        ScriptEditor[ScriptEditor.tsx]
        AuthorApp[AuthorModeApp.tsx / mode state in App]
    end
    subgraph Engine["src/engine (pure, no DOM)"]
        StackEditor[stack-editor.ts]
        StackValidate[stack-validate.ts]
        StackSerialise[stack-serialise.ts]
        Tokenizer[tokenizer.ts]
        Parser[parser.ts]
    end

    App --> MenuBar
    App --> AuthorApp
    AuthorApp --> CardView
    AuthorApp --> SidePanel
    SidePanel --> ScriptEditor
    AuthorApp --> StackEditor
    SidePanel --> StackEditor
    ScriptEditor --> Tokenizer
    ScriptEditor --> Parser
    StackEditor --> StackValidate
    AuthorApp --> StackSerialise
```

`App.tsx` holds the `Mode` ('browse' | 'author') and the `Stack`, and renders either the existing Browse behavior or the new Author behavior around the shared `MenuBar` and `CardView`. Only the top-level container changes; `CardView`, `ButtonComponent`, `FieldComponent` are extended with optional props (selection id, author-mode click/drag handlers) rather than forked.

## Components and Interfaces

### Engine: `src/engine/stack-editor.ts`

Pure functions, each `(stack: Stack, ...) => Result<Stack, EngineError>`. All reuse `validateStack` is unnecessary for routine edits (the functions build well-formed objects directly), but every function is covered by the stateful property test that re-validates after every operation.

```ts
export function addButton(stack: Stack, cardId: string): Result<Stack, EngineError>;
export function addField(stack: Stack, cardId: string): Result<Stack, EngineError>;
export function deleteObject(stack: Stack, cardId: string, objectId: string): Result<Stack, EngineError>;
export function addCard(stack: Stack, afterCardId: string): Result<Stack, EngineError>;
export function deleteCard(stack: Stack, cardId: string): Result<Stack, EngineError>;
export function moveObject(
  stack: Stack, cardId: string, objectId: string, x: number, y: number,
): Result<Stack, EngineError>;
export function renameObject(stack: Stack, cardId: string, objectId: string, name: string): Result<Stack, EngineError>;
export function setFieldTextValue(stack: Stack, cardId: string, fieldId: string, text: string): Result<Stack, EngineError>;
export function setObjectScript(stack: Stack, cardId: string, objectId: string, script: string): Result<Stack, EngineError>;
```

Notes:

- `objectId` lookup checks `card.buttons` then `card.fields`; `renameObject`/`moveObject`/`setObjectScript` work on whichever kind matches the id, so the Side_Panel and drag handler do not need to know the object kind to call them. `setFieldTextValue` only matches fields and errs (`"Field not found"`) if given a button id.
- `addButton`/`addField` generate ids with a small helper (`crypto.randomUUID()`, already runtime-available, no new dependency) and place the new object at a fixed default position `{ x: 16, y: 16 }` (button: 80x24, field: 160x48), which is always inside the 512x342 canvas.
- `renameObject` rejects an empty or all-whitespace name with `err('Name must not be empty')`, per Requirement 3.5.
- `deleteCard` rejects when `stack.cards.length === 1` with `err('A stack must keep at least one card')`; otherwise it removes the card and clamps `currentCardIndex` to stay within `[0, cards.length - 1]`, preferring to keep index pointing at the card now occupying the deleted card's slot (or the new last card if the deleted card was last).
- `moveObject` rounds `x`/`y` to the nearest integer, then clamps: `x` to `[0, 512 - w]`, `y` to `[0, 342 - h]`. If `w > 512` the clamp range is empty, so `x` is forced to `0` (and symmetrically for `h`/`y`), matching Requirement 6.3.
- `addCard` copies `card.backgroundId` from the card identified by `afterCardId` and inserts the new card immediately after it with empty `buttons`/`fields` and no script.

### Engine: `src/engine/index.ts`

Export the new `stack-editor.ts` functions alongside the existing exports.

### UI: `App.tsx` (mode container)

Holds `mode: 'browse' | 'author'` and the `Stack` (replacing the state currently owned by `BrowseModeApp`, or `BrowseModeApp` is extended in place — the design keeps `BrowseModeApp` as the single app component and adds mode branching inside it, to avoid duplicating the script-execution code it already has). Key additions:

- `selectedId: string | null` — id of the selected Button or Field, cleared on mode switch to browse, card change, or deletion of the selected object.
- `importError: string | null`, surfaced with `role="alert"`.
- Handlers `handleAddButton`, `handleAddField`, `handleDeleteSelected`, `handleAddCard`, `handleDeleteCard`, `handleRename`, `handleFieldTextEdit` (author-mode variant), `handleScriptEdit`, `handleMove`, `handleExport`, `handleImport` that call the `stack-editor` functions and `setStack`/`setSelectedId`/`setImportError` based on the `Result`.

### UI: `MenuBar.tsx`

Add a `mode`, `onToggleMode` prop and render a toggle button (`role="switch"`, `aria-checked`, accessible name "Author mode") next to the existing Prev/Next controls. No existing prop is removed, so `BrowseModeApp`'s current usage keeps working with one more prop.

### UI: `CardView.tsx`

Add optional props: `mode`, `selectedId`, `onObjectSelect(objectId)`, `onCanvasBackgroundClick()`, `onObjectDrag(objectId, dx, dy)` (fired on pointer move, in canvas pixels, already divided by `scale`), `onObjectDragEnd()`, `onObjectArrowMove(objectId, dx, dy)`. When `mode === 'author'`, clicking an Object calls `onObjectSelect` instead of the Browse-mode click handler; clicking empty canvas calls `onCanvasBackgroundClick`.

### UI: `ButtonComponent.tsx` / `FieldComponent.tsx`

Add optional props `selected: boolean`, `mode`, `onSelect`, `onDragDelta`, `onArrowMove`. When `selected` is true, render a 2px outline (`outline: 2px solid var(--hc-black)` plus an inset white gap so it reads on both button and field backgrounds — the component already sits on a white canvas, so the 2px solid black outline plus existing border provides contrast on its own; no new color is introduced). Pointer-down on the object (in author mode) starts drag tracking (via a `pointermove`/`pointerup` listener added with `useEffect`, using `setPointerCapture`), computing `dx = (e.clientX - startX) / scale` relative to the pointer at drag start, not a per-event delta, to avoid cumulative rounding — the component passes the live total delta from drag-start position each move, and `App` calls `moveObject` with `startRect.x + dx, startRect.y + dy` each time (so clamping is always applied to the original rect, keeping drags idempotent-safe). Arrow keys (when focused and selected) call `onArrowMove` with ±4 in x or y.

### UI: `SidePanel.tsx` (new)

Props: `stack`, `cardId`, `selected: { kind: 'button'; button: Button } | { kind: 'field'; field: Field } | null`, `onRename`, `onFieldText`, `onScript`, `error: string | null`.

- If `selected` is `null`, renders `<p>Nothing selected</p>`.
- Otherwise renders:
  - A name `<input>` labelled "Name" for a Field and "Name / Label" for a Button (Requirement 3.3), `onChange` calls `onRename`.
  - For a Field only, a text `<textarea>` labelled "Text", `onChange` calls `onFieldText`.
  - A `ScriptEditor` for the script, labelled "Script".
  - If `error` is non-null, a `role="alert"` paragraph showing it (covers Requirement 3.5's error path and doubles as the generic "Stack_Editor operation failed" message bucket for rename/move/delete errors raised while this panel is open).
- Uses the dithered-pattern title bar required by Requirement 9.2 (a repeating 1px black/white SVG or CSS `background-image` with a checkerboard `linear-gradient`, pure black/white, no new asset format).

### UI: `ScriptEditor.tsx` (new)

Props: `value: string`, `onChange(value: string)`, `id`/`aria-label`.

- Renders a flex row: a `<div>` gutter with one line number per `value.split('\n').length`, and a `<textarea className="hc-textarea" style={{fontFamily: 'monospace', ...}}>` for the script text, scrolled together via a shared `onScroll` handler that sets the gutter's `scrollTop` to the textarea's `scrollTop` (Requirement 4.7).
- On every `onChange`, calls `tokenize(value)`; if it errors, status is `` `${error.message} (line ${error.line})` `` (or without the line suffix if `line` is `null`). Otherwise calls `parse(tokens)`; if it errors, same message format. Otherwise, or if `value` is empty, status is `"Script OK"`.
- Renders the status in a `<p role="status">` below the textarea (Requirement 9.6).

### UI: Export / Import controls

Live in the same toolbar as Add/Delete buttons, only in author mode:

- "Export": `onClick` calls `saveStack(stack)`, wraps it in a `Blob([json], {type: 'application/json'})`, creates an `<a>` with `URL.createObjectURL`, sets `download = `${stack.name || 'stack'}.json``, clicks it, then revokes the URL. Pure DOM/Blob API, no dependency needed.
- "Import": a visually-hidden `<input type="file" accept="application/json">` triggered by a visible "Import" button (`onClick` calls `inputRef.current.click()`), so the control stays keyboard operable and styleable. `onChange` reads `e.target.files[0]` with `FileReader.readAsText`, and on `onload` calls a pure helper `importStackFromText(text): Result<Stack, EngineError>` (just `loadStack(text)`, kept as a named function so the property test can call the exact function the UI uses) and updates state from the `Result`; `onerror` sets `importError` to a fixed "Could not read the file." message.

## Data Models

No changes to `src/engine/stack-types.ts`. Author mode only adds UI-local state:

```ts
type Mode = 'browse' | 'author';

interface Selection {
  cardId: string;
  objectId: string;
  kind: 'button' | 'field';
}
```

`Mode` and `Selection | null` live in the top-level app component's `useState`, alongside the existing `stack` and `scriptError` state.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Editing operations preserve stack validity

For any valid Stack and any sequence of `addButton`, `addField`, `deleteObject`, `addCard`, `deleteCard` and `moveObject` calls drawn from that stack's current cards/objects (skipping calls whose target id no longer exists), every intermediate Stack produced by an `ok` result SHALL be accepted by `validateStack`.

**Validates: Requirements 5.2, 5.3, 5.4, 5.6, 5.7, 5.10, 6.2, 6.4**

### Property 2: Adding an object increases the object count by one and keeps ids unique

For any valid Stack and any Card in it, calling `addButton` (resp. `addField`) on that Card SHALL produce a Stack whose `buttons` (resp. `fields`) array on that Card has exactly one more element than before, whose new element's `id` does not equal any pre-existing id on that Card, and whose rect fits within the 512 by 342 canvas.

**Validates: Requirements 5.2, 5.3**

### Property 3: Deleting an existing object removes exactly that object

For any valid Stack with at least one Button or Field on its current Card, calling `deleteObject` with that object's id SHALL produce a Stack whose current Card no longer contains an object with that id, and whose other objects and cards are unchanged.

**Validates: Requirements 5.4**

### Property 4: Adding a card inserts one card after the current card with the same background

For any valid Stack and any existing Card id, calling `addCard` with that id SHALL produce a Stack with exactly one more Card than before, where the new Card is positioned immediately after the referenced Card and has the same `backgroundId` as the referenced Card.

**Validates: Requirements 5.6**

### Property 5: Deleting a card is allowed above one card and refused at one card

For any valid Stack with more than one Card, calling `deleteCard` with the current Card's id SHALL produce a Stack with exactly one fewer Card and a `currentCardIndex` within the bounds of the remaining Cards. For any valid Stack with exactly one Card, calling `deleteCard` SHALL return an error and leave the Stack unchanged.

**Validates: Requirements 5.7, 5.8**

### Property 6: Moving an object clamps its position to the canvas and preserves its size

For any valid Stack, any Button or Field on its current Card, and any requested `x`, `y` (including negative, fractional, and far-out-of-range values), calling `moveObject` with that `x`, `y` SHALL produce a Stack where the moved object's rect satisfies `0 <= x`, `0 <= y`, `x + w <= 512`, `y + h <= 342`, `x` and `y` are integers, and `w` and `h` are unchanged from before the move.

**Validates: Requirements 6.2, 6.3, 6.4**

### Property 7: Renaming rejects empty names

For any valid Stack and any existing Button or Field, calling `renameObject` with a name that is empty or made only of whitespace SHALL return an error and leave the Stack unchanged.

**Validates: Requirements 3.5**

### Property 8: Export then import round-trips

For any valid Stack, calling `importStackFromText(saveStack(stack))` SHALL return an `ok` result whose value is deeply equal to the original Stack.

**Validates: Requirements 7.3**

### Property 9: Import never throws and always resolves to a valid stack or a reported error

For any string, including strings that are not JSON and JSON that is not a valid Stack, calling `importStackFromText` SHALL not throw, and SHALL return either an `ok` result containing a Stack that `validateStack` accepts, or an `err` result containing a non-empty message.

**Validates: Requirements 8.4, 8.6**

## Property Reflection

- Properties 2 and 3 (add/delete object) and Property 4 (add card) and Property 5 (delete card) are the concrete, operation-specific checks; Property 1 is the broader stateful sequence check the user's test list requires (mixed operations in any order stay valid). Both are kept: Property 1 catches interaction effects across operations (e.g. deleting an object a subsequent move targets), which the single-operation properties 2–6 cannot catch on their own.
- Property 6 already folds in the "oversized object pinned to 0" edge case and the "size unchanged" check (originally separate acceptance criteria 6.3 and 6.4), since both are just boundary behaviors of the same clamp function.
- A property for "moving a nonexistent object errors" was considered and dropped as a standalone PBT per the prework notes; it is covered by a unit test instead, since id-not-found is a single deterministic branch that doesn't benefit from 100 random inputs.
- Property 9 subsumes the narrower "invalid JSON doesn't crash" requirement and the "well-formed-but-invalid-stack JSON" requirement under one generator that mixes both kinds of bad input plus valid Stack JSON (which must round-trip per Property 8), rather than writing two overlapping never-throws properties.

## Error Handling

- Every `stack-editor.ts` function returns `Result<Stack, EngineError>` and never throws; callers in the UI branch on `result.ok` and, on failure, keep the existing `stack` state and surface `result.error.message` (Side_Panel `error` prop for rename/text/script edits on the current selection, a shared `toolbarError` state with `role="alert"` for add/delete/move/card actions triggered from the toolbar).
- `importStackFromText` (a thin wrapper over `loadStack`) is the single choke point for import correctness: it already returns a `Result` and is written so it cannot throw (JSON.parse failures are caught inside `loadStack`); the UI's `FileReader.onerror` path covers the one additional failure mode (the file itself cannot be read), which is outside `loadStack`'s responsibility.
- The `ScriptEditor` never throws on bad scripts: `tokenize`/`parse` already return `Result`, and the status line just renders whichever error message/line it gets, including when `value` is empty (treated as the trivial "Script OK" case per Requirement 4.6, since an empty script tokenizes and parses successfully).
- Drag handling guards against a dragged object being deleted mid-drag (e.g. via a stray "Delete Selected" activation racing a pointer-held drag): `onObjectDrag`/`moveObject` calls with a stale `objectId` simply return `err('Object not found')` from `moveObject`, which the drag handler ignores (keeps the last good `stack`), ending the drag cleanly on the next `pointerup`.

## Testing Strategy

**Unit and integration tests** (Vitest + Testing Library, following the existing `src/ui/__tests__` and `src/engine/__tests__` patterns):

- `stack-editor.test.ts`: one or two concrete examples per function (happy path and the specific documented error, e.g. delete-last-card, rename-to-empty-string, move-nonexistent-object), mirroring the style of `stack-validate.test.ts`.
- `MenuBar.test.tsx` (extend existing): toggle renders, reflects `mode`, keyboard-activatable, calls `onToggleMode`.
- New `AuthorMode.test.tsx` (or extend `BrowseModeApp.test.tsx`): mode switch hides/shows Side_Panel and toolbar; selecting an object shows it in the Side_Panel; clicking empty canvas clears selection; switching to browse clears selection; author-mode button click does not run the button's script; Add Button/Add Field/Delete Selected/Add Card/Delete Card wire through to a visible stack change; "Delete Selected" is disabled with no selection; arrow-key move on a selected object changes its rendered position by 4px (scaled); Export triggers a download with the expected filename and content (mock `URL.createObjectURL`); Import success replaces the stack and clears any error; Import failure (mocked bad file) shows the `role="alert"` message and leaves the stack unchanged; dismissing the import error returns focus to the Import button.
- `ScriptEditor.test.tsx`: line-number gutter count matches line count; a valid script shows "Script OK"; a tokenizer-error script and a parser-error script each show their message and line number; empty script shows "Script OK"; gutter scrolls with the textarea.
- Accessibility spot-checks (extending the existing pattern, e.g. `browse-mode-checklist.test.tsx`): every toolbar control and the mode toggle have accessible names, are reachable by Tab, and show a focus outline class/style; Script_Status uses `role="status"`; Import_Error uses `role="alert"`.

**Property-based tests** (fast-check, ≥100 runs each, tagged with the design property they check), placed under `src/engine/__tests__/stack-editor.property.test.ts` and `src/engine/__tests__/stack-io.property.test.ts`, following the arbitrary style already used in `stack-serialise.property.test.ts`:

- **Feature: author-mode, Property 1**: generate a valid Stack plus a random finite sequence of editing calls (each call picks a random existing card/object id where required, or is skipped if none exists); after each `ok` step, assert `validateStack(stack).ok`.
- **Feature: author-mode, Property 2**: `addButton`/`addField` grow the right array by 1, with a fresh unique id and an in-bounds rect.
- **Feature: author-mode, Property 3**: `deleteObject` on an existing id removes only that object.
- **Feature: author-mode, Property 4**: `addCard` inserts one card right after the reference card with its `backgroundId`.
- **Feature: author-mode, Property 5**: `deleteCard` behavior above and at the one-card floor.
- **Feature: author-mode, Property 6**: `moveObject` with arbitrary (including out-of-range and fractional) `x`/`y` always yields an in-bounds, integer, size-preserving rect.
- **Feature: author-mode, Property 7**: `renameObject` with empty/whitespace-only names always errors and leaves the stack unchanged.
- **Feature: author-mode, Property 8**: `importStackFromText(saveStack(stack))` round-trips to a deeply-equal stack, for arbitrary valid stacks (reusing the `validStackArb` style from `stack-serialise.property.test.ts`).
- **Feature: author-mode, Property 9**: `importStackFromText` never throws for arbitrary strings (mixing `fc.string()`, valid-stack JSON, and structurally-broken JSON) and always returns `ok` with a stack `validateStack` accepts, or `err` with a non-empty message.
