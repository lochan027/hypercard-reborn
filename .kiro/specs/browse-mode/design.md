# Design Document: Browse Mode

## Overview

Browse mode is the primary view in HyperCard Reborn. It wires together the existing `src/engine/` stack model with a small React UI layer that lives in `src/ui/`. The UI renders the current card's buttons and fields at their `Rect`-specified pixel positions on a fixed 512 × 342 px canvas, displays a retro Mac-style menu bar, and lets users navigate between cards and edit field text.

The design keeps the engine completely decoupled from React: all engine functions are pure (or return a new `Stack` value) and are called from React event handlers and the initial render. `Stack` is held in a single `useState` at the `BrowseModeApp` level and flows down as props.

No new runtime npm packages are introduced. All UI code lives in `src/ui/`; `src/App.tsx` is updated to mount `BrowseModeApp`.

---

## Architecture

```mermaid
graph TD
    App["src/App.tsx"] --> BrowseModeApp["BrowseModeApp\n(src/ui/BrowseModeApp.tsx)"]
    BrowseModeApp --> MenuBar["MenuBar\n(src/ui/MenuBar.tsx)"]
    BrowseModeApp --> CardView["CardView\n(src/ui/CardView.tsx)"]
    CardView --> ButtonComponent["ButtonComponent\n(src/ui/ButtonComponent.tsx)"]
    CardView --> FieldComponent["FieldComponent\n(src/ui/FieldComponent.tsx)"]
    SampleStack["src/ui/sample-stack.ts"] --> BrowseModeApp
    Engine["src/engine/index.ts"] --> BrowseModeApp
    Engine --> ButtonComponent
    Engine --> FieldComponent
```

### Data flow

```mermaid
sequenceDiagram
    participant User
    participant MenuBar
    participant BrowseModeApp
    participant CardView
    participant Engine

    User->>MenuBar: click "Next"
    MenuBar->>BrowseModeApp: onNext()
    BrowseModeApp->>Engine: navigateNext(stack)
    Engine-->>BrowseModeApp: ok(newStack)
    BrowseModeApp->>BrowseModeApp: setStack(newStack)
    BrowseModeApp->>CardView: stack prop updated
    CardView->>CardView: re-renders with new currentCard

    User->>CardView: type in field
    CardView->>FieldComponent: onChange(value)
    FieldComponent->>BrowseModeApp: onFieldChange(cardId, fieldId, value)
    BrowseModeApp->>Engine: setFieldText(stack, cardId, fieldId, value)
    Engine-->>BrowseModeApp: ok(newStack)
    BrowseModeApp->>BrowseModeApp: setStack(newStack)

    User->>CardView: click button
    CardView->>ButtonComponent: onClick
    ButtonComponent->>Engine: dispatchMessage(target, msg, stack)
    Engine-->>ButtonComponent: DispatchResult (logged/ignored for now)
```

---

## Components and Interfaces

### Component 1: `src/ui/sample-stack.ts`

A module that exports one ready-made `Stack` with at least two cards, one background, and a mix of buttons and fields to exercise the UI.

```typescript
import type { Stack } from '../engine/index';

export const sampleStack: Stack = { /* ... */ };
```

The sample stack must pass `validateStack` from the engine.

---

### Component 2: `BrowseModeApp` (`src/ui/BrowseModeApp.tsx`)

Top-level component. Owns `Stack_State` via `useState(sampleStack)`. Passes callbacks down so child components never call `setStack` directly.

```typescript
interface BrowseModeAppProps {} // no external props needed

function BrowseModeApp(): JSX.Element
```

**Responsibilities**:
- Initialise state with `sampleStack`.
- Provide `handleNext`, `handlePrev` callbacks that call `navigateNext`/`navigatePrev` and call `setStack` on `ok`.
- Provide `handleFieldChange(cardId: string, fieldId: string, text: string)` that calls `setFieldText` and calls `setStack` on `ok`.
- Provide `handleButtonClick(cardId: string, buttonId: string)` that calls `dispatchMessage`.
- Render `<MenuBar>` and `<CardView>` with appropriate props.

---

### Component 3: `MenuBar` (`src/ui/MenuBar.tsx`)

```typescript
interface MenuBarProps {
  stackName: string;
  currentCardIndex: number;   // 0-based
  totalCards: number;
  onPrev: () => void;
  onNext: () => void;
}

function MenuBar(props: MenuBarProps): JSX.Element
```

**Responsibilities**:
- Display `stackName` as the window title area.
- Display `"Card {currentCardIndex + 1} of {totalCards}"` in the status area.
- Render two `<button>` elements: Previous and Next, each with an `aria-label`.
- Apply retro Mac styles: solid black bar, white text, pixel font, 2 px bottom border.

