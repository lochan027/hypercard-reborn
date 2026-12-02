# HyperCard Reborn, a browser-based resurrection of Apple's HyperCard where users create apps from stacks of cards, buttons, and fields, scripted in a custom HyperTalk-style language I'm writing with a parser and interpreter.

## Agent buttons

A button script can ask an LLM a question and store the answer in a variable, field or button:

```
on mouseUp
  ask agent "Suggest a name for a cat" into field "Answer"
end mouseUp
```

The statement form is `ask agent "<prompt>" into <container>`. The prompt is any expression. The handler waits for the answer, then continues with the next statement. If the call fails, the handler stops and reports the error with the line number of the `ask` statement.

### Button persona

A button can have an optional persona. It is sent to the LLM as the system prompt, so it sets the voice or role of the answers. Edit it in the author-mode side panel. The persona is saved in the stack JSON.

### Configuration

All LLM calls go through the serverless function at `/api/agent`.

| Variable | Purpose |
| --- | --- |
| `LLM_API_KEY` | Credential for the LLM provider. Read only from the environment. |

For local use, copy `.env.example` to `.env` and set `LLM_API_KEY`. `.env` is gitignored. Never commit a real key.

### Demo mode

If `LLM_API_KEY` is absent or empty, `/api/agent` runs in demo mode. It returns canned answers that start with `[demo]` and makes no call to the LLM provider. The same prompt and persona always give the same answer. Validation and rate limiting still apply.

### Limits

| Limit | Value |
| --- | --- |
| Maximum prompt length | 2000 characters |
| Maximum persona length | 500 characters |
| Rate limit | 10 requests per minute per IP address |

The browser gives up on an agent call after 20 seconds.
