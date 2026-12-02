# Design Document: Stack Library

## Overview

This feature adds a File menu (Open Stack..., New Stack), autosave, and a restore prompt to the existing `BrowseModeApp`. Pure logic goes in `src/engine` (no React or DOM). Everything that touches `localStorage` goes in `src/ui`.

No new runtime dependencies are needed.

## Architecture

```mermaid
flowchart TD
    subgraph UI["src/ui (React, has DOM)"]
        App[BrowseModeApp.tsx]
        MenuBar[MenuBar.tsx]
        Dialog[LibraryDialogs.tsx]
        Storage[stack-storage.ts]
        Registry[stacks/registry.ts]
        Sample[sample-stack.ts]
    end
    subgraph Engine["src/engine (pure, no DOM)"]
        Blank[stack-new.ts createBlankStack]
        Validate[stack-validate.ts]
        Serialise[stack-serialise.ts]
    end
    App --> MenuBar
    App --> Dialog
    App --> Storage
    App --> Registry
    Registry --> Sample
    Storage --> Serialise
    Serialise --> Validate
    App --> Blank
```

## Components and Interfaces

### Engine: `src/engine/stack-new.ts` (new)

```ts
export function createBlankStack(now?: string): Stack;
```

Returns a stack with ids from `crypto.randomUUID()` (as `stack-editor.ts` already does), name "Untitled", one background, one card with empty `buttons` and `fields`, `currentCardIndex` 0, and `metadata` timestamps set to `now ?? new Date().toISOString()`. The result passes `validateStack`. Exported from `src/engine/index.ts`.

### UI: `src/ui/stacks/registry.ts` (new)

```ts
export interface StackEntry { id: string; name: string; stack: Stack }
export const stackRegistry: readonly StackEntry[] = [
  { id: 'welcome', name: sampleStack.name, stack: sampleStack },
];
export const defaultStack: Stack = sampleStack;
```

This is the only file that lists built-in stacks. The demo-stacks spec adds entries here. UI code reads `stackRegistry` and never names a stack directly. `BrowseModeApp` takes its initial stack from `defaultStack`.

### UI: `src/ui/stack-storage.ts` (new)

```ts
export const STORAGE_KEY = 'hypercard-reborn:stack';
export function saveToStorage(stack: Stack, storage?: StorageLike): boolean;
export function loadFromStorage(storage?: StorageLike): Stack | null;
export function clearStorage(storage?: StorageLike): void;
```

`StorageLike` is `Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>`. The default is `globalThis.localStorage`, read inside the try block so that a missing or throwing `localStorage` is handled. Every function wraps its body in try/catch and never throws.

- `saveToStorage` uses `saveStack` and returns `false` on any error.
- `loadFromStorage` uses `loadStack`. It returns `null` for a missing entry, invalid JSON or a validation failure. For the last two it also calls `removeItem` (inside its own try/catch).

### UI: `src/ui/useAutosave.ts` (new)

```ts
export function useAutosave(stack: Stack, enabled: boolean, delayMs = 500): void;
```

An effect keyed on `stack` and `enabled`. When `enabled`, it sets a timer for `delayMs` that calls `saveToStorage(stack)`. The cleanup clears the timer, which gives the debounce and the unmount cancel. `enabled` is false until the restore prompt has been answered (or there was nothing to restore), so the initial Default_Stack is never written.

### UI: `src/ui/LibraryDialogs.tsx` (new)

Three small modal components with `role="dialog"`, `aria-modal`, `aria-labelledby`, native `<button>` elements, focus moved to the first button on open, Tab kept inside the dialog, and Escape handling:

- `RestorePrompt` ("Restore", "Start fresh"; Escape = Start fresh).
- `OpenStackDialog` (one button per `stackRegistry` entry, plus "Cancel").
- `ConfirmDialog` (message, "Continue", "Cancel"; used by Open and New when Dirty).

Styling uses the existing CSS variables in `retro.css` (`--hc-black`, `--hc-white`, `--hc-border`, `--hc-font`) and a dithered backdrop. No colors beyond black and white.

