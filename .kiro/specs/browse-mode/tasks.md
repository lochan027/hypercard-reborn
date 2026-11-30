# Implementation Plan: Browse Mode

## Overview

Implement the browse-mode React UI in `src/ui/` by building components bottom-up (leaf components first, then composition), wiring them together in `BrowseModeApp`, and updating `src/App.tsx` to mount the new UI. Property tests are added close to each component to catch regressions early.

## Tasks

- [x] 1. Set up `src/ui/` structure, shared styles, and sample stack
  - Create the `src/ui/` directory.
  - Create `src/ui/retro.css` with the retro Mac CSS custom properties (`--hc-black`, `--hc-white`, `--hc-border`, `--hc-font`, `--hc-menu-height`) and base resets for button and textarea.
  - Create `src/ui/sample-stack.ts` exporting a `Stack` with at least two cards, one background, at least one button and one field per card.
  - _Requirements: 1.1, 1.2, 1.4, 8.1, 8.2, 8.3_

- [x] 2. Implement `ButtonComponent`
  - [x] 2.1 Create `src/ui/ButtonComponent.tsx`
    - Render a `<button>` with `position: absolute`; derive `left`, `top`, `width`, `height` from `button.rect`.
    - Display `button.name` as text.
    - Call `onClick(cardId, button.id)` on click.
    - Import styles from `retro.css`; apply 2 px solid black border, white background, black text.
    - _Requirements: 4.1, 4.2, 4.3, 4.5_

  - [x] 2.2 Write property tests for `ButtonComponent`
    - **Property 2: Absolute positioning matches Rect** — generate random valid `Rect` values, render `ButtonComponent`, assert CSS values match.
    - **Property 6: Button_Component displays button name** — generate random button names, assert text content matches.
    - **Validates: Requirements 4.2, 2.2**
    - Tag: `Feature: browse-mode, Property 2 & 6`

  - [x] 2.3 Write unit tests for `ButtonComponent`
    - Test: `onClick` fires with correct `cardId` and `button.id` on click event.
    - Test: `onClick` fires on Enter key press (keyboard accessibility).
    - _Requirements: 4.4, 4.5_

- [x] 3. Implement `FieldComponent`
  - [x] 3.1 Create `src/ui/FieldComponent.tsx`
    - Render a `<textarea>` with `position: absolute`; derive geometry from `field.rect`.
    - Derive controlled `value` from `getFieldText(stack, cardId, field.id)`; fall back to `''` on `err`.
    - Call `onChange(cardId, field.id, e.target.value)` on the change event.
    - Apply retro styles: white background, black text, 2 px border, monospace font.
    - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6_

  - [x] 3.2 Write property tests for `FieldComponent`
    - **Property 5: Field_Component reflects field text from stack** — generate arbitrary field text, build matching stack, render `FieldComponent`, assert textarea value equals generated text.
    - **Validates: Requirements 5.2**
    - Tag: `Feature: browse-mode, Property 5`

  - [x] 3.3 Write unit tests for `FieldComponent`
    - Test: `onChange` fires with correct ids and new value on input change.
    - Test: when `getFieldText` returns `err`, textarea value is `''`.
    - _Requirements: 5.3, 5.4_

- [x] 4. Implement `MenuBar`
  - [x] 4.1 Create `src/ui/MenuBar.tsx`
    - Render a fixed bar at the top of the viewport: black background, white text, 2 px bottom border, pixel font.
    - Display `stackName` and `"Card {currentCardIndex + 1} of {totalCards}"`.
    - Render two `<button>` elements: Previous (`aria-label="Previous card"`) and Next (`aria-label="Next card"`).
    - Call `onPrev` / `onNext` on click.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [x] 4.2 Write property tests for `MenuBar`
    - **Property 3: Menu_Bar displays correct stack name** — generate arbitrary non-empty stack names, render `MenuBar`, assert name appears in output.
    - **Property 4: Menu_Bar displays correct card position** — generate arbitrary `totalCards ≥ 1` and valid `currentCardIndex`, render `MenuBar`, assert displayed text matches `"Card N of M"`.
    - **Validates: Requirements 3.2, 3.3**
    - Tag: `Feature: browse-mode, Property 3 & 4`

  - [x] 4.3 Write unit tests for `MenuBar`
    - Test: `onPrev` callback fires when Previous button is clicked.
    - Test: `onNext` callback fires when Next button is clicked.
    - Test: Previous and Next buttons have correct `aria-label` attributes.
    - _Requirements: 3.5, 3.6, 3.7_

