## Introduction

Extend the HyperTalk engine in `src/engine` with six small language additions: an optional `to` in `go`, plain-language parser errors, `wait N seconds`, `show`/`hide` for buttons and fields, `random(n)`, and `the number of cards`. The tokenizer, parser, printer and interpreter are updated. `show`/`hide` also needs a persisted `hidden` flag and a small change to card rendering.

Out of scope: `hide`/`show` for cards or backgrounds, `wait ... ticks`, `the number of` for anything other than cards, `random` with a range (`random(a, b)`), a UI to toggle hidden in author mode, and changes to agent buttons.

Status of item 1: `parseGo` already accepts an optional `to` and an optional trailing `card`. This spec keeps that behaviour and adds the missing test coverage and printer output (Requirement 1).

Constraints that apply to every requirement:

- Code in `src/engine` imports nothing from React or the DOM.
- Engine functions return `Result` values or `InterpreterResult` values. They never throw.
- No new runtime dependencies.
- Scripts that parse and run today keep the same behaviour (Requirement 8).

## Requirements

### Requirement 1: Optional `to` in `go`

**User Story:** As a stack author, I want to write `go next card` as well as `go to next card`, so that scripts read the way I would say them.

1. WHEN the parser receives `go next card`, `go to next card`, `go next` or `go to next` THEN it shall produce a go-to-next AST node.
2. WHEN the parser receives `go previous card`, `go to previous card`, `go previous` or `go to previous` THEN it shall produce a go-to-previous AST node.
3. WHEN the parser receives `go card <expr>` or `go to card <expr>` THEN it shall produce a go-to-card AST node with the target expression.
4. WHEN the printer prints a go-to-next, go-to-previous or go-to-card node THEN it shall use the canonical form `go to next card`, `go to previous card` or `go to card <expr>`, and parsing that output shall give back an equal node.
5. WHEN keywords in a `go` statement are written in any letter case THEN the parser shall accept them.

### Requirement 2: Plain-language parser errors

**User Story:** As a stack author, I want error messages that say what I wrote and what was expected, so that I can fix a script without knowing how the parser works.

1. WHEN the parser meets a token it cannot use THEN the error message shall have the form `I didn't understand '<text>'. After '<context>', expect <options>.`, where `<options>` is a list of quoted words separated by commas, with ` or ` before the last one and no comma before it.
2. WHEN the offending token is a line break or the end of the script THEN the first sentence shall be `The line ended too soon.` or `The script ended too soon.` instead of quoting the token.
3. WHEN the source is `go nowhere` THEN the message shall be `I didn't understand 'nowhere'. After 'go', expect 'to', 'next', 'previous' or 'card'.`
4. WHEN the source is `go to nowhere` THEN the message shall be `I didn't understand 'nowhere'. After 'go to', expect 'next', 'previous' or 'card'.`
5. WHEN a parser error is returned THEN `error.line` shall be the 1-based line of the offending token, never `null`.
6. WHEN a parser or tokenizer error is returned THEN its message shall not contain internal token kind names such as `NEWLINE`, `IDENT`, `EOF` or `LPAREN`.
7. WHEN the parser rejects the new syntax (`wait`, `show`, `hide`, `random(`, `the number of`) THEN the message shall follow the same form and name the words that were expected (for example `After 'hide', expect 'button' or 'field'.`).
8. WHEN the tokenizer meets a character it does not recognise THEN the message shall be `I didn't understand the character '<c>'.` with the line number of that character.

### Requirement 3: `wait N seconds`

**User Story:** As a stack author, I want a script to pause for a moment, so that I can sequence changes on a card.

1. WHEN the parser receives `wait <expr> seconds` or `wait <expr> second` THEN it shall produce a wait AST node holding the expression.
2. WHEN the printer prints a wait node THEN it shall print `wait <expr> seconds`.
3. WHEN the async interpreter runs a wait statement THEN it shall evaluate the expression, then pause for that many seconds, then continue with the next statement.
4. WHEN the evaluated value is greater than 10 THEN the pause shall be 10 seconds. WHEN it is less than 0 THEN the pause shall be 0. Fractions such as `0.5` are allowed.
5. WHEN the evaluated value is not a number THEN the interpreter shall return an error result naming the line and saying that `wait` needs a number of seconds.
6. WHEN a wait statement runs THEN it shall count as one step toward the step limit, like any other statement.
7. WHEN the sync interpreter meets a wait statement THEN it shall return an error result saying that `wait` needs the async interpreter, on the same terms as `ask agent`.
8. WHEN a test supplies a `sleep` function in the async environment THEN the interpreter shall call it instead of a real timer, passing the pause in milliseconds.

### Requirement 4: `show` and `hide` statements

**User Story:** As a stack author, I want to hide and show buttons and fields from a script, so that a card can reveal things step by step.

1. WHEN the parser receives `hide button "<name>"`, `hide field "<name>"`, `show button "<name>"` or `show field "<name>"` THEN it shall produce a visibility AST node holding the target reference and whether the object is to be visible.
2. WHEN the printer prints a visibility node THEN it shall print `show button "<name>"`, `hide field "<name>"` and so on, escaping the name as it does for other string literals.
3. WHEN the interpreter runs a visibility statement THEN it shall call the environment's `setVisible` once with the object kind, the name and the new visibility.
4. WHEN the named object does not exist on the current card THEN the statement shall have no effect and shall not be an error, matching how `put ... into field "<missing>"` behaves today.
5. WHEN the environment has no `setVisible` THEN the interpreter shall return an error result saying that showing and hiding is unavailable.
6. WHEN a script reads a hidden field with `field "<name>"` THEN it shall get the field's text as usual.

