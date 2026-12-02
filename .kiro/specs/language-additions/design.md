# Design: Language Additions

## 1. Syntax summary

```
go [to] next [card]        go [to] previous [card]        go [to] card <expr>
wait <expr> second|seconds
hide|show button "<name>"      hide|show field "<name>"
random(<expr>)                 the number of cards
```

The printer always writes the canonical form: `go to next card`, `go to previous card`, `go to card <expr>`, `wait <expr> seconds`.

## 2. Decisions

| Decision | Choice | Reason |
|---|---|---|
| Reserved words | Only `wait`, `show`, `hide` become keyword tokens. `random`, `the`, `number`, `of`, `cards`, `second`, `seconds` stay `IDENT` and the parser matches them by context. | Each reserved word breaks existing scripts that use it as a variable. Statement verbs match the existing style (`put`, `get`, `go`). Words that only appear in a fixed phrase need no reservation. |
| `hidden` storage | Optional `hidden?: true` on `Button` and `Field` in the stack model. | HyperCard hides persist, and the app already keeps script results in the stack. Removing the key on show makes hide then show an exact round trip. |
| New environment members | All optional on `Environment` / `AsyncEnvironment`. | Existing environments in tests and `BrowseModeApp` keep compiling. Missing members give a clear error only when a script uses the feature. |
| Randomness | `Environment.random?(max)`. Default is `Math.random`. The interpreter clamps whatever the hook returns. | Tests get determinism and the 1..n guarantee holds even for a faulty source. |
| Waiting | `AsyncEnvironment.sleep?(ms)`. Default is `globalThis.setTimeout`. | Tests do not wait in real time. `setTimeout` is a global, not a DOM import. |
| Step cost of `wait` | One step, like every statement. | The existing counter is per statement. A different cost would need a new rule that nobody asked for. |
| Unknown object name in `show`/`hide` | No-op, no error. | Matches `setField` and `setButton` today. |
| `show`/`hide` target | A string-literal name, held in a `ButtonRef` or `FieldRef` node. | Reuses existing nodes and printing. Scripts cannot compute the name; that is also true of `put ... into field "x"`. |

## 3. Tokenizer (`tokenizer.ts`)

- Add `'WAIT' | 'SHOW' | 'HIDE'` to `TokenKind`, and `wait`, `show`, `hide` to `KEYWORDS` (lookup is already case-insensitive).
- Change the unrecognised-character message to `I didn't understand the character '<c>'.`

## 4. AST (`ast.ts`)

```ts
export interface WaitStmt { kind: 'WaitStmt'; seconds: Expr; line: number }
export interface VisibilityStmt {
  kind: 'VisibilityStmt';
  visible: boolean;                 // true = show, false = hide
  target: ButtonRef | FieldRef;
  line: number;
}
export interface RandomExpr { kind: 'RandomExpr'; max: Expr }
export interface CardCountExpr { kind: 'CardCountExpr' }
// Expr gains RandomExpr | CardCountExpr; Stmt gains WaitStmt | VisibilityStmt.
```

`index.ts` exports the four new types.

## 5. Parser (`parser.ts`)

### 5.1 Statements

`parseStmt` dispatches `WAIT`, `SHOW`, `HIDE`.

- `parseWait`: `WAIT <expr>`, then an `IDENT` whose lowercase value is `second` or `seconds`, then end of line.
- `parseVisibility`: `SHOW|HIDE`, then `BUTTON` or `FIELD`, then a `STRING`, then end of line.
- `parseGo` already handles optional `to` and `card`. Only its error branch changes (5.3).

### 5.2 Expressions

In `parsePrimary`:

- `IDENT` with lowercase value `random` and next token `LPAREN`: parse `( <expr> )` into `RandomExpr`. Otherwise it is a `VarRef`.
- `IDENT` `the` followed by `IDENT` `number` and `IDENT` `of`: require `IDENT` `cards`, else return the error `After 'the number of', expect 'cards'.` Any other use of `the` is a `VarRef`. A variable cannot be followed directly by another identifier in valid code, so this has no ambiguity.

The new default-case message in `parseStmt` lists `wait`, `show` and `hide`.

### 5.3 Error messages

One private helper builds every "unexpected token" message:

```ts
private unexpected(token: Token, context: string, options: string[]): Result<never, EngineError>
```

- Options format: `'a'`, `'a' or 'b'`, `'a', 'b' or 'c'`.
- `describe(token)`: `NEWLINE` gives "The line ended too soon." and `EOF` gives "The script ended too soon." Other tokens give `I didn't understand '<value>'.` (string tokens are shown with their quotes).
- The line is `token.line`. For `NEWLINE`/`EOF` tokens that is the line the token was produced on, which the tokenizer already sets.
- `expect(kind)` is only called where the kind is guaranteed (the first token of a statement). It keeps a plain-language message anyway, so no kind name can reach a user.

Call sites to convert: statement start, after `go` / `go to`, after `show`/`hide`, after `wait <expr>`, `into`, `then`, `times`, `end <x>`, handler name, container, expression start, closing `)`. Messages that already read as plain language keep their wording where it fits the form.

`go` gets two contexts: no `to` consumed gives context `go` with options `to`, `next`, `previous`, `card`. After `to`, context `go to` with options `next`, `previous`, `card`.

## 6. Printer (`printer.ts`)

| Node | Output |
|---|---|
| `GoToNextStmt` | `go to next card` |
| `GoPrevStmt` | `go to previous card` |
| `WaitStmt` | `wait <expr> seconds` |
| `VisibilityStmt` | `show\|hide <button\|field> "<escaped name>"` (reuses `printExpr` on the target) |
| `RandomExpr` | `random(<expr>)` |
| `CardCountExpr` | `the number of cards` |

