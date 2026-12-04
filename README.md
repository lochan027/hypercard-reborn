# HyperCard Reborn, a browser-based resurrection of Apple's HyperCard where users create apps from stacks of cards, buttons, and fields, scripted in a custom HyperTalk-style language I'm writing with a parser and interpreter.

Live app: https://hypercard-reborn.vercel.app/

## Write your first script

A script tells a button what to do when you click it. Button scripts always
use a handler named `mouseUp`: the lines between `on mouseUp` and
`end mouseUp` run when the mouse button is released over the button.

1. Run `npm run dev` and open the URL Vite prints. The Welcome stack opens.
   To follow a guided tour instead, click **Open Stack...** in the menu bar
   and choose **Learn HyperTalk**.
2. Switch to author mode: click **Browse** in the menu bar. It changes to
   **Author** (screen readers announce it as the "Author mode" switch), and
   the author toolbar and the **Properties** panel appear.
3. Select a button: click it, or press Tab until it is focused and press Enter
   or Space. To make a new one, click **Add Button** in the toolbar; the new
   button is selected for you.
4. In the **Properties** panel, find the **Script** box at the bottom and type
   your script. The line under the box says `Script OK`, or shows the error
   and its line number. A hint appears if the script is empty or has no
   `on mouseUp` handler.
5. Click **Author** to go back to browse mode, then click your button.

Try this on the Welcome card, which has fields named `Title` and `Body`:

```hypertalk
on mouseUp
  put random(6) into roll
  put "You rolled a " & roll & "!" into field "Title"
  put "Click the button again to roll again." into field "Body"
end mouseUp
```

### Cheat sheet

Each line shows one command. You would not normally use all of them in one
script. `--` starts a comment.

```hypertalk
on mouseUp
  go next card                     -- or: go previous card, go to card 2
  put "Hi" into field "Title"      -- into a field or a variable
  put field "Title" & "!" into msg -- & joins two pieces of text
  answer msg                       -- shows a dialog with an OK button
  hide button "About"              -- hide or show a button or field
  show button "About"
  wait 1 second                    -- pause, at most 10 seconds
  repeat 3 times                   -- runs the lines up to end repeat
    put random(6) into roll        -- random(n): a whole number from 1 to n
  end repeat
  if roll > 3 then                 -- then and else must end their line
    put "High" into field "Body"
  else
    put "Low" into field "Body"
  end if
  ask agent "Say hi in five words" into field "Body"
end mouseUp
```

Keep these in mind:

- Write `mouseUp` with a capital U, and repeat the handler name after `end`.
- Text goes in double quotes, and field names do too: `field "Title"`.
- There is no `and`, `or`, `<>` or `else if` on one line. Nest `if` blocks
  instead.
- Changes appear on the card when the whole handler has finished.

The full list of commands, operators and limits is in
[docs/language-reference.md](docs/language-reference.md).

## Agent buttons

A button script can ask an LLM a question and store the answer in a variable or a field:

```hypertalk
on mouseUp
  ask agent "Suggest a name for a cat" into field "Answer"
end mouseUp
```

The statement form is `ask agent "<prompt>" into <container>`. The prompt is any expression. The handler waits for the answer, then continues with the next statement. If the call fails, the handler stops and reports the error with the line number of the `ask` statement.

### Button persona

A button can have an optional persona. It is sent to the LLM as part of the system prompt, after a short default instruction (answer concisely; when the prompt includes text, use only that text). It sets the voice or role of the answers. Edit it in the author-mode side panel. The persona is saved in the stack JSON.

### Configuration

All LLM calls go through the serverless function at `/api/agent`, which calls the [Perplexity Orchestrator API](https://docs.perplexity.ai/docs/gateway/quickstart) in the OpenAI Chat Completions format (`POST {LLM_BASE_URL}/chat/completions`, no web grounding). Variables are read only from the server environment and never reach the browser.

| Variable | Purpose |
| --- | --- |
| `LLM_API_KEY` | Perplexity API key, sent as `Authorization: Bearer`. Empty means demo mode. |
| `LLM_BASE_URL` | Optional. Defaults to `https://api.perplexity.ai/orchestrator/v1`. Must be `https://`. |
| `LLM_MODEL` | Model id, for example from the list below. No default; empty means demo mode. |

For local use, copy `.env.example` to `.env` and fill in the values. `.env` is gitignored. Never commit a real key.

#### Choosing a model

Use a model id from the models list for your key. The list only contains models your usage tier can call (at Tier 0, for example, OpenAI and Anthropic models return HTTP 402):

```sh
curl "${LLM_BASE_URL:-https://api.perplexity.ai/orchestrator/v1}/models" \
  -H "Authorization: Bearer $LLM_API_KEY"
```

Run this in a shell where the variables are already exported (for example after `set -a; source .env; set +a`), so the key is not typed on the command line. Copy an `id` from `data[]` into `LLM_MODEL`.

#### Trying the endpoint once

`npm run try-agent` loads `.env` with Node's `--env-file` flag, calls the handler once with a short prompt, and prints only the HTTP status and the answer text. Pass your own prompt with `npm run try-agent -- "Your prompt"`.

### Local development

`npm run dev` serves `/api/agent` itself, so you do not need the Vercel CLI. A dev-only Vite plugin (`dev/agent-api-plugin.ts`) routes `POST /api/agent` to the handler in `api/agent.ts`. Edits to `api/` take effect on the next request without a restart.

1. Optional: copy `.env.example` to `.env` and set `LLM_API_KEY` and `LLM_MODEL`. Without them, the endpoint runs in demo mode.
2. Run `npm run dev` and open the URL Vite prints.

The plugin reads `.env`, `.env.local` and `.env.development` into the dev server process only. A variable already set in your shell takes precedence. The key is never exposed to the browser. The plugin is not part of `npm run build` or `npm run preview`, and tests do not load it.

### Demo mode

If `LLM_API_KEY` or `LLM_MODEL` is absent or empty (or `LLM_BASE_URL` is not an `https://` URL), `/api/agent` runs in demo mode. It returns canned answers that start with `[demo]` and makes no call to the LLM provider. The same prompt and persona always give the same answer. Validation and rate limiting still apply.

When the provider rejects the key (401), the model is above your usage tier (402), the account cannot use the model (403), or the account is out of credit or quota, the endpoint also returns a `[demo]` answer, with a short note saying why, instead of an error.

### Errors

Agent answers are plain text and are shown as text, never as HTML. Only the answer text (`choices[0].message.content`) is returned to the browser; reasoning content, usage details and provider error bodies are not.

| Situation | Response |
| --- | --- |
| Provider rate limit (429) | 503 with a friendly message that includes the provider's `Retry-After` wait, and the same `Retry-After` header |
| Timeout (25 s) or network failure | 504 "The agent did not respond in time." |
| Other provider errors or an unreadable reply | 502 "The agent could not answer. Please try again." |

### Limits

| Limit | Value |
| --- | --- |
| Maximum prompt length | 2000 characters |
| Maximum persona length | 500 characters |
| Rate limit | 10 requests per minute per IP address |
| Maximum answer length | 2048 tokens (`max_tokens`) |

The browser gives up on an agent call after 20 seconds.
