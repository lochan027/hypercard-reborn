# Implementation Plan: Author Mode

## Overview

Convert the author-mode design into incremental coding steps. Engine edit operations and their property tests come first (pure, no UI dependency), then the import helper and its round-trip/never-throws properties, then the UI layer (mode toggle, selection, side panel, script editor, drag, toolbar actions, export/import wiring), then accessibility checks and a final checkpoint.

## Tasks

- [x] 1. Implement engine stack-editing operations
  - Create `src/engine/stack-editor.ts` with `addButton`, `addField`, `deleteObject`, `addCard`, `deleteCard`, `moveObject`, `renameObject`, `setFieldTextValue`, `setObjectScript`, each `(stack, ...) => Result<Stack, EngineError>` as specified in the design's Components and Interfaces section
  - Implement id generation via `crypto.randomUUID()`, default rects for new buttons (80x24) and fields (160x48) at `{x:16,y:16}`, the empty/whitespace-name rejection in `renameObject`, the one-card floor in `deleteCard`, and the round-and-clamp logic in `moveObject`
  - Export the new functions from `src/engine/index.ts`
  - _Requirements: 3.5, 5.2, 5.3, 5.4, 5.6, 5.7, 5.8, 6.2, 6.3, 6.4, 6.6_

  - [x] 1.1 Write unit tests for stack-editor edge cases and examples
    - Cover: delete-last-card error, rename-to-empty/whitespace error, move-nonexistent-object error, add-button/add-field happy path, delete-card happy path, add-card background inheritance
    - _Requirements: 3.5, 5.4, 5.6, 5.7, 5.8, 6.6_

  - [x] 1.2 Write property test for adding an object
    - **Property 2: Adding an object increases the object count by one and keeps ids unique**
    - **Validates: Requirements 5.2, 5.3**

  - [x] 1.3 Write property test for deleting an object
    - **Property 3: Deleting an existing object removes exactly that object**
    - **Validates: Requirements 5.4**

  - [x] 1.4 Write property test for adding a card
    - **Property 4: Adding a card inserts one card after the current card with the same background**
    - **Validates: Requirements 5.6**

  - [x] 1.5 Write property test for deleting a card
    - **Property 5: Deleting a card is allowed above one card and refused at one card**
    - **Validates: Requirements 5.7, 5.8**

  - [x] 1.6 Write property test for moving an object
    - **Property 6: Moving an object clamps its position to the canvas and preserves its size**
    - **Validates: Requirements 6.2, 6.3, 6.4**

  - [x] 1.7 Write property test for renaming
    - **Property 7: Renaming rejects empty names**
    - **Validates: Requirements 3.5**

- [x] 2. Checkpoint - Ensure engine tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. Add stateful sequence property test across editing operations
  - Write `src/engine/__tests__/stack-editor.property.test.ts` combining a generated valid stack with a random finite sequence of `addButton`/`addField`/`deleteObject`/`addCard`/`deleteCard`/`moveObject` calls (skipping calls whose target id no longer exists), asserting every `ok` result passes `validateStack`
  - _Requirements: 5.2, 5.3, 5.4, 5.6, 5.7, 5.10, 6.2, 6.4_

  - [x] 3.1 Tag and finalize the stateful property test
    - **Property 1: Editing operations preserve stack validity**
    - **Validates: Requirements 5.2, 5.3, 5.4, 5.6, 5.7, 5.10, 6.2, 6.4**

- [x] 4. Implement the import helper and export/import round-trip behavior
  - Add `importStackFromText(text: string): Result<Stack, EngineError>` to `src/engine/stack-serialise.ts` (or a thin wrapper re-exported from `src/engine/index.ts`) delegating to `loadStack`
  - _Requirements: 7.3, 8.2, 8.4, 8.6_

  - [x] 4.1 Write property test for export/import round-trip
    - **Property 8: Export then import round-trips**
    - **Validates: Requirements 7.3**

  - [x] 4.2 Write property test for import never throwing
    - **Property 9: Import never throws and always resolves to a valid stack or a reported error**
    - **Validates: Requirements 8.4, 8.6**

