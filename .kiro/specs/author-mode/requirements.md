# Requirements Document

## Introduction

Author mode lets a user edit a stack inside the browser app instead of only browsing it. A Browse/Author toggle in the menu bar switches modes. In Author mode the user selects a button or field, edits its name, text and script in a side panel, adds and deletes buttons, fields and cards, drags objects to move them, and exports or imports the stack as a JSON file.

Scope is deliberately small (one day of work). Out of scope: resizing, undo/redo, editing card, background or stack scripts, button styles, background fields, multi-select, copy/paste, and autosave.

Design decisions stated here:
- A Button has no separate label property. The Button name is the caption drawn on the button, so "label" in the side panel is the Button name.
- Deleting the only remaining card is refused with an error, so a stack edited in Author mode always keeps at least one card.
- Dragging is the pointer way to move an object. Arrow keys move the selected object so that moving is keyboard accessible, as the design steering rule requires.

## Glossary

- **Author_App**: The React application (extending `BrowseModeApp`) that holds the current Stack, the mode, and the selection.
- **Stack_Editor**: The set of pure, immutable functions in `src/engine` that edit a Stack and return `Result<Stack, EngineError>`.
- **Stack**: The `Stack` type from `src/engine/stack-types.ts`.
- **Card**: A Card of a Stack. The current Card is the one at `currentCardIndex`.
- **Object**: A Button or a Field on the current Card.
- **Canvas**: The 512 by 342 pixel card area drawn by `CardView`.
- **Menu_Bar**: The existing `MenuBar` component.
- **Card_View**: The existing `CardView` component that draws the Canvas and its Objects.
- **Mode**: Either `browse` or `author`. The initial Mode is `browse`.
- **Selection**: The single Object currently selected in Author mode, or none.
- **Side_Panel**: The panel shown in Author mode that edits the selected Object.
- **Script_Editor**: The monospace textarea with a line-number gutter inside the Side_Panel.
- **Script_Status**: The text below the Script_Editor, either "Script OK" or a parser or tokenizer error with its line number.
- **Stack_Validator**: The existing `validateStack` function.
- **Stack_IO**: The UI code that exports a Stack to a JSON file and imports one from a file, using the existing `saveStack` and `loadStack`.
- **Import_Error**: The message shown when an imported file is not a valid Stack.

## Requirements

### Requirement 1: Mode toggle

**User Story:** As an author, I want to switch between Browse and Author mode from the menu bar, so that I can edit a stack and then try it.

#### Acceptance Criteria

1. THE Menu_Bar SHALL display a Browse/Author toggle that shows the current Mode.
2. WHEN the user activates the toggle with a pointer or with the Enter or Space key, THE Author_App SHALL switch the Mode between `browse` and `author`.
3. WHILE the Mode is `browse`, THE Author_App SHALL behave as the existing Browse mode, including running button scripts on click.
4. WHILE the Mode is `author`, THE Author_App SHALL not run button scripts when the user clicks a button.
5. WHEN the Mode changes to `browse`, THE Author_App SHALL clear the Selection and hide the Side_Panel.

### Requirement 2: Selecting objects

**User Story:** As an author, I want to click a button or field to select it, so that I can edit it.

#### Acceptance Criteria

1. WHILE the Mode is `author`, WHEN the user clicks an Object, THE Author_App SHALL make that Object the Selection.
2. WHILE the Mode is `author`, WHEN the user presses Enter or Space on a focused Object, THE Author_App SHALL make that Object the Selection.
3. WHILE an Object is the Selection, THE Card_View SHALL draw a 2px outline around that Object that remains visible on a white and on a black background.
4. WHILE the Mode is `author`, WHEN the user clicks the Canvas outside every Object, THE Author_App SHALL clear the Selection.
5. WHEN the current Card changes, THE Author_App SHALL clear the Selection.
6. WHEN the Selection is deleted, THE Author_App SHALL clear the Selection.