### Requirement 5: Hidden objects in the stack and on screen

**User Story:** As a user, I want hidden objects to disappear in browse mode but stay findable in author mode, so that I can still edit them.

1. WHEN a button or field has `hidden` set THEN it shall be saved and loaded with the stack. Stacks without the flag shall load unchanged.
2. WHEN the stack validator receives `hidden` with a value that is not a boolean THEN it shall return an error naming the object and the property.
3. WHEN a hidden object is set visible THEN the `hidden` property shall be removed, not set to `false`, so that the stack equals its state before it was hidden.
4. WHEN the app is in browse mode THEN hidden buttons and fields shall not be rendered, so they cannot be clicked, focused or read by assistive technology.
5. WHEN the app is in author mode THEN hidden buttons and fields shall still be rendered, selectable and movable, and shall be marked as hidden. The mark shall use black and white only (a dashed 2px border and a pixel-font `hidden` tag) and shall not reduce the contrast of the object's text. The object's accessible name shall include the word "hidden".
6. WHEN the user switches between author and browse mode THEN the hidden state shall not change.
7. WHEN a script that hides or shows objects fails with an error THEN none of its visibility changes shall be applied, matching how field changes are discarded today.

### Requirement 6: `random(n)`

**User Story:** As a stack author, I want a random whole number in an expression, so that I can build quizzes and games.

1. WHEN the parser receives `random(<expr>)` in any expression position THEN it shall produce a random AST node holding the expression. The word `random` shall remain a valid variable name when it is not followed by `(`.
2. WHEN the printer prints a random node THEN it shall print `random(<expr>)`.
3. WHEN the interpreter evaluates a random node with argument `n` (rounded down to a whole number) where `n >= 1` THEN the result shall be an integer from 1 to `n` inclusive.
4. WHEN the random source returns a value outside 1 to `n`, or a value that is not a finite number, THEN the interpreter shall still return a value from 1 to `n`.
5. WHEN `n` is not a number or is less than 1 THEN evaluation shall return an error saying that `random` needs a whole number of 1 or more.
6. WHEN the environment supplies a `random(max)` function THEN the interpreter shall use it as the only source of randomness. WHEN none is supplied THEN it shall use `Math.random`.
7. WHEN `random(n)` is used with the sync or the async interpreter THEN both shall behave the same.

### Requirement 7: `the number of cards`

**User Story:** As a stack author, I want to know how many cards the stack has, so that I can write scripts like "go to the last card".

1. WHEN the parser receives `the number of cards` in any expression position, in any letter case, THEN it shall produce a card-count AST node. The words `the`, `number`, `of` and `cards` shall remain valid variable names outside this phrase.
2. WHEN the parser receives `the number of` followed by anything other than `cards` THEN it shall return an error in the form of Requirement 2: `After 'the number of', expect 'cards'.`
3. WHEN the printer prints a card-count node THEN it shall print `the number of cards`.
4. WHEN the interpreter evaluates a card-count node THEN it shall return the environment's `getCardCount()` as a decimal string.
5. WHEN the environment has no `getCardCount` THEN evaluation shall return an error saying the card count is unavailable.
6. WHEN the browse-mode environment is built THEN `getCardCount()` shall return the length of the stack's card list, including cards added or removed earlier in the same script run.

### Requirement 8: Engine safety and compatibility

**User Story:** As a maintainer, I want the new syntax to leave existing scripts and the engine's guarantees alone.

1. WHEN any string is passed to `tokenize`, `parse`, `printProgram`, `interpret` or `interpretAsync` THEN the call shall not throw.
2. WHEN an environment hook added by this spec (`setVisible`, `getCardCount`, `random`, `sleep`) throws or rejects THEN the interpreter shall return an error result with the statement's line number.
3. WHEN `wait`, `show` and `hide` are added THEN they shall be reserved words, matched in any letter case. No other word shall become reserved.
4. WHEN a script from the sample stack or the built-in stack registry is parsed THEN it shall parse to the same AST as before this change.
5. WHEN a file in `src/engine` is checked THEN it shall import nothing from `react`, `react-dom` or a DOM-only module.

### Requirement 9: Tests

**User Story:** As a maintainer, I want property-based tests for the new syntax and its guarantees.

1. WHEN programs using any combination of the new syntax are generated THEN `parse(tokenize(print(ast)))` shall equal the original AST, ignoring line numbers.
2. WHEN `random(n)` is evaluated for any `n >= 1` with any random source, including hostile ones (negative, `NaN`, `Infinity`, larger than `n`) THEN the result shall be an integer in `1..n`.
3. WHEN `hide` is applied to a visible object and then `show` is applied to it THEN the stack shall equal the original stack.
4. WHEN a loop contains `wait` and its iteration count exceeds the step limit THEN the interpreter shall return `stepLimitExceeded`, and the injected `sleep` shall be called at most as many times as there were executed wait statements.
5. WHEN arbitrary source text (including fragments of the new syntax) is parsed THEN the call shall not throw, and any error shall satisfy Requirement 2.5 and 2.6.
6. WHEN the `go` forms listed in Requirement 1 and the error messages in Requirement 2.3 and 2.4 are tested THEN they shall be covered by example tests.