---

### Component 4: `CardView` (`src/ui/CardView.tsx`)

```typescript
interface CardViewProps {
  stack: Stack;
  onFieldChange: (cardId: string, fieldId: string, text: string) => void;
  onButtonClick: (cardId: string, buttonId: string) => void;
}

function CardView(props: CardViewProps): JSX.Element
```

**Responsibilities**:
- Call `currentCard(stack)` to get the active card.
- Render a fixed 512 × 342 px `<div>` with `position: relative` and `overflow: hidden` as the canvas.
- Render one `<ButtonComponent>` per `card.buttons` entry.
- Render one `<FieldComponent>` per `card.fields` entry.
- Scale the canvas to fit narrow viewports using a CSS `transform: scale(...)` wrapper.
- Carry `aria-label={card.name}` on the canvas container.

---

### Component 5: `ButtonComponent` (`src/ui/ButtonComponent.tsx`)

```typescript
interface ButtonComponentProps {
  button: Button;
  cardId: string;
  onClick: (cardId: string, buttonId: string) => void;
}

function ButtonComponent(props: ButtonComponentProps): JSX.Element
```

**Responsibilities**:
- Render a `<button>` with `position: absolute`, `left`, `top`, `width`, `height` from `button.rect`.
- Display `button.name` as text content.
- Call `onClick(cardId, button.id)` on click.
- Apply retro styles: white background, black text, 2 px solid black border.

---

### Component 6: `FieldComponent` (`src/ui/FieldComponent.tsx`)

```typescript
interface FieldComponentProps {
  field: Field;
  cardId: string;
  stack: Stack;
  onChange: (cardId: string, fieldId: string, text: string) => void;
}

function FieldComponent(props: FieldComponentProps): JSX.Element
```

**Responsibilities**:
- Call `getFieldText(stack, cardId, field.id)` to read the initial value; fall back to `''` on `err`.
- Render a `<textarea>` with `position: absolute`, geometry from `field.rect`.
- Call `onChange(cardId, field.id, e.target.value)` on the `change` event.
- Apply retro styles: white background, black text, 2 px solid black border, monospace font.
- `value` is always derived from the stack (`controlled component`), so changes from navigation re-render automatically.

---

## Data Models

### Props flow

```
BrowseModeApp
  stack: Stack                       ← useState(sampleStack)
  ├── MenuBar
  │     stackName: stack.name
  │     currentCardIndex: stack.currentCardIndex
  │     totalCards: stack.cards.length
  │     onPrev / onNext: handlers
  └── CardView
        stack: Stack
        onFieldChange / onButtonClick: handlers
          ├── ButtonComponent (per button)
          │     button: Button
          │     cardId: string
          │     onClick
          └── FieldComponent (per field)
                field: Field
                cardId: string
                stack: Stack
                onChange
```

### CSS layout model

The `CardView` canvas is a `512 × 342 px` block with `position: relative`. Each child is `position: absolute` with `left = rect.x`, `top = rect.y`, `width = rect.w`, `height = rect.h`. A wrapper `<div>` with `transform-origin: top left` applies a CSS scale so the canvas always fits the viewport width.

```
viewport
└── wrapper (overflow: hidden, padding: 0)
    └── canvas (512×342, position:relative, transform: scale(ratio))
        ├── <button> (position:absolute, left/top/w/h from Rect)
        └── <textarea> (position:absolute, left/top/w/h from Rect)
```

### Retro Mac style tokens

Defined once in `src/ui/retro.css` (or inline styles) and reused across components:

| Token | Value |
|---|---|
| `--hc-black` | `#000000` |
| `--hc-white` | `#FFFFFF` |
| `--hc-border` | `2px solid #000` |
| `--hc-font` | `'Chicago', 'Courier New', monospace` |
| `--hc-menu-height` | `20px` |

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Card_View renders all buttons and fields

*For any* card with an arbitrary number of buttons and fields, the rendered `CardView` contains exactly that many `<button>` elements and exactly that many `<textarea>` elements — no more, no fewer.

**Validates: Requirements 2.1**

### Property 2: Absolute positioning matches Rect

*For any* `Button` or `Field` with an arbitrary valid `Rect`, the corresponding rendered element has `style.left`, `style.top`, `style.width`, and `style.height` equal to `rect.x`, `rect.y`, `rect.w`, and `rect.h` (in pixels).

**Validates: Requirements 2.2**

### Property 3: Menu_Bar displays correct stack name