### Requirement 3: Side panel editing

**User Story:** As an author, I want to edit the selected object's name, label or text, and script in a side panel, so that I can change what it shows and does.

#### Acceptance Criteria

1. WHILE an Object is the Selection, THE Side_Panel SHALL show an editable name input and a Script_Editor for that Object.
2. WHILE a Field is the Selection, THE Side_Panel SHALL show an editable text input for the Field text.
3. WHILE a Button is the Selection, THE Side_Panel SHALL label the name input "Name / Label", because the Button name is the caption drawn on the Button.
4. WHEN the user edits the name input, THE Stack_Editor SHALL update the name of the Selection to the entered value.
5. IF the user enters an empty name, THEN THE Stack_Editor SHALL return an error and leave the Stack unchanged, and THE Side_Panel SHALL show the error message.
6. WHEN the user edits the Field text input, THE Stack_Editor SHALL update the text of the selected Field.
7. WHEN the user edits the Script_Editor, THE Stack_Editor SHALL update the script of the Selection to the entered text.
8. WHILE no Object is the Selection, THE Side_Panel SHALL show the message "Nothing selected".

### Requirement 4: Script editor with live parse feedback

**User Story:** As an author, I want line numbers and immediate error feedback while I write a script, so that I can fix mistakes as I type.

#### Acceptance Criteria

1. THE Script_Editor SHALL render the script in a monospace font with one line number in a gutter for each line of the script.
2. WHEN the script text changes, THE Script_Editor SHALL tokenize and parse the script and update the Script_Status in the same render.
3. WHEN the script tokenizes and parses without error, THE Script_Status SHALL read "Script OK".
4. IF the tokenizer returns an error, THEN THE Script_Status SHALL show the tokenizer error message and its line number.
5. IF the parser returns an error, THEN THE Script_Status SHALL show the parser error message and its line number.
6. WHEN the script text is empty, THE Script_Status SHALL read "Script OK".
7. THE Script_Editor SHALL keep the gutter vertically aligned with the textarea when the textarea scrolls.

### Requirement 5: Adding and deleting objects and cards

**User Story:** As an author, I want to add and delete buttons, fields and cards, so that I can build the structure of a stack.

#### Acceptance Criteria

1. WHILE the Mode is `author`, THE Author_App SHALL show buttons labelled "Add Button", "Add Field", "Delete Selected", "Add Card" and "Delete Card".
2. WHEN the user activates "Add Button", THE Stack_Editor SHALL add a Button with a unique id, a non-empty name, a default style, and an 80 by 24 pixel rect at a position inside the Canvas to the current Card, and THE Author_App SHALL make the new Button the Selection.
3. WHEN the user activates "Add Field", THE Stack_Editor SHALL add a Field with a unique id, a non-empty name, empty text, and a 160 by 48 pixel rect at a position inside the Canvas to the current Card, and THE Author_App SHALL make the new Field the Selection.
4. WHEN the user activates "Delete Selected" while an Object is the Selection, THE Stack_Editor SHALL remove that Object from the current Card.
5. WHILE no Object is the Selection, THE Author_App SHALL disable the "Delete Selected" button.
6. WHEN the user activates "Add Card", THE Stack_Editor SHALL insert a new empty Card with a unique id after the current Card, using the same background as the current Card, and THE Author_App SHALL make the new Card the current Card.
7. WHEN the user activates "Delete Card" and the Stack has more than one Card, THE Stack_Editor SHALL remove the current Card and THE Author_App SHALL keep `currentCardIndex` within the remaining Cards.
8. IF the user activates "Delete Card" and the Stack has exactly one Card, THEN THE Stack_Editor SHALL return an error, leave the Stack unchanged, and THE Author_App SHALL show the error message.
9. WHEN a Stack_Editor operation returns an error, THE Author_App SHALL keep the previous Stack and show the error message.
10. WHEN any Stack_Editor operation returns a Stack, THE Stack_Validator SHALL accept that Stack.