- [x] 5. Checkpoint — Ensure all leaf component tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement `CardView`
  - [x] 6.1 Create `src/ui/CardView.tsx`
    - Call `currentCard(stack)` to get the active card.
    - Render a fixed 512 × 342 px canvas `<div>` with `position: relative` and `aria-label={card.name}`.
    - Render one `<ButtonComponent>` per `card.buttons` entry and one `<FieldComponent>` per `card.fields` entry.
    - Wrap the canvas in a scale wrapper that applies `transform: scale(ratio)` with `transform-origin: top left` where `ratio = viewportWidth / 512`.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 7.4_

  - [x] 6.2 Write property tests for `CardView`
    - **Property 1: Card_View renders all buttons and fields** — generate stacks with cards that have arbitrary-length `buttons[]` and `fields[]` arrays; render `CardView`; assert rendered `<button>` count equals `buttons.length` and `<textarea>` count equals `fields.length`.
    - **Validates: Requirements 2.1**
    - Tag: `Feature: browse-mode, Property 1`

  - [x] 6.3 Write unit tests for `CardView`
    - Test: canvas has `width: 512px` and `height: 342px`.
    - Test: `onButtonClick` and `onFieldChange` are forwarded to the correct child components.
    - _Requirements: 2.3_

- [x] 7. Implement `BrowseModeApp` and wire everything together
  - [x] 7.1 Create `src/ui/BrowseModeApp.tsx`
    - Import and initialise `useState(sampleStack)`.
    - Implement `handleNext`: call `navigateNext(stack)`, call `setStack` on `ok`.
    - Implement `handlePrev`: call `navigatePrev(stack)`, call `setStack` on `ok`.
    - Implement `handleFieldChange(cardId, fieldId, text)`: call `setFieldText(stack, cardId, fieldId, text)`, call `setStack` on `ok`.
    - Implement `handleButtonClick(cardId, buttonId)`: call `dispatchMessage({ kind: 'button', cardId, objectId: buttonId }, { handlerName: 'mouseUp', args: [] }, stack)`.
    - Render `<MenuBar>` and `<CardView>` with appropriate props.
    - _Requirements: 1.3, 3.5, 3.6, 3.8, 4.4, 5.3, 5.4, 6.1, 6.2, 6.3, 6.4, 8.1, 8.2_

  - [x] 7.2 Write unit tests for `BrowseModeApp`
    - Test: initial state is `sampleStack` (stack name appears in MenuBar).
    - Test: clicking Next updates card position indicator.
    - Test: clicking Prev wraps from first card to last.
    - Test: editing a field updates the textarea value on re-render.
    - Test: when `navigateNext` returns `err`, state is unchanged.
    - _Requirements: 1.3, 3.8, 5.4, 6.1, 6.2_

- [x] 8. Update `src/App.tsx` to mount browse mode
  - Replace the placeholder content in `src/App.tsx` with `<BrowseModeApp />`.
  - Import `BrowseModeApp` from `src/ui/BrowseModeApp`.
  - Remove unused imports (`heroImg`, `reactLogo`, `viteLogo`, the counter `useState`).
  - _Requirements: 8.4_

- [x] 9. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Property tests use **fast-check** (already in devDependencies); each test must run at least 100 iterations.
- Each property test is tagged with `Feature: browse-mode, Property N: <description>` in a comment above the test.
- All engine imports go through `src/engine/index.ts` only — never import sibling engine files directly.
- `@testing-library/react` is not currently in devDependencies; the property and unit tests for components can use Vitest's jsdom environment with manual DOM assertions, or the team may add `@testing-library/react` as a devDependency (dev-only, not a runtime dependency, so requirement 8.3 is not violated).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "3.3", "4.2", "4.3"] },
    { "id": 3, "tasks": ["5"] },
    { "id": 4, "tasks": ["6.1"] },
    { "id": 5, "tasks": ["6.2", "6.3"] },
    { "id": 6, "tasks": ["7.1"] },
    { "id": 7, "tasks": ["7.2"] },
    { "id": 8, "tasks": ["8"] },
    { "id": 9, "tasks": ["9"] }
  ]
}
```
