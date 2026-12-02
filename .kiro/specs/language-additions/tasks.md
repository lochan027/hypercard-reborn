# Implementation Plan: Language Additions

## Overview

Adds optional-`to` coverage, plain-language errors, `wait`, `show`/`hide`, `random(n)` and `the number of cards` to the HyperTalk engine, plus the `hidden` flag and rendering that `show`/`hide` needs. See `requirements.md` and `design.md`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 1, "tasks": ["1", "2"] },
    { "id": 2, "tasks": ["3", "4", "5"] },
    { "id": 3, "tasks": ["6", "7", "8"] },
    { "id": 4, "tasks": ["9", "10"] },
    { "id": 5, "tasks": ["11"] }
  ]
}
```

## Tasks

- [x] 1. Tokenizer and AST
  Satisfies: REQ 2.8, 3.1, 4.1, 6.1, 7.1, 8.3
  - In `tokenizer.ts`, add `WAIT`, `SHOW`, `HIDE` to `TokenKind` and `KEYWORDS`. Do not reserve any other word.
  - Change the unrecognised-character message to `I didn't understand the character '<c>'.`
  - In `ast.ts`, add `WaitStmt`, `VisibilityStmt`, `RandomExpr`, `CardCountExpr`, and extend `Stmt` and `Expr`.
  - Export the new types from `index.ts`.
  - Update `tokenizer.test.ts` keyword cases and the unrecognised-character assertion.

- [x] 2. Stack model: `hidden` flag
  Satisfies: REQ 5.1, 5.2, 5.3
  - Add `hidden?: true` to `Button` and `Field` in `stack-types.ts`.
  - In `stack-validate.ts`, accept an optional boolean `hidden` on buttons and fields, reject other types with a message naming the object and property, and keep the key only when `true`.
  - Add `setObjectHidden(stack, cardId, kind, objectId, hidden)` to `stack-runtime.ts`. Hiding sets `hidden: true`; showing deletes the key. Unknown card or object returns an error `Result`. Export from `index.ts`.
  - Example tests: save/load keeps `hidden`; a stack without it loads unchanged; `hidden: "yes"` is rejected.

- [x] 3. Parser: error helper and `go` messages
  Satisfies: REQ 1.1–1.3, 1.5, 2.1–2.6
  - Add the `unexpected(token, context, options)` helper and `describe(token)` (design 5.3).
  - Convert the existing call sites listed in design 5.3 to use it. Replace the raw `expect()` message with plain language.
  - Split the `go` error into the `go` and `go to` contexts.
  - Update existing parser tests that assert old message text.
  - Example tests: all `go` forms in Requirement 1, the exact messages for `go nowhere` and `go to nowhere`, line numbers on a multi-line script, `NEWLINE`/`EOF` wording.

- [x] 4. Parser: new statements and expressions
  Satisfies: REQ 3.1, 4.1, 6.1, 7.1, 7.2, 2.7
  - Add `parseWait` and `parseVisibility`; extend the `parseStmt` dispatch and its default-case message.
  - In `parsePrimary`, add `random(` and `the number of cards` with the contextual matching in design 5.2. Words stay usable as variable names elsewhere.
  - Example tests: each form in several letter cases, `second` and `seconds`, `random` and `the` as variable names, `the number of cows` error, `hide card "x"` error.

- [x] 5. Interpreter environment and expression evaluation
  Satisfies: REQ 6.3–6.7, 7.4, 7.5, 8.2
  - Add the optional `setVisible`, `getCardCount`, `random` members to `Environment` and `sleep` to `AsyncEnvironment`.
  - Widen `evalExpr`'s environment type. Implement `RandomExpr` (clamping, default source, try/catch) and `CardCountExpr` as in design 7.2.
  - Example tests: injected source used; hostile sources clamped; `random(0)` and `random("x")` return errors; missing `getCardCount` returns an error; throwing hooks return errors.

- [x] 6. Interpreter statements
  Satisfies: REQ 3.3–3.8, 4.3–4.6, 8.2
  - Implement `VisibilityStmt` in both interpreters.
  - Implement `WaitStmt`: async clamp to 0..10, injectable `sleep`, default `setTimeout` sleep, NaN error; sync error.
  - Example tests: `wait 30 seconds` sleeps 10000 ms; `wait -2 seconds` sleeps 0; `wait 0.5 seconds` sleeps 500; `wait "abc" seconds` errors; each wait costs one step; `sleep` that rejects returns an error with the line number; `hide`/`show` call `setVisible` with the right arguments; missing hook errors.

- [x] 7. Printer
  Satisfies: REQ 1.4, 3.2, 4.2, 6.2, 7.3
  - Add the new cases from design section 6. Change go-next and go-previous output to the canonical forms.
  - Update `printer.test.ts` and any other test that asserts `go to next` / `go to previous` output.
  - Example tests for each new node, including a button name with quotes and backslashes.

- [x] 8. Rendering of hidden objects
  Satisfies: REQ 5.4–5.6
  - In `CardView.tsx`, skip hidden buttons and fields in browse mode. In author mode, render them and pass `hidden`.
  - In `ButtonComponent.tsx` and `FieldComponent.tsx`, add the hidden marking (dashed 2px border, pixel-font `hidden` tag, "hidden" in the accessible name). Add styles to `retro.css`, black and white only.
  - Component tests: browse mode has no element for a hidden object; author mode renders it with the tag and accessible name; the object stays selectable and keyboard focusable in author mode; mode toggling leaves `hidden` unchanged.

- [x] 9. Browse-mode wiring
  Satisfies: REQ 4.3, 4.4, 5.7, 7.6
  - In the `BrowseModeApp.tsx` environment, add `setVisible` (look up by name on the working card, record a `setHidden` op), `getCardCount` (`working.cards.length`). Extend `RecordedOp` and `applyOps` to replay `setHidden` through `setObjectHidden`.
  - Integration tests: a button script with `hide button "Reveal"` hides it after the click; `show field "Answer"` reveals a hidden field; a script that hides an object and then errors leaves the stack unchanged; `go to card the number of cards` lands on the last card.

- [x] 10. Property-based tests
  Satisfies: REQ 9.1–9.5, 8.1
  - Create `src/engine/__tests__/language-additions.property.test.ts` with the round-trip, `random` range, step-limit-with-wait and never-throws/error-shape properties from design section 9. Extend the keyword exclusion list in the generator to include `wait`, `show`, `hide`.
  - Create the hide-then-show property next to the other stack tests, using the existing stack generator, at the stack level and at the interpreter level.
  - Use at least 100 runs per property, and seed-print on failure (fast-check default).

- [x] 11. Compatibility and final checks
  Satisfies: REQ 8.3–8.5, 9.6
  - Test that every script in the sample stack and the built-in stack registry parses to the same AST as before (compare against a snapshot taken before task 1).
  - Add a test or lint check that `src/engine/**` imports nothing from `react`, `react-dom` or DOM-only modules.
  - Run `tsc` in strict mode, the linter and the full Vitest suite. Fix any test that asserted old message text or old `go` printing.