- [x] 5. Checkpoint - Ensure all engine and import tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Add the mode toggle to MenuBar
  - Add `mode` and `onToggleMode` props to `src/ui/MenuBar.tsx`, rendering a `role="switch"` button with `aria-checked` and an accessible name, keyboard-activatable with Enter/Space (native `<button>` already provides this), styled with existing `--hc-*` tokens
  - _Requirements: 1.1, 1.2, 9.3, 9.4, 9.5_

  - [x] 6.1 Write unit tests for the mode toggle
    - Toggle renders current mode, calls `onToggleMode` on click and on Enter/Space, has an accessible name
    - _Requirements: 1.1, 1.2_

- [x] 7. Add mode and selection state to the app container
  - In `src/ui/BrowseModeApp.tsx`, add `mode: 'browse' | 'author'` state (default `'browse'`), `selected: Selection | null` state, and `toolbarError: string | null` state
  - Wire `MenuBar`'s new props to this state; clear `selected` on mode switch to `'browse'` and on card navigation (`handleNext`/`handlePrev`)
  - Guard the existing button-click script execution so it only runs `WHILE mode === 'browse'`
  - _Requirements: 1.3, 1.4, 1.5, 2.5_

  - [x] 7.1 Write unit tests for mode and selection lifecycle
    - Switching to author mode leaves browse behavior unaffected when switched back; clicking a button in author mode does not execute its script; switching to browse clears an existing selection; navigating cards clears selection
    - _Requirements: 1.3, 1.4, 1.5, 2.5_

- [x] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Add selection and outline rendering to CardView and object components
  - Add `mode`, `selectedId`, `onObjectSelect`, `onCanvasBackgroundClick` props to `src/ui/CardView.tsx`; add `selected`, `mode`, `onSelect` props to `src/ui/ButtonComponent.tsx` and `src/ui/FieldComponent.tsx`, rendering a 2px black outline when `selected` is true
  - In author mode, clicking an object calls `onObjectSelect(objectId)` instead of the browse-mode handler; clicking the canvas background calls `onCanvasBackgroundClick()`; Enter/Space on a focused object also calls `onObjectSelect`
  - Wire `BrowseModeApp` to set/clear `selected` from these callbacks and delete-on-click-elsewhere logic
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 9.3, 9.4_

  - [x] 9.1 Write unit tests for selection interactions
    - Clicking a button/field selects it and shows the outline; Enter/Space on a focused object selects it; clicking empty canvas clears selection; selected object has a visible focus outline
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 10. Implement the Side Panel
  - Create `src/ui/SidePanel.tsx` per the design: "Nothing selected" message when `selected` is null; name input (labelled "Name / Label" for buttons, "Name" for fields); text textarea for fields only; dithered-pattern title bar using an existing-token checkerboard background; `role="alert"` error display
  - Wire `onRename`/`onFieldText` in `BrowseModeApp` to call `renameObject`/`setFieldTextValue` and update `stack` or `toolbarError`/panel error on failure
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8, 9.1, 9.2, 9.5_

  - [x] 10.1 Write unit tests for the Side Panel
    - Shows "Nothing selected" with no selection; shows correct label for a button vs. a field; editing name calls `renameObject` and updates the stack; editing field text calls `setFieldTextValue`; empty name shows the error message and leaves the stack unchanged
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8_

- [x] 11. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Implement the Script Editor with live parse feedback
  - Create `src/ui/ScriptEditor.tsx` per the design: monospace textarea, line-number gutter kept in sync with scroll, live `tokenize`/`parse` on every change, `role="status"` status line showing "Script OK" or the tokenizer/parser error with its line number, "Script OK" for an empty script
  - Mount `ScriptEditor` inside `SidePanel`, wired to `onScript` calling `setObjectScript`
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 9.1, 9.5, 9.6_

  - [x] 12.1 Write unit tests for the Script Editor
    - Gutter line count matches script line count; valid script shows "Script OK"; a tokenizer-error script shows its message and line; a parser-error script shows its message and line; empty script shows "Script OK"; gutter scroll follows textarea scroll
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

- [x] 13. Implement the author-mode toolbar (add/delete controls)
  - Add toolbar buttons "Add Button", "Add Field", "Delete Selected", "Add Card", "Delete Card" shown only in author mode, wired to `addButton`/`addField`/`deleteObject`/`addCard`/`deleteCard`; new buttons/fields become the selection; "Delete Selected" is disabled when nothing is selected; failures (e.g. delete-last-card) set `toolbarError` shown with `role="alert"`
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 9.1, 9.3, 9.4, 9.5_

  - [x] 13.1 Write unit tests for the toolbar
    - Each button is shown only in author mode and is keyboard-activatable; Add Button/Add Field select the new object; Delete Selected removes the object and is disabled with no selection; Add Card/Delete Card update the card count and index; deleting the last card shows the error and leaves the stack unchanged
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9_

