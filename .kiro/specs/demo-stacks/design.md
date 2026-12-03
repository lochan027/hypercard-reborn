# Design: Demo Stacks

## Overview

This feature adds three data files describing built-in stacks (Flashcards, Story Adventure, Notes Summarizer), registers them in `src/ui/stacks/registry.ts`, and adds tests. No engine, parser, interpreter, endpoint or component code changes. Each stack is a plain `Stack` object (same shape `sampleStack` uses) with HyperTalk scripts as string literals.

## Research: can UI tests import `demoAnswer` from `api/_agent/demo.ts`?

Checked directly: added a throwaway test under `src/ui/stacks/` that imports `demoAnswer` from `../../../api/_agent/demo` and asserted on its return value, then ran it with Vitest and ran `tsc -b`.

- `npx vitest run` on the throwaway test: 1 passed.
- `npx tsc -b`: exit 0, no errors.

Both succeed because `api/__tests__` already imports from `api/_agent/*` under `tsconfig.node.json`, and `tsconfig.app.json`'s `include` is `["src"]` with `moduleResolution: "bundler"`, which lets a relative import reach outside `include` for type-checking purposes in a `noEmit` project — `tsc -b` only type-checks here, it does not try to emit or bundle `api/`. Vitest (esbuild-based transform, no project-reference enforcement) resolves the relative path at runtime without issue.

**Decision: import `demoAnswer` directly.** The Demo_Hook used by tests and story/notes example tests is:

```ts
import { demoAnswer } from '../../../api/_agent/demo';
import type { AgentHook } from '../../engine/index';

export const demoHook: AgentHook = async (prompt, persona) => ({ ok: true, text: demoAnswer(prompt, persona) });
```

This resolves A8's open question: the import works, so the local-hook fallback described in A8 is **not needed**. `demoHook` lives in a new test-support file `src/ui/stacks/demo-hook.ts` (not under `__tests__`, so every stack/registry/property/component test can import it with a short relative path) and is excluded from the production bundle in the sense that it is never imported by `BrowseModeApp.tsx` or any non-test module — it exists only to give tests a hook whose replies look like real demo-mode replies. If a future CI environment changes module resolution and this import starts failing, swap `demo-hook.ts`'s implementation for the literal fallback already specified in A8 (a local function returning strings starting with `[demo] `); no test files change because they only import `demoHook`.

## Architecture

This feature adds no new architectural layer. It plugs into the existing stack-library architecture:

```mermaid
flowchart LR
    subgraph "src/ui/stacks (this feature)"
        FC[flashcards.ts]
        SA[story-adventure.ts]
        NS[notes-summarizer.ts]
        DH[demo-hook.ts]
    end
    REG[registry.ts] --> FC
    REG --> SA
    REG --> NS
    OSD[OpenStackDialog] --> REG
    BMA[BrowseModeApp] --> OSD
    BMA --> ENGINE[src/engine]
    TESTS[Example + property tests] --> DH
    TESTS --> REG
    TESTS --> ENGINE
```

Each Demo_Stack is static data (no new runtime logic): a `Stack` object consumed by the same `BrowseModeApp` → `src/engine` pipeline that already renders and interprets `sampleStack`. `demo-hook.ts` is test-only support, never imported by application code.

## Components and Interfaces

| Component | File | Responsibility |
|---|---|---|
| `flashcardsStack` | `src/ui/stacks/flashcards.ts` | Exports the Flashcards `Stack` constant. |
| `storyAdventureStack` | `src/ui/stacks/story-adventure.ts` | Exports the Story Adventure `Stack` constant. |
| `notesSummarizerStack` | `src/ui/stacks/notes-summarizer.ts` | Exports the Notes Summarizer `Stack` constant. |
| `stackRegistry`, `defaultStack` | `src/ui/stacks/registry.ts` (edited) | Adds three `StackEntry` entries after `welcome`; shape (`id`, `name`, `stack`) is unchanged. |
| `demoHook`, `failingDemoHook` | `src/ui/stacks/demo-hook.ts` (new) | `AgentHook` implementations for tests; `demoHook` wraps `demoAnswer` from `api/_agent/demo.ts`, `failingDemoHook` always resolves `{ ok: false, message }`. |
| `registry-asts.test.ts` (edited) | `src/ui/stacks/registry-asts.test.ts` | Narrows its comparison to Registry_Entries whose id already has a snapshot entry, so new entries don't break it. |

