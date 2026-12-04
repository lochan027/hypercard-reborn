# HyperTalk language reference

This is the HyperTalk dialect that HyperCard Reborn understands today. It is
smaller than Apple's original: if something is not listed here, it does not
work yet. Every `hypertalk` example on this page is run through the real
tokenizer, parser and interpreter by `src/engine/__tests__/docs-examples.test.ts`,
and every example under [Common mistakes](#common-mistakes) is checked to fail.

## Scripts and handlers

A script is made of one or more **handlers**. A handler starts with `on <name>`
and ends with `end <name>`:

```hypertalk
on mouseUp
  put "Clicked!" into field "Status"
end mouseUp
```

When you click a button in browse mode, the app sends it the `mouseUp`
message and runs the handler named `mouseUp`. If the button's own script has
no `mouseUp` handler, the card's script is tried next, then the background's,
then the stack's. Other handler names are allowed but nothing calls them,
because a script cannot call a handler by name.

Rules that apply everywhere:

- One command per line. Blank lines and indentation are ignored.
- Keywords such as `put`, `into` and `go` can be written in any case (`PUT`
  works too).
- Handler names are case-sensitive. Write `mouseUp` exactly, and repeat the
  same name after `end`.
- `--` starts a comment that runs to the end of the line.

```hypertalk
on mouseUp
  -- This whole line is a comment.
  put "Hi" into field "Status" -- so is the end of this one
end mouseUp
```

## Values

| Kind | Example | Notes |
| --- | --- | --- |
| Number | `42`, `3.5` | Write a leading digit (`0.5`, not `.5`). There are no negative literals: write `0 - 5`. |
| Text (string) | `"Hello"` | Use `\"` for a quote inside text and `\\` for a backslash. Other backslashes are kept as typed, so `\n` is not a new line. |

Every value is stored as text. Numbers are converted when you do arithmetic.

## Containers

A container is a place you can read a value from or put a value into.

| Container | Read | Write |
| --- | --- | --- |
| Variable, e.g. `total` | Its value, or empty if nothing was put into it yet. | Stores the value until the handler ends. |
| `field "Name"` | The text of the field with that exact name on the current card, or empty if there is none. | Replaces the field's text. Ignored if the card has no field with that name. |
| `button "Name"` | The button's name if a button with that exact name is on the current card, otherwise empty. | Has no effect yet. |

Variable names start with a letter or `_` and may contain letters, digits and
`_`. A keyword (for example `card`, `next`, `field`, `end`) cannot be used as
a variable name. Variables do not survive between clicks.

```hypertalk
put "Ada" into firstName
put firstName & " Lovelace" into field "Full name"
put field "Full name" into copy
```

## Expressions

From the lowest to the highest priority. Operators of the same priority are
worked out from left to right. Use parentheses to change the order.

| Priority | Operators | Meaning |
| --- | --- | --- |
| 1 (lowest) | `=` `<` `>` | `=` compares text exactly, so `"a" = "A"` is false. `<` and `>` compare numbers. The result is `true` or `false`. |
| 2 | `+` `-` `&` | Add, subtract, and `&` joins two texts with nothing between them. |
| 3 (highest) | `*` `/` | Multiply and divide. |

```hypertalk
put 2 + 3 * 4 into field "Result"
put (2 + 3) * 4 into field "Result"
put "Score: " & 10 / 4 into field "Result"
```

The first line puts `14`, the second `20` and the third `Score: 2.5`.

Arithmetic on something that is not a number (for example `"abc" + 1`, or an
empty field) stops the script with "Not a number in arithmetic expression".
Dividing by zero stops it with "Division by zero".

### Functions

| Form | Result |
| --- | --- |
| `random(n)` | A whole number from 1 to `n`. `n` must be 1 or more. |
| `the number of cards` | How many cards the stack has. |

```hypertalk
put random(6) into field "Die"
put "This stack has " & the number of cards & " cards" into field "Info"
```

## Commands

### put

`put <value> into <container>` stores a value in a variable or a field.

```hypertalk
put "Hello" into field "Greeting"
```

### get

`get <value>` stores a value in the special variable `it`.

```hypertalk
get field "Name"
put "Hi, " & it into field "Greeting"
```

### answer

`answer <value>` shows the text in a dialog with an OK button. The script
keeps running; if it shows several, you see the last one. The dialog is
currently titled "Script Error" even though nothing went wrong.

```hypertalk
answer "Well done!"
```

### go

`go` moves to another card. `to` and the word `card` after `next` or
`previous` are optional. Going next from the last card wraps to the first,
and previous from the first wraps to the last. A card number or name that
does not exist is ignored. Card numbers start at 1; card names must match
exactly.

```hypertalk
go next card
go to previous card
go to card 2
go to card "About Card"
go to card the number of cards
```

After a `go`, `field "Name"` refers to the field on the new card.

### if

`if <condition> then` starts a block that runs when the condition is `true`.
An optional `else` block runs otherwise. `then` and `else` must each end their
line, and the block must close with `end if`. Put another `if` inside the
`else` block to test a second condition.

```hypertalk
if field "Score" > 5 then
  put "High" into field "Result"
else
  if field "Score" = 5 then
    put "Five" into field "Result"
  else
    put "Low" into field "Result"
  end if
end if
```

### repeat

`repeat <count> times` runs the lines down to `end repeat` that many times.
The count is rounded down; zero or less runs the lines no times.

```hypertalk
put 0 into total
repeat 3 times
  put total + 1 into total
end repeat
put total into field "Result"
```

### wait

`wait <number> seconds` pauses the script. `second` works too. The pause is
at most 10 seconds.

```hypertalk
wait 1 second
wait 0.5 seconds
```

The card only shows a script's changes when the whole handler has finished,
so `wait` does not animate a sequence of `put` commands.

### hide and show

`hide button "Name"`, `hide field "Name"`, `show button "Name"` and
`show field "Name"` change whether an object on the current card is
visible. A name that is not on the card is ignored.

```hypertalk
hide button "Secret"
show field "Hint"
```

### ask agent

`ask agent <prompt> into <container>` sends the prompt to the LLM through
`/api/agent` and puts the reply into a variable or field. The button shows
`thinking...` while it waits, and the button's persona (set in author mode)
is sent along with the prompt. Without an API key on the server, replies
start with `[demo]`. See the README for configuration.

```hypertalk
put "Summarize in one sentence: " & field "Notes" into question
ask agent question into field "Summary"
```

If the agent call fails, the script stops with an error and keeps the changes
made before the `ask agent` line.

## What happens when a script runs

- Changes to fields, visibility and the current card are applied together
  when the handler finishes.
- If a line fails, the script stops and a dialog shows the error with its line
  number. Its changes are discarded, except that a failed `ask agent` keeps
  the changes made before it.
- A script stops with "Step limit exceeded" after 10,000 steps, so a runaway
  `repeat` cannot freeze the page.
- Scripts only run in browse mode. In author mode a click selects the object.

## Common mistakes

Each example below stops with an error, followed by the form that works.

Writing the handler name in lowercase. The script parses, but a click stops
with "Handler 'mouseUp' not defined". Write `on mouseUp`.

```text
on mouseup
  go next card
end mouseup
```

Putting the command on the same line as `then` or `else`. Start a new line
after each.

```text
if field "Score" > 5 then put "High" into field "Result"
```

Forgetting `end if` or `end repeat`.

```text
repeat 3 times
  put "x" into field "Result"
```

Using operators that do not exist: `<>`, `and`, `or`, `not`, `is`. Use
nested `if` blocks and `=`.

```text
if field "A" = "1" and field "B" = "2" then
  answer "both"
end if
```

Writing a negative number directly. Write `0 - 1`.

```text
put -1 into field "Result"
```

Leaving out the unit after `wait`, or using `ticks`. Write `wait 1 second`.

```text
wait 2
```

Using `go prev` or `go first`. Write `go previous card` or `go to card 1`.

```text
go prev
```

Writing a field name without quotes. Write `field "Name"`.

```text
put "x" into field Name
```

Using commands that do not exist yet, such as `set`, `add`, `subtract`,
`send`, `play` or calling your own handler by name.

```text
set the visible of button "OK" to false
```