- [x] 14. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Implement dragging and arrow-key movement
  - Add pointer-drag tracking to `ButtonComponent`/`FieldComponent` (pointerdown starts tracking the drag-start rect and pointer position; pointermove computes the live delta divided by the current canvas scale and calls `onObjectDrag`; pointerup ends tracking), calling `moveObject` from the drag-start rect each move so clamping is always applied freshly; dragging an object also selects it
  - Add arrow-key handling (4px step, same clamping) on a focused, selected object
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

  - [x] 15.1 Write unit tests for dragging and arrow-key movement
    - Dragging an object updates its rendered position by the pointer delta divided by scale and selects it; dragging to beyond the canvas edge clamps the position; arrow key on a selected, focused object moves it by 4px with the same clamping
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

- [x] 16. Implement export
  - Add an "Export" button (author mode only) that calls `saveStack`, builds a `Blob`, and triggers a download named `${stack.name}.json` via an object URL, then revokes the URL
  - _Requirements: 7.1, 7.2, 9.1, 9.3, 9.4, 9.5_

  - [x] 16.1 Write unit test for export
    - Activating Export triggers a download with the expected filename and JSON content equal to `saveStack(stack)` (mocking `URL.createObjectURL`/`revokeObjectURL`)
    - _Requirements: 7.1, 7.2_

- [x] 17. Implement import
  - Add a hidden file input and visible "Import" button (author mode only); on file selection, read the file with `FileReader.readAsText`, call `importStackFromText` on success, and set `importError` on a read failure or an `err` result; on success, replace `stack`, clear `selected`, and clear `importError`
  - Show `importError` in a `role="alert"` element with a visible dismiss action that returns focus to the "Import" button
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.7, 9.1, 9.3, 9.4, 9.5, 9.6_

  - [x] 17.1 Write unit tests for import
    - Choosing a valid stack file replaces the stack and clears any error; choosing an invalid-JSON or invalid-stack file shows the error and leaves the stack unchanged; a simulated file-read failure shows the "could not be read" message; dismissing the error hides it and refocuses the Import button
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.7_

- [x] 18. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 19. Verify retro styling and keyboard accessibility across author-mode UI
  - Audit the toggle, toolbar buttons, Side Panel inputs, Script Editor, and Import_Error against the `--hc-*` tokens and 2px border/focus-outline conventions already used in `retro.css`; ensure every control has an accessible name and a Tab-reachable, visibly focus-outlined state
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

  - [x] 19.1 Write accessibility unit tests
    - Every author-mode control (toggle, toolbar buttons, name/text inputs, Script Editor, Export/Import buttons) has an accessible name and is reachable via Tab; Script_Status uses `role="status"`; Import_Error uses `role="alert"`
    - _Requirements: 9.3, 9.4, 9.5, 9.6_

- [x] 20. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional property tests and can be skipped for a faster MVP; unit test sub-tasks (not marked `*`) are part of the core implementation and must be completed.
- Property tests use fast-check with a minimum of 100 iterations and are tagged with their design property number, per the Testing Strategy in design.md.
- Checkpoints give natural pause points to confirm behavior before moving to the next layer (engine → mode/selection plumbing → side panel/script editor → toolbar actions → drag/export/import → accessibility pass).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3.1"] },
    { "id": 3, "tasks": ["4.1", "4.2"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6.1"] },
    { "id": 6, "tasks": ["7.1"] },
    { "id": 7, "tasks": ["8"] },
    { "id": 8, "tasks": ["9.1"] },
    { "id": 9, "tasks": ["10.1"] },
    { "id": 10, "tasks": ["11"] },
    { "id": 11, "tasks": ["12.1"] },
    { "id": 12, "tasks": ["13.1"] },
    { "id": 13, "tasks": ["14"] },
    { "id": 14, "tasks": ["15.1"] },
    { "id": 15, "tasks": ["16.1"] },
    { "id": 16, "tasks": ["17.1"] },
    { "id": 17, "tasks": ["18"] },
    { "id": 18, "tasks": ["19.1"] },
    { "id": 19, "tasks": ["20"] }
  ]
}
```
