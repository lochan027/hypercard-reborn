# Requirements Document

## Introduction

Demo stacks adds three built-in stacks to the library: "Flashcards" (pure HyperTalk), "Story Adventure" (an agent button plus a dice button) and "Notes Summarizer" (an agent button). Each stack is a TypeScript file in `src/ui/stacks/` and is listed in `src/ui/stacks/registry.ts`, so it appears in the "Open Stack..." dialog. The stacks use the language additions (optional `to` in `go`, `show`/`hide`, `random(n)`) where they fit.

Scope is deliberately small. No engine, parser, interpreter, endpoint or component code changes. The work is three stack files, three registry entries, and tests. Out of scope: user-editable vocabulary lists, scoring, a stack picker with previews, more than three new stacks, and any change to `/api/agent`.

Findings from reading the existing code. Each one is turned into a requirement below or recorded as an open assumption.

- `ask agent <prompt> into <container>` replaces the container's text. It does not append. To append, the script must read the field, ask into a variable, then put the combined text back (Requirement 4).
- A script cannot choose a persona. The persona is the `persona` property of the clicked Button, at most 500 characters (`MAX_PERSONA_LENGTH`). `ask agent` sends that persona with every prompt from that button.
- `/api/agent` rejects a prompt longer than 2000 characters (HTTP 413). The language has no way to cut text, so a story that keeps growing will eventually hit this limit and show a Script Error dialog (open assumption A1).
- A string literal may contain a raw line break, but the two characters `\n` are not an escape for one. The tokenizer does not count line breaks inside a string literal, so script error line numbers after such a string can be low by the number of breaks. A script that needs a line break puts a real one inside the quotes (open assumption A2).
- A field with `hidden: true` is not rendered in browse mode, so it cannot be seen, focused or edited. `show field "<name>"` removes the flag. `getField` still reads the text of a hidden field. A card keeps its hidden or shown state when the user leaves and returns (open assumption A3).
- `go to next card` and `go to previous card` wrap around: next on the last card gives card 1, previous on card 1 gives the last card. The menu bar Previous and Next controls wrap the same way.
- `src/ui/stacks/registry-asts.test.ts` compares the scripts of every registry entry with `src/engine/__tests__/fixtures/builtin-stack-asts.json`. It asserts that the set of script paths is identical. Adding entries to the registry breaks that test as written (Requirement 6).
- `src/ui/stacks/registry.test.ts` does not assert that the registry has exactly one entry. It asserts valid stacks, unique ids, that `welcome` is the sample stack, and that `defaultStack` is the sample stack. `LibraryDialogs.test.tsx` and `stack-library.integration.test.tsx` use `stackRegistry[0]`, so `welcome` has to stay first.
- The demo-mode answers are produced server-side by `demoAnswer` in `api/_agent/demo.ts` (every answer starts with `[demo] `). Browser tests inject an `AgentHook` into `BrowseModeApp` instead of calling the endpoint.
- Browse mode renders every field as an editable text area, so a player can type into "Your idea" and "Notes" directly.

Open assumptions (change these if they are wrong):

- A1: Story Adventure does not limit story length. When the prompt would exceed 2000 characters, the existing Script Error dialog shows the endpoint's message and the story stays unchanged.
- A2: Scripts that need a line break use a literal line break inside the string literal.
- A3: Revealing an answer changes the stored hidden flag. "Next" and "Previous" hide the current answer before leaving the card, so returning to a card through those buttons shows it hidden. Using the menu bar Previous or Next does not hide it.
- A4: On the last Flashcards card, "Start over" replaces "Next". The card keeps "Reveal" and "Previous".
- A5: On Flashcards card 1, "Previous" goes to card 6 because `go to previous card` wraps.
- A6: The Flashcards instruction text on card 1 is also that stack's welcome text.
- A7: `wait N seconds` and `the number of cards` are not needed by these three stacks and are not used. They are available to authors.
- A8: Browser tests import `demoAnswer` from `api/_agent/demo.ts` to build the demo-mode hook. If that import fails the TypeScript project settings, the tests instead use a local hook that returns strings starting with `[demo] `.

