# Implementation Plan: Demo Stacks

## Overview

Three independent stack-data files plus their example tests can be written in parallel once the shared test-support hook exists. The registry and its tests come after all three stacks exist. Structure and property tests come last, since they iterate over the whole registry.

## Tasks

- [x] 1. Create the shared Demo_Hook test support
  - Create `src/ui/stacks/demo-hook.ts` exporting `demoHook: AgentHook` (wraps `demoAnswer` imported from `../../../api/_agent/demo`, returns `{ ok: true, text: demoAnswer(prompt, persona) }`) and `failingDemoHook: AgentHook` (always resolves `{ ok: false, message: 'demo hook failure' }`)
  - Confirm the import resolves under both `tsc -b` and Vitest (already verified during design; no fallback needed)
  - _Requirements: 7.7, 7.8, 7.9, 7.10, 8.10_

- [x] 2. Flashcards stack
  - [x] 2.1 Create the Flashcards stack data
    - Create `src/ui/stacks/flashcards.ts` exporting `flashcardsStack: Stack` with 6 cards, `Word`/`Answer` (hidden) fields per card, `Instructions` Welcome_Text on card 1 only, `Reveal`/`Previous`/`Next` buttons on cards 1-5 and `Reveal`/`Previous`/`Start over` on card 6, with the exact scripts from design (`go next card`, `go to previous card`, `go to card 1`, `show field "Answer"`, `hide field "Answer"`), unique ids prefixed `fc-`, non-overlapping in-canvas rects, no persona, no `ask agent`
    - _Requirements: 1.5, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.13, 3.14, 3.15_

  - [x] 2.2 Write example tests for the Flashcards stack
    - Create `src/ui/stacks/flashcards.test.ts`: validateStack accepts it, every script tokenizes/parses, no duplicate/empty Word or Answer text, card 6 has "Start over" not "Next", Instructions only on card 1
    - Run the stack's scripts through the Library_App with `failingDemoHook` from task 1 (must never be called) and check Requirements 3.7-3.12, 3.16: Reveal shows Answer and is idempotent, Next/Previous/Start over hide Answer then navigate (including wraparound card1↔card6), Word/Answer text never changes
    - _Requirements: 2.1, 2.2, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.16, 7.1, 7.2, 7.7, 7.12_

- [x] 3. Story Adventure stack
  - [x] 3.1 Create the Story Adventure stack data
    - Create `src/ui/stacks/story-adventure.ts` exporting `storyAdventureStack: Stack` with one card, fields `Welcome` (mentions "Continue story" and "Roll the dice"), `Story` (100-600 chars), `Your idea` (empty), `Dice` (empty), button `Continue story` (persona ≤ 500 chars, script builds the prompt from `Story` + `Your idea` + a fixed instruction into a variable, calls `ask agent` into a variable, then writes `Story` as old text + blank line (literal line break) + reply), button `Roll the dice` (`put random(6) into field "Dice"`, no persona), unique ids prefixed `story-`, non-overlapping in-canvas rects
    - _Requirements: 1.5, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.10, 4.12, 4.14, 4.16, 4.17_

  - [x] 3.2 Write example tests for the Story Adventure stack
    - Create `src/ui/stacks/story-adventure.test.ts`: validateStack accepts it, every script tokenizes/parses, field length bounds
    - Run "Continue story" through the Library_App with a recording hook (built in this test file) and check the prompt contains the Story and idea text, the persona equals the button's persona, and Story becomes old text + blank line + reply (Requirement 4.9); run again with an empty "Your idea" and check the prompt is still non-empty (Requirement 4.12); run with `failingDemoHook` from task 1 and check Story is unchanged and the Script Error dialog is shown (Requirement 4.11, 7.10)
    - Run "Roll the dice" with the real random source many times and check every result is an integer 1-6, and that it never calls the agent (Requirements 4.15, 4.16, 7.11)
    - _Requirements: 2.1, 2.2, 4.9, 4.11, 4.12, 4.13, 4.15, 4.16, 7.1, 7.2, 7.8, 7.10, 7.11_

