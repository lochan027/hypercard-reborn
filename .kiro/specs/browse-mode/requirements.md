# Requirements Document

## Introduction

Browse mode is the primary interactive UI for HyperCard Reborn. It renders the current card of a `Stack` in the browser, displays each card's buttons and fields at their absolute pixel positions, and lets users navigate between cards. A retro Mac-style menu bar sits at the top of the screen. Clicking a button dispatches a `mouseUp` message through the existing `dispatchMessage` engine API; editing a field calls `setFieldText` on the runtime. A hard-coded sample stack defined in `src/ui/sample-stack.ts` seeds the app so it works without a file loader. All new code lives in `src/ui/` and imports engine types and functions exclusively from `src/engine/index.ts`. No new runtime npm packages are allowed.

## Glossary

- **Browse_Mode_UI**: The React application that renders browse mode (all components and hooks in `src/ui/`).
- **Card_View**: The React component that positions and renders all buttons and fields of a single `Card` on a fixed-size canvas.
- **Menu_Bar**: The React component that renders the retro Mac-style menu bar at the top of the viewport.
- **Button_Component**: The React component that renders a single `Button` from the stack model.
- **Field_Component**: The React component that renders a single `Field` as an editable `<textarea>`.
- **Sample_Stack**: A hard-coded `Stack` value exported from `src/ui/sample-stack.ts`, used as the initial application state.
- **Stack_State**: The React state variable (a `Stack` value) that the UI reads for rendering and updates after mutations.
- **Engine**: The existing code in `src/engine/index.ts` and its sibling files.
- **Rect**: The `{ x, y, w, h }` interface from the Engine, used to place elements with absolute CSS positioning.
- **Dispatcher**: The `dispatchMessage` function from the Engine.
- **Runtime**: The navigation and field functions (`navigateNext`, `navigatePrev`, `navigateTo`, `getFieldText`, `setFieldText`) from the Engine.

---

## Requirements

### Requirement 1: Sample Stack Seed Data

**User Story:** As a developer running the app for the first time, I want a hard-coded sample stack with multiple cards, buttons, and fields, so that browse mode is immediately interactive without requiring a file loader.

#### Acceptance Criteria

1. THE Browse_Mode_UI SHALL provide a `src/ui/sample-stack.ts` module that exports a single `Stack` value conforming to the `Stack` interface from the Engine.
2. THE Sample_Stack SHALL contain at least two `Card` entries.
3. WHEN the application mounts, THE Browse_Mode_UI SHALL initialise `Stack_State` with the `Sample_Stack` value.
4. THE Sample_Stack SHALL pass `validateStack` without returning `err`.

---

### Requirement 2: Card Canvas Layout

**User Story:** As a user viewing a HyperCard stack, I want each card to display its buttons and fields at their correct pixel positions, so that the visual layout matches the original card design.

#### Acceptance Criteria

1. THE Card_View SHALL render every `Button` and `Field` belonging to `currentCard(Stack_State)`.
2. THE Card_View SHALL position each element using CSS `position: absolute` with `left`, `top`, `width`, and `height` values derived directly from the element's `Rect`.
3. THE Card_View SHALL be contained within a fixed-size canvas element with explicit pixel dimensions matching a classic HyperCard card (512 × 342 px).
4. WHEN the viewport is narrower than the canvas, THE Card_View SHALL remain fully visible without horizontal overflow clipping the canvas (a CSS scale transform is acceptable).
5. THE Card_View SHALL apply the 1-bit retro Mac aesthetic: black and white only, 2 px borders, no colour fills.

---

### Requirement 3: Menu Bar

**User Story:** As a user, I want a retro Mac-style menu bar at the top of the screen, so that I can see the stack name and access navigation controls in a familiar HyperCard chrome.

#### Acceptance Criteria

1. THE Menu_Bar SHALL be rendered at the top of the viewport on every render.
2. THE Menu_Bar SHALL display the name of the current `Stack_State` (the `Stack.name` field).
3. THE Menu_Bar SHALL display the current card position as "Card N of M" where N is `currentCardIndex + 1` and M is `cards.length`.
4. THE Menu_Bar SHALL apply the 1-bit retro Mac aesthetic: black background, white text, 2 px bottom border, pixel font.
5. WHEN the user activates the "Previous" control, THE Menu_Bar SHALL call `navigatePrev` and update `Stack_State` with the returned stack.
6. WHEN the user activates the "Next" control, THE Menu_Bar SHALL call `navigateNext` and update `Stack_State` with the returned stack.
7. THE Menu_Bar navigation controls SHALL be keyboard-accessible (focusable and activatable with Enter/Space).
8. IF `navigatePrev` or `navigateNext` returns `err`, THEN THE Menu_Bar SHALL leave `Stack_State` unchanged.