Constraints that apply to every requirement:

- TypeScript strict mode.
- No new runtime dependencies.
- No changes in `src/engine`. Engine code keeps importing nothing from React or the DOM.
- LLM calls go only through `/api/agent`, using the existing `ask agent` statement.
- Tests use Vitest and fast-check.

## Glossary

- **Registry**: The `stackRegistry` array exported by `src/ui/stacks/registry.ts`. Each entry has an `id`, a display `name` and a `stack`.
- **Registry_Entry**: One element of the Registry.
- **Stack_Validator**: The existing `validateStack` function in `src/engine/stack-validate.ts`.
- **Library_App**: The existing `BrowseModeApp` component.
- **Open_Dialog**: The "Open Stack" dialog (`OpenStackDialog`) that lists one button per Registry_Entry.
- **Demo_Stack**: One of the three stacks added by this spec: Flashcards_Stack, Story_Stack or Notes_Stack.
- **Flashcards_Stack**: The Demo_Stack named "Flashcards".
- **Story_Stack**: The Demo_Stack named "Story Adventure".
- **Notes_Stack**: The Demo_Stack named "Notes Summarizer".
- **Script**: The `script` string of a Button, Field, Card, Background or Stack.
- **Agent_Button**: A Button whose Script contains an `ask agent` statement and whose `persona` property is set.
- **Demo_Hook**: An `AgentHook` that returns `{ ok: true, text }` where `text` is a demo-mode answer starting with `[demo] `.
- **Canvas**: The 512 by 342 pixel card area of the Library_App.
- **Welcome_Text**: A Field on the first card of a Demo_Stack that tells the user what to click.
- **Save_Load**: `saveStack` followed by `loadStack`.

## Requirements

### Requirement 1: Registry and Open Stack menu

**User Story:** As a user, I want the three demo stacks in the "Open Stack..." list, so that I can open them in one step.

#### Acceptance Criteria

1. THE Registry SHALL contain Registry_Entries with the ids `welcome`, `flashcards`, `story-adventure` and `notes-summarizer`, in that order.
2. THE Registry_Entry named `welcome` SHALL remain the first entry, and `defaultStack` SHALL remain the sample stack.
3. THE Registry_Entry names for the Demo_Stacks SHALL be "Flashcards", "Story Adventure" and "Notes Summarizer", and each name SHALL equal the `name` of its stack.
4. THE Registry SHALL contain Registry_Entries with unique ids, unique names and unique stack ids.
5. THE Registry SHALL list the Demo_Stacks by importing them from their own files in `src/ui/stacks/`, one file per Demo_Stack.
6. WHEN the user activates "Open Stack...", THE Open_Dialog SHALL show one button per Registry_Entry, labelled with the entry name, followed by "Cancel".
7. WHEN the user chooses a Demo_Stack in the Open_Dialog and the current stack has no unsaved changes, THE Library_App SHALL replace the current stack with that Demo_Stack, show its first card and close the dialog.
8. IF the current stack has unsaved changes WHEN the user chooses a Demo_Stack, THEN THE Library_App SHALL ask for confirmation using the existing confirmation dialog and SHALL load the Demo_Stack only after the user continues.
9. THE Demo_Stacks SHALL NOT be registered anywhere other than `src/ui/stacks/registry.ts`.

### Requirement 2: Rules shared by all Demo_Stacks

**User Story:** As a user, I want every demo stack to open cleanly, look like the rest of the app and explain itself, so that I can start using it without help.

#### Acceptance Criteria