- [x] 4. Notes Summarizer stack
  - [x] 4.1 Create the Notes Summarizer stack data
    - Create `src/ui/stacks/notes-summarizer.ts` exporting `notesSummarizerStack: Stack` with one card, fields `Welcome` (mentions "Summarize"), `Notes` (200-1200 chars), `Summary` (empty), button `Summarize` (persona `'You are a precise note-taker.'`, script builds a prompt from a fixed instruction + `Notes` text and calls `ask agent` directly into field `Summary`), unique ids prefixed `notes-`, non-overlapping in-canvas rects
    - _Requirements: 1.5, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [x] 4.2 Write example tests for the Notes Summarizer stack
    - Create `src/ui/stacks/notes-summarizer.test.ts`: validateStack accepts it, every script tokenizes/parses, field length bounds
    - Run "Summarize" through the Library_App with a recording hook and check the prompt includes the Notes text and asks for a one-sentence summary, the persona matches the button's persona, and Summary is replaced with the reply (Requirement 5.6, 5.7); edit Notes and run again, check the prompt reflects the edit (Requirement 5.9); run with empty Notes and check the prompt is still non-empty (Requirement 5.10); run with `failingDemoHook` from task 1 and check Summary is unchanged and the Script Error dialog is shown (Requirement 5.8, 7.10)
    - _Requirements: 2.1, 2.2, 5.6, 5.7, 5.8, 5.9, 5.10, 7.1, 7.2, 7.9, 7.10_

- [x] 5. Checkpoint — stacks compile and their own tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Registry wiring
  - [x] 6.1 Register the three Demo_Stacks
    - Edit `src/ui/stacks/registry.ts`: import `flashcardsStack`, `storyAdventureStack`, `notesSummarizerStack` and append entries `flashcards`, `story-adventure`, `notes-summarizer` after `welcome`, in that order; keep `welcome` first and `defaultStack` pointing at `sampleStack`; keep the "only place built-in stacks are listed" comment accurate
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.9, 6.4_

  - [x] 6.2 Extend the registry test to cover the whole registry
    - Edit `src/ui/stacks/registry.test.ts` to assert, for the full `stackRegistry`, the exact ids/names/order from Requirement 1.1 and 1.3, and uniqueness of ids, names and stack ids (Requirement 1.4, 7.3), in addition to its existing `welcome`/`defaultStack` assertions
    - _Requirements: 1.1, 1.3, 1.4, 6.3, 7.3_

  - [x] 6.3 Adjust `registry-asts.test.ts` for new registry entries
    - Filter the entries used to build `current` down to those whose id already has a corresponding key in `builtin-stack-asts.json` (today, `welcome` only) before the two `toEqual`/`toBe` checks; leave the `it.each` AST-parse loop over the snapshot's own keys unchanged; do not edit `builtin-stack-asts.json`
    - _Requirements: 6.1, 6.2, 6.5_

  - [x] 6.4 Write integration tests for opening a Demo_Stack from the menu
    - Extend or add alongside `src/ui/__tests__/stack-library.integration.test.tsx`-style coverage: Open Stack dialog shows one button per registry entry followed by Cancel; choosing a Demo_Stack with no unsaved changes replaces the stack, shows its first card, closes the dialog; choosing one with unsaved changes shows the existing confirmation dialog first and only loads after continuing
    - _Requirements: 1.6, 1.7, 1.8, 7.4_

- [x] 7. Write the shared structure test across all Demo_Stacks
  - Create `src/ui/stacks/demo-stacks-structure.test.ts`: for each of the three Demo_Stacks (imported directly), check Requirements 2.1-2.13 — Stack_Validator acceptance, every script tokenizes/parses, `currentCardIndex` 0 and ISO timestamps, id uniqueness within the stack and against `sampleStack`, Welcome_Text present/not hidden/≤300 chars and names the expected buttons, rects fully inside the 512×342 canvas, no overlapping rects on a card (computed by rectangle intersection, not hand-checked), button names fit their rect at 8px/char+16px padding, no images/inline colour, every interactive element is a Button or Field, unique names per card, ASCII-only script text
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 7.1, 7.2, 7.5, 7.6_