*For any* stack name string, the rendered `MenuBar` contains that string as visible text content.

**Validates: Requirements 3.2**

### Property 4: Menu_Bar displays correct card position

*For any* valid `currentCardIndex` (0-based) and `totalCards` (≥ 1), the rendered `MenuBar` displays the text `"Card {currentCardIndex + 1} of {totalCards}"`.

**Validates: Requirements 3.3**

### Property 5: Field_Component reflects field text from stack

*For any* field text value stored in the stack, the `<textarea>` rendered by `FieldComponent` has that string as its `value`.

**Validates: Requirements 5.2**

### Property 6: Button_Component displays button name

*For any* button name string, the rendered `ButtonComponent` has that string as its text content.

**Validates: Requirements 4.2**

---

## Error Handling

### `navigateNext` / `navigatePrev` returns `err`

**Condition**: Stack has zero cards (edge case; shouldn't occur with the sample stack, but handled defensively).  
**Response**: `BrowseModeApp` checks `result.ok` before calling `setStack`; if `!result.ok`, the existing `stack` state is preserved.  
**User impact**: None visible — the UI simply does not change.

### `setFieldText` returns `err`

**Condition**: `cardId` or `fieldId` passed from `FieldComponent` does not match the stack (should be impossible if components receive props from the same stack, but handled defensively).  
**Response**: `BrowseModeApp` skips the `setStack` call; the textarea reverts to the controlled value from the existing stack on next render.

### `getFieldText` returns `err` in `FieldComponent`

**Condition**: Field id or card id mismatch.  
**Response**: `FieldComponent` falls back to `''` as the textarea value and logs a console warning.

### `validateStack` failure on sample stack

**Condition**: Developer error in `sample-stack.ts` produces an invalid stack.  
**Response**: The UI mounts with an invalid stack; a defensive check in `BrowseModeApp` can call `validateStack` in development mode and log an error to the console.

---

## Testing Strategy

### Unit / Component Testing

- Use **Vitest** (already in devDependencies) with `@testing-library/react` or equivalent lightweight renderer for component tests.
- Each component gets a focused test file in `src/ui/__tests__/`.
- Example tests cover:
  - `sampleStack` passes `validateStack`.
  - `MenuBar` displays correct stack name and card position.
  - `MenuBar` Previous/Next buttons trigger `onPrev`/`onNext`.
  - `MenuBar` returns `err` leaves state unchanged.
  - `CardView` renders correct number of buttons and textareas.
  - `ButtonComponent` calls `onClick` on click and Enter keypress.
  - `FieldComponent` calls `onChange` on input change.
  - Navigation wrapping (last → first, first → last).

### Property-Based Testing

**Library**: fast-check (already in devDependencies).

Each property test runs a minimum of 100 iterations.

**Property 1 — Card_View renders all buttons and fields**  
Generate cards with arbitrary `buttons[]` and `fields[]` arrays. Render `CardView` and assert button count and textarea count match the generated arrays.  
Tag: `Feature: browse-mode, Property 1: Card_View renders all buttons and fields`

**Property 2 — Absolute positioning matches Rect**  
Generate arbitrary valid `Rect` values (non-negative `w`, `h`; integer coords). Render `ButtonComponent` / `FieldComponent` and assert CSS pixel values match.  
Tag: `Feature: browse-mode, Property 2: Absolute positioning matches Rect`

**Property 3 — MenuBar stack name**  
Generate arbitrary non-empty strings as `stackName`. Render `MenuBar` and assert the string appears in output.  
Tag: `Feature: browse-mode, Property 3: Menu_Bar displays correct stack name`

**Property 4 — MenuBar card position**  
Generate arbitrary integers `totalCards ≥ 1` and `0 ≤ currentCardIndex < totalCards`. Render `MenuBar` and assert `"Card {N} of {M}"` appears.  
Tag: `Feature: browse-mode, Property 4: Menu_Bar displays correct card position`

**Property 5 — FieldComponent reflects field text**  
Generate arbitrary strings as field text. Build a stack with that text and render `FieldComponent`; assert textarea value equals the generated string.  
Tag: `Feature: browse-mode, Property 5: Field_Component reflects field text from stack`

**Property 6 — ButtonComponent displays button name**  
Generate arbitrary non-empty strings as `button.name`. Render `ButtonComponent`; assert the name appears as text content.  
Tag: `Feature: browse-mode, Property 6: Button_Component displays button name`

### Integration Testing

- Render the full `BrowseModeApp` with the sample stack and exercise the complete navigation and field-edit flows as example-based integration tests (1–3 scenarios each).
