# Requirements Document

## Introduction

Stack library lets a user open a built-in stack, start a new blank stack, and keep their work between page loads. A File menu offers "Open Stack..." and "New Stack". The current stack is autosaved to `localStorage` after edits. On the next load, the app offers to restore the saved stack or start fresh.

Scope is deliberately small. Out of scope: user-named saved stacks, multiple saved slots, importing from the library, deleting library entries, cloud sync, undo/redo, and the additional demo stacks (the later demo-stacks spec only adds entries to the registry).

Design decisions stated here:
- The only registry entry for now is the existing sample stack (`src/ui/sample-stack.ts`).
- "Unsaved changes" means the stack was edited since it was opened, created, restored or exported. Autosave does not clear this flag, because the user cannot see it happen.
- Autosave stores one slot under a single storage key.
- Browser storage code lives in `src/ui`. `src/engine` stays free of React and DOM imports.

## Glossary

- **Library_App**: The existing `BrowseModeApp`, extended with the behavior in this spec.
- **Stack**: The `Stack` type from `src/engine/stack-types.ts`.
- **Stack_Validator**: The existing `validateStack` function.
- **Registry**: The single file `src/ui/stacks/registry.ts` exporting the list of built-in stacks. Each entry has an `id`, a display `name` and a `stack`.
- **Default_Stack**: The sample stack.
- **Blank_Stack**: A Stack with one background, one card that has no buttons or fields, and a fresh id.
- **Storage_Module**: `src/ui/stack-storage.ts`, the only code that touches `localStorage`.
- **Saved_Stack**: The JSON text stored under the storage key.
- **Dirty**: The state where the current Stack was edited since it was opened, created, restored or exported.
- **Menu_Bar**: The existing `MenuBar` component.

## Requirements

### Requirement 1: Open a built-in stack

**User Story:** As a user, I want to open a built-in stack from a menu, so that I can look at example stacks.

#### Acceptance Criteria

1. THE Menu_Bar SHALL provide an "Open Stack..." action.
2. WHEN the user activates "Open Stack...", THE Library_App SHALL show a list with one item per Registry entry, labelled with the entry name.
3. THE Library_App SHALL build the list only from the Registry, with no stack names hard-coded in UI code.
4. WHEN the user chooses an entry, THE Library_App SHALL replace the current Stack with that entry's Stack, show its first card, clear the selection and clear Dirty.
5. IF the current Stack is Dirty WHEN the user chooses an entry, THEN THE Library_App SHALL ask for confirmation first and SHALL leave the current Stack unchanged if the user cancels.
6. THE Registry SHALL contain only Stacks accepted by the Stack_Validator, and SHALL contain the sample stack.
7. THE Registry SHALL contain entries with unique ids.

### Requirement 2: New stack

**User Story:** As a user, I want to start a new blank stack, so that I can build something from scratch.

#### Acceptance Criteria

1. THE Menu_Bar SHALL provide a "New Stack" action.
2. WHEN the user activates "New Stack" and the current Stack is not Dirty, THE Library_App SHALL replace the current Stack with a Blank_Stack.
3. IF the current Stack is Dirty WHEN the user activates "New Stack", THEN THE Library_App SHALL ask for confirmation before replacing it.
4. IF the user cancels the confirmation, THEN THE Library_App SHALL leave the current Stack unchanged.
5. THE Blank_Stack SHALL be accepted by the Stack_Validator and SHALL have exactly one card with no buttons and no fields.
6. WHEN a Blank_Stack replaces the current Stack, THE Library_App SHALL clear the selection and clear Dirty.

### Requirement 3: Autosave

**User Story:** As a user, I want my work saved automatically, so that a reload does not lose it.

#### Acceptance Criteria

1. WHEN the current Stack changes, THE Library_App SHALL write it to `localStorage` through the Storage_Module after a debounce of 500 ms with no further changes.
2. WHEN several changes occur within the debounce interval, THE Library_App SHALL perform one write containing the latest Stack.
3. IF writing to `localStorage` throws (for example quota exceeded or storage disabled), THEN THE Storage_Module SHALL catch the error and return a failure result, and THE Library_App SHALL keep running without a visible crash.
4. WHEN the Library_App unmounts with a write pending, THE Library_App SHALL cancel the pending timer.
5. THE Library_App SHALL NOT write to `localStorage` for the initial Default_Stack before the restore prompt is answered.

### Requirement 4: Restore prompt

**User Story:** As a user, I want to choose whether to continue my last session, so that I am not surprised by old content.

#### Acceptance Criteria

1. WHEN the Library_App loads and a Saved_Stack that passes the Stack_Validator exists, THE Library_App SHALL show a modal prompt with a "Restore" button and a "Start fresh" button.
2. WHEN the user chooses "Restore", THE Library_App SHALL replace the Default_Stack with the saved Stack and clear Dirty.
3. WHEN the user chooses "Start fresh", THE Library_App SHALL keep the Default_Stack and remove the Saved_Stack from `localStorage`.
4. WHEN the prompt is shown, THE Library_App SHALL move keyboard focus into the prompt, and the prompt SHALL be operable with Tab, Enter and Space. The Escape key SHALL act as "Start fresh".
5. IF no Saved_Stack exists, THEN THE Library_App SHALL NOT show the prompt.

### Requirement 5: Resilient storage

**User Story:** As a user, I want the app to open even if my saved data is damaged, so that I am never locked out.

#### Acceptance Criteria

1. THE Storage_Module SHALL read the Saved_Stack with `loadStack` (JSON parse followed by the Stack_Validator) inside a try/catch.
2. IF `localStorage` is missing, throws on access, contains no entry, contains text that is not valid JSON, or contains JSON that fails the Stack_Validator, THEN THE Storage_Module SHALL report "nothing to restore" and THE Library_App SHALL start with the Default_Stack and show no prompt.
3. IF the stored entry is corrupt or invalid, THEN THE Storage_Module SHALL remove it so that it is not retried on every load.
4. THE Library_App SHALL NOT throw during render or in effects for any value stored under the storage key.

### Requirement 6: Appearance and accessibility

**User Story:** As a keyboard user, I want the new controls to follow the app's look and be reachable without a mouse.

#### Acceptance Criteria

1. THE new menu actions, the stack list and the prompt SHALL use the 1-bit black and white style, pixel font and 2px borders defined in `.kiro/steering/design.md`.
2. THE menu actions, list items and prompt buttons SHALL be native buttons reachable with Tab and activated with Enter or Space.
3. WHEN the stack list or a confirmation dialog is open, THE Escape key SHALL close it without changing the Stack, and focus SHALL return to the control that opened it.
4. THE Library_App SHALL NOT add new runtime dependencies.