1. THE Stack_Validator SHALL accept each Demo_Stack.
2. THE tokenizer and parser SHALL accept every Script in each Demo_Stack without returning an error.
3. THE Demo_Stack SHALL have `currentCardIndex` equal to 0 and metadata timestamps that are non-empty ISO 8601 strings.
4. THE Demo_Stack SHALL use ids that are unique within the stack for its cards, buttons and fields, and ids that differ from the ids of every other Registry_Entry's stack.
5. THE first card of each Demo_Stack SHALL contain a Welcome_Text field that is not hidden and whose text names each button the user is expected to click.
6. THE Welcome_Text of each Demo_Stack SHALL be at most 300 characters.
7. THE rect of every button and field in a Demo_Stack SHALL lie fully inside the Canvas (x and y at least 0, x plus w at most 512, y plus h at most 342).
8. THE rects of the buttons and fields on one card of a Demo_Stack SHALL NOT overlap each other.
9. THE name of every button in a Demo_Stack SHALL fit on one line of its rect at the 12 px pixel font, counting 8 pixels per character plus 16 pixels of padding.
10. THE Demo_Stack SHALL use only black and white, SHALL use no images and SHALL use no inline colour values, so that the stack inherits the 1-bit retro styling, pixel font and 2px borders of the app.
11. THE Demo_Stack SHALL define every interactive element as a Button or a Field, so that each one is a native element reachable with Tab and activated with Enter or Space.
12. THE name of each Field and Button on one card SHALL be unique on that card, so that name lookups in scripts are unambiguous.
13. THE Script text SHALL use ASCII characters only. Field text MAY contain accented letters.
14. THE Flashcards_Stack SHALL write at least one navigation statement without `to` (`go next card` or `go previous card`) and at least one with `to` (`go to card 1`), so that both forms are exercised by a built-in stack.

### Requirement 3: Flashcards stack

**User Story:** As a learner, I want to flip through Spanish vocabulary cards and reveal each answer when I am ready, so that I can practise without agent calls.

#### Acceptance Criteria

1. THE Flashcards_Stack SHALL have exactly 6 cards, each holding one Spanish word or short phrase in a Field named "Word".
2. THE Flashcards_Stack SHALL have the stack name "Flashcards".
3. THE first card of the Flashcards_Stack SHALL contain a Field named "Instructions" with a short instruction. THE Instructions field SHALL be the Welcome_Text of the stack and SHALL mention "Reveal", "Next" and "Previous".
4. THE Instructions field SHALL appear only on the first card.
5. EACH card of the Flashcards_Stack SHALL contain a Field named "Answer" holding the English meaning of the word, with `hidden: true` in the initial stack.
6. EACH card of the Flashcards_Stack SHALL contain a Button named "Reveal", a Button named "Previous", and a Button named "Next", except that the last card SHALL have a Button named "Start over" in place of "Next".
7. WHEN the user clicks "Reveal" on a card, THE Library_App SHALL show that card's "Answer" field, so that it is rendered, focusable and readable by assistive technology.
8. WHEN the user clicks "Reveal" a second time on the same card, THE Library_App SHALL leave the Answer field shown and SHALL report no error.
9. WHEN the user clicks "Next" on any card except the last, THE Library_App SHALL hide that card's "Answer" field and go to the next card.
10. WHEN the user clicks "Previous", THE Library_App SHALL hide the current card's "Answer" field and go to the previous card. On card 1 this goes to card 6.
11. WHEN the user clicks "Start over" on the last card, THE Library_App SHALL hide that card's "Answer" field and go to card 1.
12. WHEN the user returns to a card with "Next", "Previous" or "Start over" after revealing its answer, THE Library_App SHALL show that card's "Answer" field as hidden.
13. THE Flashcards_Stack SHALL contain no `ask agent` statement and no Button with a `persona`.
14. THE Flashcards_Stack SHALL use `show field "Answer"` for "Reveal" and `hide field "Answer"` for the navigation buttons.
15. THE Flashcards_Stack SHALL contain no duplicate Spanish words and no empty Word or Answer text.
16. WHEN the user clicks "Reveal", "Next", "Previous" or "Start over", THE Library_App SHALL leave the text of every Word and Answer field unchanged.

### Requirement 4: Story Adventure stack

**User Story:** As a player, I want to type an idea and have a storyteller continue the story, so that we write it together.

#### Acceptance Criteria