---

### Requirement 4: Button Rendering and Interaction

**User Story:** As a user clicking a button on a card, I want the button to dispatch a `mouseUp` message through the engine, so that any HyperTalk scripts attached to the button or its ancestors can respond.

#### Acceptance Criteria

1. THE Button_Component SHALL render as a `<button>` element.
2. THE Button_Component SHALL display the `Button.name` field as its visible label.
3. THE Button_Component SHALL apply the 1-bit retro Mac aesthetic: white background, black text, 2 px solid black border.
4. WHEN the user clicks or keyboard-activates the Button_Component, THE Button_Component SHALL call `dispatchMessage` with target `{ kind: 'button', cardId, objectId: button.id }` and message `{ handlerName: 'mouseUp', args: [] }`.
5. THE Button_Component SHALL be keyboard-accessible (focusable via Tab, activatable with Enter/Space).
6. THE Button_Component SHALL apply visual hover and focus styles consistent with the retro Mac aesthetic.

---

### Requirement 5: Field Rendering and Editing

**User Story:** As a user viewing a card, I want to read and edit field text directly on the canvas, so that I can interact with text fields as in the original HyperCard browse mode.

#### Acceptance Criteria

1. THE Field_Component SHALL render as a `<textarea>` element.
2. THE Field_Component SHALL initialise its value from `getFieldText(Stack_State, cardId, field.id)`.
3. WHEN the user edits the Field_Component, THE Field_Component SHALL call `setFieldText` with the new value and update `Stack_State` with the returned stack.
4. IF `setFieldText` returns `err`, THEN THE Field_Component SHALL leave `Stack_State` unchanged.
5. THE Field_Component SHALL apply the 1-bit retro Mac aesthetic: white background, black text, 2 px solid black border, monospace pixel font.
6. THE Field_Component SHALL be keyboard-accessible (focusable via Tab).
7. WHEN the card changes (navigation event), THE Field_Component SHALL reflect the field text of the newly current card.

---

### Requirement 6: Navigation Consistency

**User Story:** As a user navigating through a stack, I want card transitions to be consistent and wrap around, so that I can cycle through all cards without hitting a dead end.

#### Acceptance Criteria

1. WHEN `navigateNext` is called on the last card, THE Browse_Mode_UI SHALL wrap around and display the first card.
2. WHEN `navigatePrev` is called on the first card, THE Browse_Mode_UI SHALL wrap around and display the last card.
3. THE Browse_Mode_UI SHALL re-render the Card_View immediately after each navigation event with the updated card content.
4. THE Browse_Mode_UI SHALL update the Menu_Bar card position indicator immediately after each navigation event.

---

### Requirement 7: Accessibility

**User Story:** As a keyboard-only user, I want every interactive element to be reachable and operable without a mouse, so that browse mode is accessible.

#### Acceptance Criteria

1. THE Browse_Mode_UI SHALL ensure that every `<button>` and `<textarea>` element is included in the natural tab order.
2. THE Browse_Mode_UI SHALL provide visible focus indicators on all interactive elements that meet WCAG 2.1 AA contrast requirements against the black-and-white palette.
3. THE Menu_Bar navigation controls SHALL have descriptive `aria-label` attributes (e.g., `aria-label="Previous card"` and `aria-label="Next card"`).
4. THE Card_View canvas container SHALL carry an `aria-label` or `aria-labelledby` attribute identifying the current card name.

---

### Requirement 8: Module and Dependency Constraints

**User Story:** As a developer maintaining the codebase, I want all UI code isolated in `src/ui/` with no new runtime dependencies, so that the engine remains pure and the bundle stays small.

#### Acceptance Criteria

1. THE Browse_Mode_UI SHALL place all new React components, hooks, and helpers in the `src/ui/` directory.
2. THE Browse_Mode_UI SHALL import engine types and functions exclusively from `src/engine/index.ts`.
3. THE Browse_Mode_UI SHALL NOT introduce any new entries in the `dependencies` section of `package.json`.
4. THE Browse_Mode_UI SHALL update `src/App.tsx` to render the top-level browse mode component, replacing the current placeholder content.