### UI: `MenuBar.tsx`

Adds optional props `onOpenStack?: () => void` and `onNewStack?: () => void`, rendered as two buttons in the same style as the existing mode toggle. Existing tests that render `MenuBar` without these props are unaffected.

### UI: `BrowseModeApp.tsx`

New state:

- `dirty: boolean`. Set to true by every edit that calls `setStack` from author actions (and field text edits). Set to false when a stack is opened, created, restored or exported.
- `dialog: null | 'open' | 'confirm-open' | 'confirm-new'` and the pending entry for confirm-open.
- `restoreCandidate: Stack | null`, set once at mount from `loadFromStorage()`.
- `autosaveEnabled`, true when `restoreCandidate` is null or after the user answers.

A helper `replaceStack(next: Stack)` calls `setStack`, clears selection, errors and `dirty`. Edits go through a thin wrapper `editStack(next)` that sets both the stack and `dirty`. Restore, Start fresh, Open and New all go through the dialogs.

Focus return (Requirement 6.3): the dialogs receive `onClose`, and the app keeps a ref to the opening button and focuses it after close.

## Data Models

No new model types besides `StackEntry`. The Saved_Stack is `JSON.stringify(stack)`, the same text as export. A new storage key is the only persistent addition.

## Correctness Properties

### Property 1: Save then load round-trips

For any valid Stack `s` and a working in-memory storage, `saveToStorage(s)` returns true and `loadFromStorage()` returns a Stack deeply equal to `s`.

**Validates: Requirements 3.1, 4.2, 5.1**

### Property 2: Bad storage never crashes and falls back to the default

For any stored value drawn from a mix of arbitrary strings, valid JSON of the wrong shape, mutated valid Stacks (a field removed or changed to the wrong type), and a storage object whose `getItem`, `setItem` or `removeItem` throws, `loadFromStorage` does not throw and returns `null`. Mounting `BrowseModeApp` with that storage shows the Default_Stack, shows no restore prompt, and does not throw.

**Validates: Requirements 5.2, 5.3, 5.4**

### Property 3: Registry lists only valid stacks

Every `StackEntry` in `stackRegistry` has a `stack` that `validateStack` accepts, entry ids are unique, and the sample stack is present. `createBlankStack` output is also accepted by `validateStack` and has exactly one card with no buttons or fields.

**Validates: Requirements 1.6, 1.7, 2.5**

The registry is a finite list, so that part is an exhaustive test over every entry (`it.each`) and not a random generator. The `createBlankStack` part uses fast-check over the timestamp argument.

## Error Handling

- Storage missing, throwing, full, or holding bad data: caught in `stack-storage.ts`. The app treats it as "no saved stack" and continues. Autosave failure is silent (no dialog); the user keeps working.
- Corrupt entries are removed on read so they are not retried.
- `crypto.randomUUID` failure is not handled specially; `stack-editor.ts` already relies on it.

## Testing Strategy

- **Property tests** (fast-check, at least 100 runs, tagged with the property number): Properties 1 to 3 above. For stack generation, reuse an existing valid-stack arbitrary if one is exported from the stack-model tests; otherwise move a small shared arbitrary to a helper file that both import (no behavior change).
- **Unit tests** (Vitest, same `createRoot`/`act` style as existing UI tests):
  - Autosave debounce with fake timers: several edits produce one write; unmount cancels; a throwing `setItem` does not crash.
  - The initial Default_Stack is not written before the prompt is answered.
  - Restore prompt: shown for a valid saved stack, "Restore" loads it, "Start fresh" clears storage and keeps the default, Escape acts as Start fresh, absent when storage is empty.
  - Open Stack list renders one button per registry entry; choosing one loads it; Dirty triggers the confirm dialog; Cancel leaves the stack unchanged.
  - New Stack: blank stack when clean; confirm when Dirty; Cancel keeps the stack.
  - Accessibility: dialogs have roles and labels, focus moves in and returns, Escape closes.
- `createBlankStack` lives in `src/engine` and imports only types, which keeps the engine free of React and DOM imports.