1. THE Story_Stack SHALL have the stack name "Story Adventure" and exactly one card.
2. THE card SHALL contain a Welcome_Text field named "Welcome" that mentions "Continue story" and "Roll the dice".
3. THE card SHALL contain a Field named "Story" with starting story text of at least 100 and at most 600 characters.
4. THE card SHALL contain a Field named "Your idea", initially empty, in which the player types an idea.
5. THE card SHALL contain a Field named "Dice", initially empty.
6. THE card SHALL contain a Button named "Continue story" whose Script uses `ask agent` and whose `persona` describes a storyteller in at most 500 characters.
7. THE prompt built by the "Continue story" Script SHALL include the current text of the "Story" field and the current text of the "Your idea" field.
8. THE prompt SHALL ask for a continuation of 2 to 3 sentences.
9. WHEN the agent call succeeds, THE Library_App SHALL set the "Story" field to its previous text, then a blank line, then the agent reply, so that the earlier story is kept and the reply is added at the end.
10. THE "Continue story" Script SHALL send the agent reply into a variable first and write the "Story" field only afterwards, because `ask agent ... into field "Story"` would replace the story.
11. IF the agent call fails, THEN THE Library_App SHALL leave the "Story" field unchanged and show the existing Script Error dialog.
12. WHEN the "Your idea" field is empty, THE prompt SHALL still be non-empty and valid, so that the call is accepted.
13. WHILE the agent call is running, THE Library_App SHALL ignore further clicks on "Continue story" (existing behaviour), and THE "Continue story" button SHALL show its existing pending state.
14. THE card SHALL contain a Button named "Roll the dice" whose Script puts `random(6)` into the "Dice" field.
15. WHEN the user clicks "Roll the dice", THE Library_App SHALL set the "Dice" field to a whole number from 1 to 6.
16. THE "Roll the dice" Script SHALL NOT call the agent.
17. THE Story_Stack SHALL NOT change the "Your idea" field when "Continue story" succeeds. Clearing the idea is left to the player.

### Requirement 5: Notes Summarizer stack

**User Story:** As a note-taker, I want a one-sentence summary of my notes, so that I can see the main point quickly.

#### Acceptance Criteria

1. THE Notes_Stack SHALL have the stack name "Notes Summarizer" and exactly one card.
2. THE card SHALL contain a Welcome_Text field named "Welcome" that mentions "Summarize".
3. THE card SHALL contain a Field named "Notes" with sample text of at least 200 and at most 1200 characters, so that the prompt stays under 2000 characters after the Notes_Stack adds its instruction.
4. THE card SHALL contain a Field named "Summary", initially empty.
5. THE card SHALL contain a Button named "Summarize" whose Script uses `ask agent` and whose `persona` is "You are a precise note-taker." or a persona of at most 200 characters with the same meaning.
6. THE prompt built by the "Summarize" Script SHALL include the current text of the "Notes" field and SHALL ask for a summary in one sentence.
7. WHEN the agent call succeeds, THE Library_App SHALL replace the text of the "Summary" field with the agent reply.
8. IF the agent call fails, THEN THE Library_App SHALL leave the "Summary" field unchanged and show the existing Script Error dialog.
9. WHEN the user edits the "Notes" field and clicks "Summarize" again, THE prompt SHALL use the edited text.
10. WHEN the "Notes" field is empty and the user clicks "Summarize", THE "Summarize" Script SHALL still send a non-empty prompt that asks for a one-sentence summary, because the prompt includes the instruction text as well as the notes.

### Requirement 6: Existing tests stay correct

**User Story:** As a maintainer, I want the existing tests to keep their meaning when the registry grows, so that a green suite still tells me something.

#### Acceptance Criteria