### Requirement 6: Moving objects

**User Story:** As an author, I want to drag objects, so that I can lay out a card.

#### Acceptance Criteria

1. WHILE the Mode is `author`, WHEN the user drags an Object with the pointer, THE Author_App SHALL move that Object by the pointer movement divided by the current Canvas scale, and make the Object the Selection.
2. WHEN the Stack_Editor moves an Object to a requested position, THE Stack_Editor SHALL round the position to integers and clamp it so that `0 <= x`, `0 <= y`, `x + w <= 512` and `y + h <= 342`.
3. IF the width or height of an Object exceeds the Canvas, THEN THE Stack_Editor SHALL place the Object at 0 on that axis.
4. WHEN the Stack_Editor moves an Object, THE Stack_Editor SHALL keep the width and height of the Object unchanged.
5. WHILE an Object is the Selection, WHEN the user presses an arrow key with focus on that Object, THE Author_App SHALL move the Object by 4 pixels in that direction using the same clamping as dragging.
6. IF the user moves an Object that does not exist on the current Card, THEN THE Stack_Editor SHALL return an error and leave the Stack unchanged.

### Requirement 7: Export

**User Story:** As an author, I want to export the stack as a JSON file, so that I can keep or share it.

#### Acceptance Criteria

1. WHILE the Mode is `author`, THE Author_App SHALL show an "Export" button.
2. WHEN the user activates "Export", THE Stack_IO SHALL download a file named after the Stack name with the extension `.json`, whose content is the output of `saveStack` for the current Stack.
3. FOR ALL valid Stacks, importing the exported content with `loadStack` SHALL produce a Stack equal to the exported Stack (round-trip property).

### Requirement 8: Import with validation

**User Story:** As an author, I want to import a stack from a JSON file and get a clear message when the file is bad, so that I can load work safely.

#### Acceptance Criteria

1. WHILE the Mode is `author`, THE Author_App SHALL show an "Import" button that opens a file chooser.
2. WHEN the user chooses a file, THE Stack_IO SHALL read the file as text and pass the text to `loadStack`.
3. WHEN `loadStack` returns a Stack, THE Author_App SHALL replace the current Stack with the imported Stack, clear the Selection, and show no Import_Error.
4. IF `loadStack` returns an error, THEN THE Author_App SHALL keep the current Stack unchanged and show an Import_Error that contains the error message from `loadStack`.
5. IF the file cannot be read, THEN THE Author_App SHALL keep the current Stack unchanged and show an Import_Error that says the file could not be read.
6. FOR ALL input strings, including strings that are not JSON, THE Author_App SHALL finish the import without throwing an uncaught exception and SHALL either replace the Stack with a valid Stack or show an Import_Error.
7. WHEN the user dismisses the Import_Error, THE Author_App SHALL hide the Import_Error and return focus to the "Import" button.

### Requirement 9: Retro look and keyboard access

**User Story:** As an author, I want the author tools to match the 1-bit Mac look and work from the keyboard, so that the app stays consistent and accessible.

#### Acceptance Criteria

1. THE Side_Panel, the Author_App controls, the Script_Editor and the Import_Error SHALL use only black and white, the `--hc-font` pixel font (the Script_Editor SHALL use a monospace font), and 2px borders.
2. THE Side_Panel SHALL use a dithered pattern for at least its title bar or its background strip, drawn with black and white pixels only.
3. THE Author_App SHALL make every interactive element reachable with the Tab key and operable with the Enter or Space key.
4. WHEN an interactive element has keyboard focus, THE Author_App SHALL draw a visible 2px focus outline.
5. THE Author_App SHALL give every input, the Script_Editor, and every icon-only button an accessible name.
6. THE Author_App SHALL announce the Script_Status and the Import_Error to assistive technology using `role="status"` and `role="alert"` respectively.