No changes to `src/engine`, `api/`, or any existing UI component (`BrowseModeApp.tsx`, `CardView.tsx`, `ButtonComponent.tsx`, `FieldComponent.tsx`, `LibraryDialogs.tsx`, `MenuBar.tsx`) — they already operate generically over any `Stack`/`StackEntry`.

## Data Models

No new types. Every Demo_Stack is an instance of the existing `Stack` model (`src/engine/stack-types.ts`):

```ts
interface Stack {
  id: string;
  name: string;
  backgrounds: Background[];
  cards: Card[];
  currentCardIndex: number;
  script?: string;
  metadata: StackMetadata; // { createdAt, modifiedAt } ISO 8601
}
interface Card { id, name, backgroundId, script?, buttons: Button[], fields: Field[] }
interface Button { id, name, rect, script?, style, persona?, hidden?: true }
interface Field  { id, name, rect, text, script?, hidden?: true }
```

`AgentHook` (`src/engine/interpreter.ts`) is reused unchanged as the type for `demoHook`/`failingDemoHook`:

```ts
type AgentHookResult = { ok: true; text: string } | { ok: false; message: string };
type AgentHook = (prompt: string, persona: string) => Promise<AgentHookResult>;
```

## File layout

```
src/ui/stacks/
  registry.ts                  (edited: 3 new entries)
  registry.test.ts             (edited: iterate over whole Registry)
  registry-asts.test.ts        (edited: ignore ids with no fixture entry)
  demo-hook.ts                 (new: shared Demo_Hook for tests)
  flashcards.ts                (new: Flashcards_Stack)
  story-adventure.ts           (new: Story_Stack)
  notes-summarizer.ts          (new: Notes_Stack)
  flashcards.test.ts           (new: example tests, Req 3, 7.7, 7.12)
  story-adventure.test.ts      (new: example tests, Req 4, 7.8, 7.10)
  notes-summarizer.test.ts     (new: example tests, Req 5, 7.9, 7.10)
  demo-stacks-structure.test.ts (new: shared structure checks, Req 2, 7.1-7.6, applied to all three)
  demo-stacks.property.test.ts (new: property tests, Req 8)
```

Each stack file's default export is a `Stack` constant (e.g. `export const flashcardsStack: Stack = { ... }`), matching the `sampleStack` pattern in `src/ui/sample-stack.ts`. No new engine types or runtime code.

## Registry entries and ordering

```ts
// registry.ts
import type { Stack } from '../../engine/index';
import { sampleStack } from '../sample-stack';
import { flashcardsStack } from './flashcards';
import { storyAdventureStack } from './story-adventure';
import { notesSummarizerStack } from './notes-summarizer';

export const stackRegistry: readonly StackEntry[] = [
  { id: 'welcome', name: sampleStack.name, stack: sampleStack },
  { id: 'flashcards', name: flashcardsStack.name, stack: flashcardsStack },
  { id: 'story-adventure', name: storyAdventureStack.name, stack: storyAdventureStack },
  { id: 'notes-summarizer', name: notesSummarizerStack.name, stack: notesSummarizerStack },
];
```

`welcome` stays first (Req 1.2), satisfying the existing `stackRegistry[0]` usage in `LibraryDialogs.test.tsx` and `stack-library.integration.test.tsx`. `defaultStack` keeps pointing at `sampleStack`. The comment "The only place built-in stacks are listed" stays true (Req 6.4) because the three new stacks are each defined in their own file and imported only here.

## Scripts with literal line breaks (A2)