- [x] 8. Property-based tests
  - [x] 8.1 Write the save/load round-trip property test
    - Create `src/ui/stacks/demo-stacks.property.test.ts` (shared file for all five properties in this task) using fast-check, ≥ 100 runs, tagged `Feature: demo-stacks, Property 1: <text>`, building inputs by mapping over `stackRegistry`
    - **Property 1: Save/load round trip for every registered stack**
    - Generator: a Registry_Entry and a valid `currentCardIndex`; use `saveStack`/`loadStack` directly, no UI
    - **Validates: Requirements 8.1, 8.2**

  - [x] 8.2 Write the click-sequence safety property test
    - Add to `demo-stacks.property.test.ts`, ≥ 100 runs, tagged `Feature: demo-stacks, Property 2: <text>`
    - **Property 2: Clicking never throws and never breaks validation**
    - Generator: a Registry_Entry and a sequence of 1-30 "click the Nth button on the current card" steps, replayed against the Library_App with `demoHook` from task 1 injected; assert no throw, `validateStack` passes after every click, `currentCardIndex` stays in range, and any Script Error dialog has a non-empty message and is dismissable
    - **Validates: Requirements 8.3, 8.4**

  - [x] 8.3 Write the Flashcards text-stability property test
    - Add to `demo-stacks.property.test.ts`, ≥ 100 runs, tagged `Feature: demo-stacks, Property 3: <text>`
    - **Property 3: Flashcards clicks never alter card text**
    - Generator: sequences of clicks on "Reveal"/"Previous"/"Next"/"Start over" restricted to the `flashcards` entry; compare every card's Word/Answer text against the original stack after each click
    - **Validates: Requirements 8.5**

  - [x] 8.4 Write the dice-range property test
    - Add to `demo-stacks.property.test.ts`, ≥ 100 runs, tagged `Feature: demo-stacks, Property 4: <text>`
    - **Property 4: Dice rolls stay in range**
    - Generator: `k` from 1 to 20; click "Roll the dice" `k` times on the `story-adventure` entry; parse `Dice`'s text as an integer 1-6 after each click
    - **Validates: Requirements 8.6**

  - [x] 8.5 Write the registry-script-parses property test
    - Add to `demo-stacks.property.test.ts`, ≥ 100 runs, tagged `Feature: demo-stacks, Property 5: <text>`
    - **Property 5: Every non-welcome registry script parses**
    - Generator: Registry_Entries with id `!== 'welcome'`; walk every object with a `script` string, assert `tokenize` then `parse` both succeed, and assert at least one such script exists
    - **Validates: Requirements 8.7**

- [x] 9. Final checkpoint
  - Run the full Vitest suite and `tsc -b`; ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster pass; they are all test-writing tasks.
- Tasks 2.1, 3.1 and 4.1 (the three stack-data files) touch disjoint files and have no dependency on each other — they can run in parallel.
- Task 1 must finish before 2.2, 3.2 and 4.2, since all three example-test files use `failingDemoHook` (3.2/4.2 define their own small recording hooks inline, needing only the `AgentHook` type already available from the engine).
- Tasks 6.1, 6.2, 6.3 and 6.4 all edit or depend on `registry.ts`/`registry.test.ts`/`registry-asts.test.ts`, so 6.1 runs first; 6.2 and 6.3 edit different files so they can run together; 6.4 can run alongside them since it only adds a new test file.
- Tasks 7 and 8.1-8.5 depend on all three stacks and the registry existing, since they iterate over `stackRegistry` or import the stack files directly. The five property sub-tasks share one file (`demo-stacks.property.test.ts`), so they run in separate waves to avoid conflicting edits.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1"] },
    { "id": 2, "tasks": ["2.2", "3.2", "4.2"] },
    { "id": 3, "tasks": ["5"] },
    { "id": 4, "tasks": ["6.1"] },
    { "id": 5, "tasks": ["6.2", "6.3", "6.4"] },
    { "id": 6, "tasks": ["7"] },
    { "id": 7, "tasks": ["8.1"] },
    { "id": 8, "tasks": ["8.2"] },
    { "id": 9, "tasks": ["8.3"] },
    { "id": 10, "tasks": ["8.4"] },
    { "id": 11, "tasks": ["8.5"] },
    { "id": 12, "tasks": ["9"] }
  ]
}
```