1. THE test `src/ui/stacks/registry-asts.test.ts` SHALL keep checking that the `welcome` stack scripts parse to the stored ASTs in `builtin-stack-asts.json`, and SHALL ignore Registry_Entries whose id has no entry in that file.
2. THE existing entries in `src/engine/__tests__/fixtures/builtin-stack-asts.json` SHALL stay unchanged, because they record pre-change ASTs and the Demo_Stacks use the new syntax. New entries MAY be added when a `welcome` stack script is added deliberately (for example the "About" button's `mouseUp` script); each new entry SHALL hold the script source and the AST the current parser produces for it.
3. THE tests `registry.test.ts`, `LibraryDialogs.test.tsx`, `stack-library.integration.test.tsx` and `app-resilience.property.test.tsx` SHALL pass without edits, other than edits that make the test iterate over the whole Registry.
4. THE comment in `registry.ts` stating that it is the only place built-in stacks are listed SHALL remain true.
5. WHEN a Registry_Entry is added in a later change, THE `registry-asts.test.ts` SHALL pass without an edit unless the new entry's id has an entry in the fixture file.

### Requirement 7: Example tests

**User Story:** As a maintainer, I want example tests for the registry, the scripts and the menu, so that a regression names the broken stack.

#### Acceptance Criteria

1. THE test suite SHALL check for every Registry_Entry that the Stack_Validator accepts its stack.
2. THE test suite SHALL check for every Registry_Entry that every Script in its stack tokenizes and parses.
3. THE test suite SHALL check that the Registry lists the four ids and names in Requirement 1.1 and 1.3, in order, with unique ids and names.
4. FOR EACH Demo_Stack, THE test suite SHALL open the Library_App, activate "Open Stack...", choose that Demo_Stack and check that the stack name appears in the menu bar and that the first card is shown.
5. THE test suite SHALL check the structure rules of Requirement 2.5 to 2.9, 2.12 and 2.13 for every Demo_Stack.
6. THE test suite SHALL check the card, button, field and persona structure in Requirements 3, 4 and 5 for each Demo_Stack.
7. THE test suite SHALL run the Flashcards scripts in the Library_App with a Demo_Hook that fails the test if called, and check Requirements 3.7 to 3.12.
8. THE test suite SHALL run "Continue story" with a hook that records its arguments and check that the prompt contains the Story text and the idea text, that the persona is the button's persona, and that the Story field becomes the old text, a blank line and the reply.
9. THE test suite SHALL run "Summarize" with a recording hook and check the prompt, the persona and the Summary field.
10. THE test suite SHALL run each agent button with a failing hook and check that the target field is unchanged and the Script Error dialog is shown.
11. THE test suite SHALL run "Roll the dice" with the real random source many times and check that every result is an integer from 1 to 6.
12. THE test suite SHALL check that "Reveal" on a card changes only that card's Answer `hidden` flag.

### Requirement 8: Property-based tests

**User Story:** As a maintainer, I want property tests over every registered stack, so that a future stack that breaks save/load or crashes on a click is caught.

#### Acceptance Criteria

1. FOR ALL Registry_Entries, Save_Load SHALL produce a stack equal to the original, and Save_Load applied to the saved text again SHALL produce the same text.
2. FOR ALL Registry_Entries and all valid values of `currentCardIndex`, Save_Load of the stack with that index SHALL give back the same stack.
3. FOR ALL Registry_Entries and all sequences of 1 to 30 button clicks, each click on a button of the current card, with a Demo_Hook injected into the Library_App, THE Library_App SHALL NOT throw, SHALL NOT leave the stack in a state rejected by the Stack_Validator, and SHALL leave `currentCardIndex` within the card list.
4. FOR ALL Registry_Entries and all sequences in Requirement 8.3, every Script Error dialog SHALL have a non-empty message and SHALL be dismissable.
5. FOR ALL sequences of clicks on "Reveal" and the navigation buttons in the Flashcards_Stack, no click SHALL change the Word text or the Answer text of any card.
6. FOR ALL integers `k` from 1 to 20, `k` clicks on "Roll the dice" SHALL leave the "Dice" field holding an integer from 1 to 6.
7. FOR ALL Registry_Entries whose id is not `welcome`, every Script found by walking the stack SHALL tokenize and parse, and the stack SHALL contain at least one Script.
8. THE property tests SHALL run at least 100 iterations each, SHALL use fast-check, and SHALL carry a tag comment of the form `Feature: demo-stacks, Property N: <text>`.
9. THE property tests SHALL build their inputs by iterating over the Registry, so that a stack added later is covered without editing the test.
10. THE property tests SHALL NOT call the network. THE Demo_Hook SHALL be the only agent source.