Existing printer tests that expect `go to next` / `go to previous` are updated.

## 7. Interpreter (`interpreter.ts`)

### 7.1 Environment

```ts
interface Environment {
  // existing members unchanged
  setVisible?(kind: 'button' | 'field', name: string, visible: boolean): void;
  getCardCount?(): number;
  random?(max: number): number;   // returns an integer 1..max
}
interface AsyncEnvironment extends Environment {
  sleep?(ms: number): Promise<void>;
}
```

### 7.2 Expressions

`evalExpr`'s environment parameter widens to `Pick<Environment, 'getField' | 'getButton' | 'getCardCount' | 'random'>`.

- `RandomExpr`: evaluate `max`, `n = Math.floor(parseFloat(value))`. If `n` is not finite or `n < 1`, return `err('random needs a whole number of 1 or more', null)`. Call `env.random?.(n)` inside a try/catch (default `Math.floor(Math.random() * n) + 1`). If the result is not a finite number, use 1. Otherwise take `Math.floor` and clamp to `1..n`. Return `String(result)`.
- `CardCountExpr`: if `getCardCount` is missing, return an error. Otherwise call it inside a try/catch, and return `String(Math.max(0, Math.floor(count)))`, using 0 for a non-finite count.
- Expression errors carry `line: null` today. The statement handlers already replace that with the statement line when they return `{ kind: 'error' }`; the new statement cases do the same.

### 7.3 Statements

- `VisibilityStmt` (both interpreters): if `env.setVisible` is missing, return an error. Otherwise call it inside a try/catch with the statement line on failure.
- `WaitStmt`:
  - sync: error `wait needs the async interpreter` (same pattern as `AskStmt`).
  - async: evaluate `seconds`, `n = parseFloat(value)`. If `isNaN(n)`, return an error. Clamp to `0..10`, then `await (env.sleep ?? defaultSleep)(n * 1000)` inside a try/catch. The `execStmt` entry already charges one step.
- `defaultSleep(ms)` is `new Promise(r => globalThis.setTimeout(r, ms))`.

### 7.4 Limit on real time

The step limit counts statements, not time. A loop of 10,000 waits of 10 seconds would take about 28 hours of real time, and the step limit does not bound that. This spec does not add a time budget, because the requirement was a per-statement cap. A total wait budget per script run would be a small follow-up.

## 8. Stack model and UI

Engine side:

- `stack-types.ts`: `hidden?: true` on `Button` and `Field`.
- `stack-validate.ts`: `validateButton` and `validateField` accept an optional boolean `hidden`, reject any other type, and keep the property only when it is `true`. Today the validators rebuild each object from known keys, so without this change `hidden` would be dropped on save and load.
- `stack-runtime.ts`: new pure function `setObjectHidden(stack, cardId, kind, objectId, hidden): Result<Stack>`. Hiding sets `hidden: true`. Showing removes the key. Unknown card or object returns an error, as `setFieldText` does.
- `index.ts` exports `setObjectHidden`.

UI side:

- `BrowseModeApp.tsx` env: `setVisible` finds the object by name on the working card, records `{ kind: 'setHidden', cardId, objectKind, objectId, hidden }` into `ops`, and `applyOps` replays it with `setObjectHidden`. `getCardCount` returns `working.cards.length`. Errors discard `ops` as they do now (Requirement 5.7). While a `wait` runs, the button stays in its pending state, which already blocks repeat clicks.
- `CardView.tsx`: in browse mode, filter out objects with `hidden`. In author mode, render them and pass a `hidden` flag.
- `ButtonComponent.tsx`, `FieldComponent.tsx`, `retro.css`: when `hidden` is set in author mode, add a 2px dashed border, a small pixel-font `hidden` tag in a corner, and `hidden` in the accessible name. The tag is black on white with a 2px border, so it stays readable over the object.

## 9. Testing

Examples: every `go` form, the two `go` error messages, parse/print for each new construct, sync `wait` error, `show`/`hide` of a missing object, missing-hook errors, hooks that throw.

Property tests (fast-check, in `src/engine/__tests__/language-additions.property.test.ts`; the hide/show one sits next to the stack tests):

| Property | Generator and check |
|---|---|
| Round trip | Programs built from the existing generators plus `WaitStmt`, `VisibilityStmt`, `RandomExpr`, `CardCountExpr`, `GoTo*` nodes. `parse(tokenize(printProgram(p)))` equals `p` with lines stripped. The identifier generator excludes `wait`, `show`, `hide` (and keeps the existing exclusions). It deliberately allows `random`, `the`, `number`, `of`, `cards` as variable names. |
| `random` range | `n` in 1..10^6 and a random source that is a mix of valid values, negatives, `NaN`, `±Infinity` and values above `n`. The result is an integer in `1..n`. Also run with no injected source. |
| Hide then show | Arbitrary stack from the existing stack generator, pick a visible button or field, apply `setObjectHidden(true)` then `(false)`. The stack deep-equals the original. Also run through the interpreter with a recording env: `hide X` then `show X` ends visible. |
| Step limit with wait | `repeat <big> times` containing `wait`, small step limit, instant `sleep`. Result is `stepLimitExceeded`, and the `sleep` call count is at most the number of executed steps. |
| Never throws and errors | Arbitrary strings and token-soup built from the new keywords. `tokenize`/`parse` return a `Result`, never throw. Errors have an integer `line >= 1` and no token kind names. |

An import check test (or lint rule if one exists) confirms `src/engine/**` has no `react` or DOM imports.