The tokenizer (`src/engine/tokenizer.ts` lines 107-134) copies every character of a string literal verbatim except for the two-character sequence `\"` and `\\`, and it does **not** advance `line` when it copies a raw `\n` inside the literal (that increment only happens in the top-level `ch === '\n'` branch, which a string literal's inner loop never reaches). Confirmed by running a throwaway tokenizer test. Consequence for authors: a script that needs a line break inside a string (Story and Notes field initial text do not need this; no script string needs one in these three stacks) must use a real line break inside the quotes, and any script error reported on a later line will be under-counted by the number of embedded raw breaks. None of the three Demo_Stacks' *scripts* need multi-line string literals, so this only matters for the Field `text` values seeded directly on the `Stack` object (not parsed), which are plain TypeScript template/string literals with no tokenizer involvement at all. This is called out in Requirement 2.13/A2 and needs no special handling in the stack files — it is recorded here because Requirement 2.13 and A2 require the design to state the behavior, not because any script in this spec exercises it.

## Persona and button properties

Only `Button`s with an `ask agent` statement get a `persona` (`Field` and plain navigation `Button`s never set it). Values:

- Story_Stack "Continue story": persona describes a storyteller, ≤ 500 chars (`MAX_PERSONA_LENGTH`).
- Notes_Stack "Summarize": persona is `"You are a precise note-taker."` (≤ 200 chars per Req 5.5).
- Flashcards_Stack: no button has `persona` and no script calls `ask agent` (Req 3.13).

## Stack contents

### Flashcards_Stack (`flashcards.ts`)

- `name: 'Flashcards'`, 6 cards, `currentCardIndex: 0`.
- Card 1 fields: `Instructions` (Welcome_Text, mentions "Reveal", "Next", "Previous", ≤ 300 chars) and `Word`, `Answer` (hidden: true). Cards 2-6: `Word`, `Answer` only (no `Instructions`).
- Each card's `Word` field holds a distinct Spanish word/phrase; `Answer` holds its English meaning. No duplicates, no empty text (Req 3.15).
- Buttons on cards 1-5: `Reveal`, `Previous`, `Next`. Card 6: `Reveal`, `Previous`, `Start over`.
  - `Reveal` script: `on mouseUp\n  show field "Answer"\nend mouseUp`
  - `Next` script: `on mouseUp\n  hide field "Answer"\n  go next card\nend mouseUp` (no `to`, satisfies Req 2.14's no-`to` form)
  - `Previous` script: `on mouseUp\n  hide field "Answer"\n  go to previous card\nend mouseUp` (wraps card 1 → card 6 per existing `go previous` semantics, satisfies A5)
  - `Start over` (card 6 only) script: `on mouseUp\n  hide field "Answer"\n  go to card 1\nend mouseUp` (satisfies Req 2.14's `to` form and A4)
- Rects: four interactive elements per card (Instructions only on card 1) laid out in non-overlapping rows within 512×342, e.g. `Word` top, `Answer` below it, buttons in a row near the bottom at `y: 300, h: 28`, spaced by at least their width so none overlap. Button name lengths all fit `8*len + 16 <= rect.w` (longest name "Start over", 10 chars → 96 px minimum; rects use `w: 110`).

### Story_Stack (`story-adventure.ts`)

- `name: 'Story Adventure'`, 1 card.
- Fields: `Welcome` (Welcome_Text, mentions "Continue story" and "Roll the dice", ≤ 300 chars), `Story` (100-600 char starting text), `Your idea` (empty), `Dice` (empty).
- Button `Continue story` — `persona`: storyteller description ≤ 500 chars. Script:

```
on mouseUp
  put field "Story" into storySoFar
  put field "Your idea" into idea
  put storySoFar & " " & idea into prompt
  ask agent prompt into reply
  put storySoFar & "

" & reply into field "Story"
end mouseUp
```

  (The blank line between `"` and `"` is a literal line break inside the string literal per A2, producing the required "previous text, then a blank line, then the reply" — Req 4.9.) The prompt is built from two fields and passed as one variable (`prompt`) rather than inline, satisfying "includes current text of Story and current text of Your idea" (Req 4.7) while the instruction to continue 2-3 sentences is folded into the persona plus a short literal suffix added to the prompt build: `put storySoFar & " " & idea & " Continue the story in 2 to 3 sentences." into prompt`. This keeps the prompt non-empty even when `Your idea` is empty (Req 4.12), because `storySoFar` plus the fixed instruction text is always non-empty.
  - `ask agent prompt into reply` sends to a variable, never directly into the `Story` field (Req 4.10); the field write happens in the following `put` statement, so a failed `ask agent` leaves `Story` untouched (Req 4.11, handled by the existing interpreter/BrowseModeApp error path that discards uncommitted ops on error).
  - `Your idea` is never written by this script (Req 4.17).
- Button `Roll the dice` — no persona. Script: `on mouseUp\n  put random(6) into field "Dice"\nend mouseUp` (Req 4.14-4.16).
- Rects: `Welcome` top strip, `Story` large middle field, `Your idea` and `Dice` smaller fields below it, the two buttons in the bottom row, all within 512×342 and non-overlapping.

### Notes_Stack (`notes-summarizer.ts`)

- `name: 'Notes Summarizer'`, 1 card.
- Fields: `Welcome` (Welcome_Text, mentions "Summarize", ≤ 300 chars), `Notes` (200-1200 char sample text), `Summary` (empty).
- Button `Summarize` — `persona: 'You are a precise note-taker.'`. Script:

```
on mouseUp
  put field "Notes" into notes
  put "Summarize the following notes in one sentence: " & notes into prompt
  ask agent prompt into field "Summary"
end mouseUp
```

  Here `ask agent ... into field "Summary"` is intentional and correct (Req 5.7): unlike Story, Notes replaces rather than appends, so writing straight into the field is right and does not hit the "replaces, does not append" pitfall from the Introduction, which only matters for Story. The prompt always includes the instruction text even when `Notes` is empty, so it stays non-empty (Req 5.10). A failed call leaves `Summary` unchanged via the same existing error path (Req 5.8).
- Rects: `Welcome` top, `Notes` large field, `Summary` field below it, `Summarize` button at the bottom, non-overlapping, within 512×342.

## Shared structural rules (all three stacks)

Enforced by construction and checked in `demo-stacks-structure.test.ts` for every Demo_Stack:

- `currentCardIndex: 0`; `metadata.createdAt`/`modifiedAt` are fixed ISO 8601 strings (e.g. `'2025-01-01T00:00:00.000Z'`).
- Card/button/field ids are prefixed per stack (`fc-*`, `story-*`, `notes-*`) so they are unique within the stack and never collide with `sampleStack`'s `card-*`/`btn-*`/`fld-*` ids or each other's prefixes (Req 2.4).
- No images, no inline colour (`Field`/`Button` here carry no colour-capable properties at all in the current `stack-types.ts`, so this is automatic), ASCII-only script text (Req 2.13 — field *text* may use accented letters, e.g. Spanish words in Flashcards).
- Every button/field name is unique per card (Req 2.12).
- Rects validated against the 512×342 canvas and checked pairwise for non-overlap in the structure test, rather than hand-verified only — the test computes rectangle intersection for every pair of objects on a card.

## Registry-ASTs test adjustment (Requirement 6)

`registry-asts.test.ts` currently asserts the *set* of script paths from every registered stack equals the fixture's keys exactly, which would fail the moment a fourth stack's scripts show up with no fixture entry. Change:

```ts
// Before: compares current keys to snapshot keys directly.
// After: only scripts belonging to ids present in the snapshot are compared.
const snapshotIds = new Set(
  Object.keys(snapshot).map((p) => p.slice(0, p.indexOf('.'))) // not reliable; see below
);
```

Simpler and robust approach actually used: build `current` keyed by `${entry.id}${path}` only for entries whose id already appears as a prefix of some snapshot key, by checking membership against a precomputed set of known snapshot-prefixed ids (today only `welcome`). Concretely:

```ts
const snapshotPrefixes = new Set(
  Object.keys(snapshot).map((k) => stackRegistry.find((e) => k.startsWith(e.id))?.id).filter(Boolean),
);
// fallback for ids not yet in stackRegistry's prefixes: fall back to 'welcome' only, since
// the fixture was captured before this feature existed and only contains 'welcome'.
```

Since in practice the fixture only ever contains `welcome` entries today, the change is: compute `current` only for `entry.id === 'welcome'` (i.e. filter `stackRegistry` down to entries whose id has a corresponding snapshot key prefix before building `current`), then run the same two `toEqual`/`toBe` checks as before, and keep the `it.each` AST-parse check over `Object.keys(snapshot)` unchanged (it never depended on the registry). This satisfies Req 6.1 and 6.5: a later new entry needs no edit here because the filter is structural ("does the fixture know this id?"), not an enumerated allow-list.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Save/load round trip for every registered stack

For any Registry_Entry and for any value of `currentCardIndex` within range for that entry's stack, replacing the stack's `currentCardIndex` with that value, then applying `saveStack` followed by `loadStack`, SHALL produce a stack deep-equal to the modified stack, and applying `saveStack` to the loaded stack's text again SHALL produce the identical JSON text.

**Validates: Requirements 8.1, 8.2**

### Property 2: Clicking never throws and never breaks validation

For any Registry_Entry and for any sequence of 1 to 30 clicks, each click chosen from the buttons present on the stack's current card at the time of the click, running those clicks through the Library_App with a Demo_Hook injected SHALL NOT throw, SHALL leave the stack accepted by the Stack_Validator after every click, and SHALL leave `currentCardIndex` within the bounds of the card list after every click. Every Script Error dialog shown during the sequence SHALL have a non-empty message and SHALL be dismissable.

**Validates: Requirements 8.3, 8.4**

Reflection on redundancy: Requirement 8.5 (Flashcards clicks never change Word/Answer text), 8.6 (dice always 1-6) and 8.7 (every non-`welcome` registry script tokenizes/parses) are each their own observable invariant and are not implied by Properties 1 or 2 — Property 2 only checks "doesn't throw / stays valid / index in range," not field-text stability or dice range, so they remain separate properties below rather than being folded in. Requirement 8.2's per-index save/load check and 8.1's whole-stack round trip are combined into Property 1 because both are "Save_Load gives back something equal," differing only in which field of the stack is varied before the round trip — one property with the index as part of the generated input covers both.

### Property 3: Flashcards clicks never alter card text

For any sequence of clicks on "Reveal", "Previous", "Next" and "Start over" in the Flashcards_Stack, no click SHALL change the text of any card's "Word" field or "Answer" field.

**Validates: Requirements 8.5**

### Property 4: Dice rolls stay in range

For any integer `k` from 1 to 20, performing `k` clicks on "Roll the dice" in the Story_Stack SHALL leave the "Dice" field holding a string representation of an integer from 1 to 6 after every click.

**Validates: Requirements 8.6**

### Property 5: Every non-welcome registry script parses

For any Registry_Entry whose id is not `welcome`, every Script found by walking that entry's stack SHALL tokenize and SHALL parse without error, and the stack SHALL contain at least one Script.

**Validates: Requirements 8.7**

## Error Handling

- Failed `ask agent` calls (Story, Notes): the existing `BrowseModeApp` error path already discards any uncommitted field writes from the failing handler run and shows the Script Error dialog with the hook's message (Requirements 4.11, 5.8) — no new error handling code is written, the stacks are designed so the only field write after `ask agent` is the one guarded by that existing mechanism.
- Malformed scripts: `Stack_Validator`, tokenizer and parser acceptance is enforced at test time (Requirement 2.1, 2.2, 7.1, 7.2); there is no runtime fallback because a Demo_Stack that fails these checks is a bug in this feature, not a condition the running app needs to recover from.
- `demoAnswer` always resolves `{ ok: true, text }` for the Demo_Hook used by tests, so tests that need a failure path (Requirement 7.10, 8.4) use a separate literal failing hook (`async () => ({ ok: false, message: '...' })`) defined alongside `demoHook` in `demo-hook.ts`, not `demoHook` itself.

## Testing Strategy

**Unit/example tests** (`flashcards.test.ts`, `story-adventure.test.ts`, `notes-summarizer.test.ts`, `demo-stacks-structure.test.ts`, edits to `registry.test.ts` and `registry-asts.test.ts`):

- Registry shape: ids/names/order/uniqueness (Req 1.1, 1.3, 1.4, 7.3), `welcome` first and `defaultStack` unchanged (Req 1.2, existing test).
- Open Stack dialog shows one button per entry + Cancel, and opens the chosen Demo_Stack, including the unsaved-changes confirmation path (Req 1.6-1.8, 7.4) — extends the existing `stack-library.integration.test.tsx`-style flow already in `src/ui/__tests__/`.
- Per-stack structure: field/button presence, `hidden` flag on `Answer`, persona length and presence/absence, rect containment and non-overlap, name-fits-rect, Welcome_Text content and length, ASCII script text (Req 2, 3, 4, 5, 7.5, 7.6).
- Flashcards behavior: Reveal shows Answer and is idempotent; Next/Previous/Start over hide-then-navigate including wraparound; last-card button is "Start over" (Req 3.7-3.12, 7.7, 7.12) — run with a Demo_Hook that fails the test if called, since Flashcards must never call the agent (Req 3.13, 7.7).
- Story: "Continue story" with a recording hook checks the prompt contains the Story and idea text and the persona equals the button's persona, and that Story becomes old text + blank line + reply (Req 7.8); "Roll the dice" with the real random source across many clicks (Req 7.11); failing hook leaves Story unchanged and shows the dialog (Req 7.10).
- Notes: "Summarize" with a recording hook checks the prompt, persona and that Summary is replaced (Req 7.9); failing hook leaves Summary unchanged (Req 7.10).
- `registry-asts.test.ts`: adjusted per the section above; still passes with no new fixture entries (Req 6.1, 6.2, 6.5).

**Property tests** (`demo-stacks.property.test.ts`, fast-check, ≥ 100 runs each, tag comment `Feature: demo-stacks, Property N: <text>`):

- Build inputs by mapping over `stackRegistry` (Requirement 8.9/8.10 — no hdefinitions of the three stacks are referenced directly, only the registry), so a stack registered later is automatically covered.
- Property 1 (save/load): generator picks a Registry_Entry and a valid `currentCardIndex`; uses `saveStack`/`loadStack` from `src/engine/stack-serialise.ts` directly (no UI).
- Property 2 (click sequences never throw/invalidate): generator picks a Registry_Entry and a sequence of "click the Nth button on the current card" steps (1-30), replayed against a mounted `BrowseModeApp` (or a lower-level harness that drives the same `onMouseUp`-dispatch path `BrowseModeApp` uses) with `demoHook` injected via the `agentHook` prop, asserting no throw, `validateStack(...).ok === true` after each click, and `0 <= currentCardIndex < cards.length`; also asserts any Script Error dialog text is non-empty and that the existing dismiss control closes it.
- Property 3 (Flashcards text stability): generator restricted to the `flashcards` entry and its five button names; after each click compares every card's Word/Answer text against the original stack.
- Property 4 (dice range): generator picks `k` in 1..20; clicks "Roll the dice" `k` times on the `story-adventure` entry and parses `Dice`'s text as an integer in 1..6 after each click.
- Property 5 (parses): generator iterates `stackRegistry` entries with id `!== 'welcome'`, walks every object with a `script` string, asserts `tokenize` then `parse` both return `ok: true`, and that at least one such script exists per entry.

No network call is made by any property test; `demoHook` wraps the pure, synchronous `demoAnswer` function (Req 8.10).
