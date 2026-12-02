# Implementation Plan: Stack Library

## Overview

Engine and storage pieces first (pure and testable), then the registry, then the UI (dialogs, menu actions, wiring), then a final check.

## Tasks

- [x] 1. Add `createBlankStack` to the engine
  - Create `src/engine/stack-new.ts` and export it from `src/engine/index.ts`
  - Must not import React or touch the DOM
  - _Requirements: 2.5_

  - [x] 1.1 Write unit and property tests for `createBlankStack`
    - Output passes `validateStack` and has one card with no buttons or fields, for any timestamp string argument
    - _Requirements: 2.5_

- [x] 2. Create the registry
  - Create `src/ui/stacks/registry.ts` with `StackEntry`, `stackRegistry` (sample stack only) and `defaultStack`
  - Use `defaultStack` as the initial stack in `BrowseModeApp`
  - _Requirements: 1.3, 1.6, 1.7_

  - [x] 2.1 Write the registry test (Property 3)
    - Every entry passes `validateStack`, ids are unique, sample stack present
    - _Requirements: 1.6, 1.7_

- [x] 3. Implement `src/ui/stack-storage.ts`
  - `saveToStorage`, `loadFromStorage`, `clearStorage`, all try/catch, injectable `StorageLike`
  - Remove corrupt or invalid entries on read
  - _Requirements: 3.3, 5.1, 5.2, 5.3_

  - [x] 3.1 Write property test for save/load round-trip (Property 1)
    - _Requirements: 3.1, 5.1_

  - [x] 3.2 Write property test for bad storage (Property 2, storage part)
    - Arbitrary strings, wrong-shape JSON, mutated stacks, throwing storage
    - _Requirements: 5.2, 5.3, 5.4_

- [x] 4. Implement `useAutosave`
  - 500 ms debounce, cancel on cleanup, `enabled` gate
  - _Requirements: 3.1, 3.2, 3.4, 3.5_

  - [x] 4.1 Write unit tests with fake timers
    - One write for several edits, no write when disabled, unmount cancels, throwing `setItem` is safe
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 5. Build `LibraryDialogs.tsx`
  - `RestorePrompt`, `OpenStackDialog`, `ConfirmDialog` in the 1-bit style
  - Focus on open, Tab trap, Escape handling, native buttons
  - _Requirements: 1.2, 4.1, 4.4, 6.1, 6.2, 6.3_

  - [x] 5.1 Write unit tests for the dialogs
    - Roles, labels, focus, keyboard activation, Escape
    - _Requirements: 4.4, 6.2, 6.3_

- [x] 6. Add menu actions to `MenuBar`
  - Optional `onOpenStack` and `onNewStack` props, same button style as the mode toggle
  - _Requirements: 1.1, 2.1, 6.1, 6.2_

- [x] 7. Wire everything into `BrowseModeApp`
  - Add `dirty`, dialog state, restore candidate and autosave enablement; add `replaceStack` and `editStack` helpers
  - Clear `dirty` on open, new, restore and export
  - Focus returns to the opening control on close
  - _Requirements: 1.4, 1.5, 2.2, 2.3, 2.4, 2.6, 3.5, 4.1, 4.2, 4.3, 4.5, 5.2, 6.3_

  - [x] 7.1 Write integration tests for the app
    - Restore prompt flows, Open Stack, New Stack with and without Dirty, autosave after an edit
    - _Requirements: 1.2, 1.4, 1.5, 2.2, 2.3, 2.4, 4.1, 4.2, 4.3, 4.5_

  - [x] 7.2 Write property test for app resilience (Property 2, app part)
    - Mount with arbitrary bad storage: no throw, default stack, no prompt
    - _Requirements: 5.2, 5.4_

- [x] 8. Final checkpoint
  - Run `npm run build` and `npm test`; ask the user if questions arise.

## Notes

- Property tests use fast-check with a minimum of 100 iterations and are tagged with their design property number.
- Existing tests that render `BrowseModeApp` may need `localStorage` cleared in `beforeEach` so a saved stack from another test does not trigger the prompt.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2", "3"] },
    { "id": 1, "tasks": ["1.1", "2.1", "3.1", "3.2", "4", "5", "6"] },
    { "id": 2, "tasks": ["4.1", "5.1", "7"] },
    { "id": 3, "tasks": ["7.1", "7.2"] },
    { "id": 4, "tasks": ["8"] }
  ]
}
```
