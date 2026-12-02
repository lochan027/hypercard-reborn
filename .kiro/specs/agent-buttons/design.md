# Design Document

## Overview

Agent buttons add one new HyperTalk statement, `ask agent <expr> into <container>`, that suspends the running handler, asks an LLM a question through a server endpoint, and resumes with the answer in the chosen container. The feature touches four layers:

- **Engine** (`src/engine`): tokenizer, parser and printer gain the `Ask_Statement`; the interpreter gains an asynchronous execution path that awaits an `AgentHook` the caller supplies, while the existing synchronous `interpret` is untouched for scripts without `ask agent`. `Button` gains an optional `persona` field, saved and loaded by the serialiser and checked by the validator.
- **Agent_Client** (new `src/ui/agent-client.ts`): implements the `AgentHook` by `fetch`-ing `/api/agent` with a client-side timeout, never throwing.
- **Agent_Endpoint** (new `api/agent.ts`, a Vercel serverless function): validates the request, rate-limits by IP, calls the LLM_API or returns a demo answer, and maps every failure to a friendly error.
- **UI** (`BrowseModeApp.tsx`, `SidePanel.tsx`): runs the async interpreter, shows the Thinking_State, disables the clicked button while pending, and reuses the existing Script_Error dialog on failure. `SidePanel` gains the Persona input for buttons.

The Engine stays provider-agnostic and network-free (Requirement 2.11); only the Agent_Endpoint knows about the concrete LLM provider.

### LLM provider choice

The Agent_Endpoint needs one default provider so Demo_Mode and the real path share one code shape. I'm using the Anthropic Messages API (`https://api.anthropic.com/v1/messages`) as the default:

- It takes a `system` string separate from the `messages` array, which maps directly onto `persona` vs `prompt` (Requirement 5.2) without string surgery.
- Auth is a plain `x-api-key` header plus an `anthropic-version` header — no SDK, no OAuth dance, which fits the "only dependency is platform `fetch`" constraint (Requirement 5.7).
- Non-success responses carry a JSON body with a `type`/`message` shape that is straightforward to map to the status buckets in Requirement 6.

This is an internal implementation detail behind `callLlmApi(prompt, persona)` in the Agent_Endpoint module — swapping providers later means rewriting that one function, nothing else in the design depends on which provider it is.

## Architecture

```mermaid
sequenceDiagram
    participant User
    participant BrowseApp as Browse_App
    participant Engine
    participant Client as Agent_Client
    participant Endpoint as Agent_Endpoint (/api/agent)
    participant LLM as LLM_API

    User->>BrowseApp: click agent button
    BrowseApp->>Engine: interpretAsync(handlers, 'mouseUp', env)
    Engine->>Engine: run statements until Ask_Statement
    Engine->>BrowseApp: env.askAgent(prompt, persona)  [AgentHook]
    BrowseApp->>BrowseApp: show Thinking_State, disable button
    BrowseApp->>Client: askAgent(prompt, persona)
    Client->>Endpoint: POST /api/agent {prompt, persona}
    Endpoint->>Endpoint: validate, rate-limit
    alt API_Key present
        Endpoint->>LLM: POST messages {system, prompt}
        LLM-->>Endpoint: answer or error status
    else Demo_Mode
        Endpoint->>Endpoint: pick canned answer
    end
    Endpoint-->>Client: {text} or {error}
    Client-->>BrowseApp: resolve({ok:true,text} | {ok:false,message})
    BrowseApp-->>Engine: resolve AgentHook promise
    Engine->>Engine: store answer in Container, continue
    Engine-->>BrowseApp: InterpreterResult
    BrowseApp->>BrowseApp: clear Thinking_State, apply stack changes or show Script_Error
```

Everything left of `Agent_Client` runs in the browser; everything right of it, starting at the HTTP boundary, runs on Vercel. The Engine never imports `fetch`, `window` or any UI module — it only calls the `AgentHook` function passed to it through the `AsyncEnvironment`.

## Components and Interfaces

### 1. AST and tokenizer (`src/engine/ast.ts`, `src/engine/tokenizer.ts`)

```typescript
// ast.ts
export interface AskStmt {
  kind: 'AskStmt';
  expr: Expr;         // the prompt expression
  container: Container;
  line: number;
}
export type Stmt = /* existing members */ | AskStmt;
```

`tokenizer.ts` adds two keywords to the existing `KEYWORDS` table, consistent with the existing case-insensitive lowercasing in the tokenizer loop (Requirement 1.8):

```typescript
ask: 'ASK',
agent: 'AGENT',
```

### 2. Parser (`src/engine/parser.ts`)

`parseStmt` gains a case for `ASK` → `parseAskAgent`, following the exact shape of `parsePut`:

```typescript
private parseAskAgent(): Result<AskStmt, EngineError> {
  const askToken = this.expect('ASK');
  if (!askToken.ok) return askToken;
  const line = askToken.value.line;

  const agentToken = this.peek();
  if (agentToken.kind !== 'AGENT') {
    return err(`Expected 'agent' after 'ask' but found '${agentToken.value}'`, agentToken.line);
  }
  this.advance();

  const expr = this.parseExpr();
  if (!expr.ok) return expr;

  const intoToken = this.peek();
  if (intoToken.kind !== 'INTO') {
    return err(`Expected 'into' after the prompt in an 'ask agent' statement but found '${intoToken.value}'`, intoToken.line);
  }
  this.advance();

  const container = this.parseContainer();
  if (!container.ok) return container;

  const nl = this.expectNewlineOrEof();
  if (!nl.ok) return nl;

  return ok<AskStmt>({ kind: 'AskStmt', expr: expr.value, container: container.value, line });
}
```

This satisfies Requirement 1.1–1.5 directly: the `agentToken` check gives the "`agent` was expected" error (1.3), the `intoToken` check gives the "`into` was expected" error (1.4), and `parseContainer`'s existing failure (unchanged) gives the "container was expected" error (1.5). `parseContainer` already accepts `VarRef`, `FieldRef` and `ButtonRef` (Requirement 1.2), so no change is needed there.

### 3. Printer (`src/engine/printer.ts`)

```typescript
case 'AskStmt':
  return `${pad}ask agent ${printExpr(stmt.expr)} into ${printExpr(stmt.container)}`;
```

Satisfies Requirement 1.6; combined with the existing parser/printer round-trip test pattern (`parser.test.ts`, `printer.test.ts`) this gives Requirement 1.7.

### 4. Interpreter (`src/engine/interpreter.ts`)

The existing `Interpreter` class and synchronous `interpret()` function are untouched (Requirement 2.9, 2.11 — zero behaviour change for scripts without `AskStmt`, zero network access). A sibling async path is added in the same file, sharing the private expression evaluator and step counter through a small refactor: `evalExpr` and `checkLimit` are extracted so both the sync and async interpreters use the same code, avoiding duplicated arithmetic/line-count logic.

```typescript
export type AgentHookResult =
  | { ok: true; text: string }
  | { ok: false; message: string };

export type AgentHook = (prompt: string, persona: string) => Promise<AgentHookResult>;

export interface AsyncEnvironment extends Environment {
  askAgent?: AgentHook;
  persona: string; // persona of the Button whose handler is running; '' if none
}

export async function interpretAsync(
  handlers: HandlerDecl[],
  handlerName: string,
  env: AsyncEnvironment,
  stepLimit?: number,
): Promise<InterpreterResult> {
  const interpreter = new AsyncInterpreter(env, stepLimit);
  return interpreter.run(handlers, handlerName);
}
```

`AsyncInterpreter` mirrors `Interpreter.execStmt` but is `async`, `await`s each statement, and adds one case:

```typescript
case 'AskStmt': {
  const s = stmt as AskStmt;
  const promptResult = this.evalExpr(s.expr);
  if (!promptResult.ok) return { kind: 'error', error: promptResult.error };
  const prompt = promptResult.value.trim();

  if (prompt === '') {
    return { kind: 'error', error: { message: 'The prompt for "ask agent" is empty', line: s.line } };
  }
  if (!this.env.askAgent) {
    return { kind: 'error', error: { message: 'Agent calls are unavailable', line: s.line } };
  }

  let result: AgentHookResult;
  try {
    result = await this.env.askAgent(prompt, this.env.persona);
  } catch (e) {
    return { kind: 'error', error: { message: describeThrown(e), line: s.line } };
  }

  if (!result.ok) {
    return { kind: 'error', error: { message: result.message, line: s.line } };
  }

  this.setContainer(s.container, result.text);
  return { kind: 'ok' };
}
```

(`setContainer` factors out the three-way `VarRef`/`FieldRef`/`ButtonRef` branch already duplicated in `PutStmt`, reused by both statements.) This directly implements Requirement 2.2–2.7: the hook is called with the evaluated prompt and the running button's persona (2.2), a resolved answer is stored and execution continues (2.3), a resolved error or a throw/rejection stops the handler with a result carrying the message and line (2.4, 2.5), an empty prompt short-circuits without calling the hook (2.6), and a missing hook produces the "unavailable" error (2.7). `checkLimit` is called for `AskStmt` exactly where it is for every other statement, so Requirement 2.8 falls out of the shared step-counting code. Because the `try`/`catch` wraps the only `await`, and every other branch returns a `Result`-shaped value, `AsyncInterpreter.run` cannot throw — it either returns an `InterpreterResult` or its returned `Promise` rejects only if `evalExpr`/`checkLimit` themselves threw, which they don't (they return `Result`). This is Requirement 2.10.

### 5. Stack types and validation (`src/engine/stack-types.ts`, `src/engine/stack-validate.ts`)

```typescript
export interface Button {
  // ...existing fields
  persona?: string;
}
```

`validateButton` (inside `stack-validate.ts`) gains a check next to the existing `script` check:

```typescript
if (value.persona !== undefined && (typeof value.persona !== 'string' || value.persona.length > MAX_PERSONA_LENGTH)) {
  return err(`Button "${value.name}".persona must be a string of at most ${MAX_PERSONA_LENGTH} characters`);
}
```

This is Requirement 8.9–8.10 (serialise/load persona, name the button on error) — `saveStack`/`loadStack` need no change themselves since they already round-trip through `JSON.stringify`/`validateStack`; only `validateStack`'s button branch changes. `MAX_PERSONA_LENGTH = 500` is exported from `stack-editor.ts` (see below) and imported here to avoid a duplicated magic number.

### 6. Stack editor (`src/engine/stack-editor.ts`)

```typescript
export const MAX_PERSONA_LENGTH = 500;

export function setButtonPersona(stack: Stack, cardId: string, buttonId: string, persona: string): Result<Stack, EngineError> {
  return updateObject(stack, cardId, buttonId, {
    button: (b) => {
      if (persona.length > MAX_PERSONA_LENGTH) {
        return err(`Persona must be at most ${MAX_PERSONA_LENGTH} characters`);
      }
      if (persona === '') {
        const { persona: _drop, ...rest } = b;
        return ok(rest as Button);
      }
      return ok({ ...b, persona });
    },
  });
}
```

Reuses the existing `updateObject` helper exactly as `setObjectScript` does, so it inherits "object not found" handling for free. This is Requirement 8.6–8.8: empty input removes the property, over-length input errors without mutating the stack (same `Result`-returning, non-throwing contract as every other editor function), and on success a new persona is set.

### 7. Message dispatch and running button identity (`src/engine/message.ts`, `BrowseModeApp.tsx`)

`dispatchMessage` already reports `handledBy` (`'button' | 'card' | 'background' | 'stack'`) and the UI already resolves `scriptSource` from the right level (see existing `handleButtonClick`). The async handler in `BrowseModeApp.tsx` keeps this resolution unchanged and additionally reads `persona` from the **clicked button**, not from whichever level owns the handler — this directly matches the Glossary's definition of Persona as a property of the clicked Button and covers both Requirement 8.2 (button's own handler) and 8.3 (card/background/stack handler responding to a clicked button).

### 8. Agent_Client (new `src/ui/agent-client.ts`)

```typescript
export interface AgentClientResult {
  ok: boolean;
  text?: string;
  message?: string;
}

export function createAgentHook(timeoutMs = 20_000): AgentHook {
  return async (prompt, persona) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(persona ? { prompt, persona } : { prompt }),
        signal: controller.signal,
      });
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        return { ok: false, message: 'The agent sent back something unreadable. Please try again.' };
      }
      if (!res.ok || typeof body !== 'object' || body === null || typeof (body as { text?: unknown }).text !== 'string') {
        const errMsg = (body as { error?: unknown })?.error;
        return { ok: false, message: typeof errMsg === 'string' ? errMsg : 'The agent could not answer. Please try again.' };
      }
      return { ok: true, text: (body as { text: string }).text };
    } catch {
      return { ok: false, message: 'The agent did not respond in time. Please try again.' };
    } finally {
      clearTimeout(timer);
    }
  };
}
```

This single `try`/`catch` around `fetch` plus the `AbortController` timeout covers every failure mode in Requirement 10.6 and 11.1–11.2 without ever throwing out of the returned promise: network failure and abort both land in the outer `catch`, a non-JSON body is caught separately, and a non-200 or malformed-success body falls into the `!res.ok || ...` branch. `fetch` is awaited, never blocking the main thread (11.1), and the hook always resolves (never rejects), so the Engine's `try/catch` around `askAgent` is a defensive backstop, not the primary error path. The relative URL `/api/agent` is the only network reference in the UI (Requirement 12.1–12.2).

### 9. Browse_App integration (`src/ui/BrowseModeApp.tsx`)

`handleButtonClick` becomes `async`. Structure:

1. Resolve `scriptSource` exactly as today.
2. If `tokenize`/`parse` fail, show `Script_Error` exactly as today (no async involved yet).
3. Otherwise:
   - Guard re-entrancy: if the clicked button's id is already in a `pendingAgentButtons: Set<string>` state, return immediately (Requirement 9.4).
   - Add the button id to `pendingAgentButtons`, set `Thinking_State` visible for that click.
   - Capture `startCardId` (the card the click happened on) and a local `baseStack` snapshot reference used only to build the `AsyncEnvironment` closure, exactly like the existing `currentStack` closure variable in the synchronous handler.
   - `await interpretAsync(parseResult.value, 'mouseUp', env, undefined)` where `env.askAgent` is the shared `agentHookRef.current` (see below) and `env.persona = clickedButton.persona ?? ''`.
   - On any outcome, remove the button id from `pendingAgentButtons`.
   - On `error`/`stepLimitExceeded`, show `Script_Error` with the same `"Script error (line N): message"` format already used (Requirement 10.1), and do **not** call `setStack` (Requirement 10.2–10.3: the closure's `currentStack` was mutated only by statements that already committed; discard it on error exactly as the synchronous path already discards `currentStack` by returning early — this is unchanged behaviour, just reached through an `await`).
   - On success, call `setStack` with a **function updater** `setStack(latest => applyDelta(latest, baseStack, currentStack))` rather than the raw captured `currentStack`, so that edits made while the call was pending (Requirement 11.7) are not clobbered. Concretely: since the only interpreter-driven mutations are `setField`/`setButton`/`goToCard` on the one card active when the script started, the env's `setField` captures `(cardId, fieldId, value)` tuples instead of mutating a local `currentStack` snapshot, and `setStack` replays those tuples onto the *latest* `stack` state at commit time via the existing `setFieldText`/`setFieldTextValue`. This changes the env implementation from "mutate a local copy" to "record operations, replay via setState updater", which is the one structural change to `handleButtonClick` beyond adding `await`.
   - The `goToCard` family already target `currentStack.currentCardIndex`; in the replay model, card navigation is applied to the stack snapshot *at the time the statement executed* (not the latest one at commit time) since "which card to land on" is about the handler's own logic, not concurrent edits — recorded as a `{cardId: startCardId, index}` navigation op replayed the same way.
4. Because `BrowseModeApp` can unmount while an `ask agent` call is pending (Requirement 11.6), the component tracks mount state with a ref (`isMountedRef`, set `false` in a `useEffect` cleanup) and checks it before calling any state setter after the `await` resolves.
5. Because navigation can happen while pending (Requirement 11.5), the replay model above (apply recorded ops to the *latest* stack) means the answer lands in the right container (keyed by id, not by "whatever is current") regardless of which card is showing when the call settles.

`SidePanel` keeps rendering and all toolbar buttons keep calling their existing synchronous handlers throughout — nothing in `pendingAgentButtons` disables anything outside `CardView`'s buttons, so Requirement 9.5 (navigation, mode toggling, field editing, every other button stay operable) holds by construction: the pending state is scoped to the one button id, not a global "busy" flag.

### 10. Thinking_State (`ButtonComponent.tsx`, `CardView.tsx`, `BrowseModeApp.tsx`)

`ButtonComponent` gains a `pending?: boolean` prop. When `pending`, it renders its existing label plus a `role="status"` sibling span with the text `"thinking..."`, and the button itself becomes `aria-disabled` / ignores clicks (`onClick` no-ops when `pending`). Visually: a 1px dithered diagonal-stripe fill (reusing the existing 1-bit pattern utilities already used for selection/disabled states elsewhere in the author-mode UI) replaces the button's normal white fill — black/white only, no new color, per the design steering rule (Requirement 9.6).

### 11. SidePanel persona input (`src/ui/SidePanel.tsx`)

```typescript
export interface SidePanelProps {
  // ...existing props
  onPersona?: (persona: string) => void;
}
```

Inside the `selected.kind === 'button'` branch (parallel to the existing `selected.kind === 'field'` text input), add:

```tsx
<label className="hc-side-panel-label">
  Persona
  <input
    type="text"
    className="hc-textarea hc-side-panel-input"
    aria-label="Persona"
    value={selected.button.persona ?? ''}
    onChange={(e) => onPersona?.(e.target.value)}
  />
</label>
```

Shown only when `selected.kind === 'button'` (Requirement 8.4), absent for fields (8.5) since it sits inside the existing `selected.kind === 'button'` conditional block that already exists for button-only controls. `BrowseModeApp` wires `onPersona` to a new `handlePersona` that calls `setButtonPersona` and follows the exact `panelError` pattern already used by `handleRename`/`handleScript` (Requirement 8.7: error shown via the same `role="alert"`-bearing `panelError` state, stack left unchanged because `setButtonPersona` only calls `setStack` when `result.ok`).

### 12. Agent_Endpoint (new `api/agent.ts`)

A Vercel serverless function (Node runtime, no framework — matches "no new runtime dependency"). Shape:

```typescript
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return sendError(res, 405, 'Only POST is supported.');

  const parsed = parseAgentRequest(req.body); // validates JSON shape, prompt/persona length
  if (!parsed.ok) return sendError(res, parsed.status, parsed.message);

  const ip = clientIp(req);
  const rl = rateLimiter.check(ip);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSeconds));
    return sendError(res, 429, 'Too many requests. Please wait a bit and try again.');
  }

  const apiKey = process.env.LLM_API_KEY ?? '';
  if (apiKey === '') {
    return res.status(200).json({ text: demoAnswer(parsed.value.prompt, parsed.value.persona) });
  }

  const result = await callLlmApi(parsed.value.prompt, parsed.value.persona, apiKey);
  if (!result.ok) return sendError(res, result.status, result.message);
  return res.status(200).json({ text: result.text });
}
```

Pure helper functions, each independently testable:

- `parseAgentRequest(body: unknown): { ok: true; value: { prompt: string; persona: string } } | { ok: false; status: number; message: string }` — implements Requirement 3.2–3.8 (valid-JSON check, non-empty/whitespace-only prompt, length limits, persona type/length), run *before* `rateLimiter.check` so rejected requests never consume a rate-limit slot (3.8).
- `clientIp(req)` — reads `x-forwarded-for` (first entry) and falls back to `req.socket.remoteAddress`, implementing 4.1.
- `rateLimiter` — a module-level `Map<string, number[]>` of timestamps (bounded to `MAX_TRACKED_IPS = 1000` entries with oldest-IP eviction), `check(ip)` prunes timestamps older than 60s before counting, implementing 4.1–4.6.
- `demoAnswer(prompt, persona)` — a deterministic pick from a fixed array of ≥5 strings, each prefixed `"[demo] "`, selected by a simple hash of `prompt + persona` so repeated identical requests return the same answer (Requirement 7.3–7.4, 7.6) without needing any state.
- `callLlmApi(prompt, persona, apiKey)` — calls the Anthropic Messages API with `fetch`, a 25-second `AbortController` timeout (Requirement 5.6), and maps the response:
  - 2xx → `{ ok: true, text }`
  - 401/403 → `{ ok: false, status: 502, message: 'The agent service is not configured correctly.' }` (6.1)
  - 429 → `{ ok: false, status: 503, message: 'The agent service is busy. Please try again shortly.' }` (6.2)
  - any other non-2xx, or a body that can't be parsed → `{ ok: false, status: 502, message: 'The agent could not answer. Please try again.' }` (6.3)
  - abort/timeout or thrown network error → `{ ok: false, status: 504, message: 'The agent did not respond in time.' }` (6.4)
  - the function reads `apiKey` only as a parameter it received from `process.env.LLM_API_KEY` at the call site above (5.4) and never includes `apiKey`, the raw response body, or a stack trace in any returned message (5.5, 6.5) — only the fixed strings above are ever returned.

`callLlmApi` is called at most once per accepted request (12.3) since it's a single `await` on the handler's only code path to the LLM.

`sendError(res, status, message)` always writes `{ error: message }` with a non-empty string (6.6).

## Data Models

```typescript
// stack-types.ts — extended
export interface Button {
  id: string;
  name: string;
  rect: Rect;
  script?: string;
  style: ButtonStyle;
  persona?: string; // NEW — optional, ≤ 500 chars, system prompt for ask agent
}

// ast.ts — new statement
export interface AskStmt {
  kind: 'AskStmt';
  expr: Expr;
  container: Container;
  line: number;
}

// interpreter.ts — new async-path types
export type AgentHookResult = { ok: true; text: string } | { ok: false; message: string };
export type AgentHook = (prompt: string, persona: string) => Promise<AgentHookResult>;
export interface AsyncEnvironment extends Environment {
  askAgent?: AgentHook;
  persona: string;
}

// api/agent.ts — HTTP contract (Requirements 3, Glossary)
interface AgentRequestBody { prompt: string; persona?: string; }
type AgentResponseBody = { text: string } | { error: string };
```

No new persisted collection is introduced — `persona` is a scalar field on the existing `Button` record, following the same optional-string convention as `script`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Ask-agent round-trip through parse and print

For all valid programs containing `AskStmt` nodes, parsing the program's printed form and printing that result again produces an AST equivalent to parsing the original source once.

**Validates: Requirements 1.7**

### Property 2: Parser rejects malformed ask-agent statements with a located error

For all token streams formed by truncating or corrupting a valid `ask agent ... into ...` statement (dropping the `agent` keyword, dropping `into`, or dropping the container), the Parser returns an error naming the line and the specific missing element, never a thrown exception.

**Validates: Requirements 1.3, 1.4, 1.5**

### Property 3: The engine never throws on ask-agent programs under any hook behaviour

For all generated programs containing `AskStmt` nodes and for all `AgentHook` behaviours (resolve with text, resolve with an error message, reject, throw synchronously), `interpretAsync` always settles to an `InterpreterResult` value and its returned promise never rejects.

**Validates: Requirements 2.10**

### Property 4: Successful ask-agent calls store the answer and continue; failures stop with location

For all generated programs containing one `AskStmt` followed by further statements, when the supplied hook resolves with text, the Container holds that text and the statements after the `AskStmt` run; when the hook resolves with an error, rejects, or throws, the handler stops at that statement and the returned error carries the `AskStmt`'s line number.

**Validates: Requirements 2.3, 2.4, 2.5**

### Property 5: Scripts without ask-agent are unaffected by the async path

For all generated programs containing no `AskStmt`, `interpretAsync` (given any environment, including one with no `askAgent` hook) produces a result and a sequence of environment calls equal to what the existing synchronous `interpret` produces for the same program and an equivalent environment.

**Validates: Requirements 2.9**

### Property 6: Empty prompt and missing hook never reach the network

For all generated prompt expressions that evaluate to the empty string or to whitespace only, and for all environments with no `askAgent` hook, `interpretAsync` returns an error for the `AskStmt` without invoking any hook function.

**Validates: Requirements 2.6, 2.7**

### Property 7: Persona round-trips through save and load

For all valid Stacks, including Buttons with an absent, empty, or up-to-500-character persona, saving the Stack to JSON and loading it back produces a Stack deeply equal to the original.

**Validates: Requirements 8.9, 8.11, 8.12**

### Property 8: Loaded Buttons with an invalid persona are rejected by name

For all Stack JSON values where some Button's `persona` field is not a string, or is a string longer than 500 characters, `loadStack` returns an error whose message names that Button.

**Validates: Requirements 8.10**

### Property 9: Setting a persona enforces the length limit and the empty-removes rule

For all Stacks, Buttons, and candidate persona strings, `setButtonPersona` succeeds and sets the persona when the string is at most 500 characters and non-empty, removes the `persona` property when the string is empty, and fails leaving the Stack unchanged when the string exceeds 500 characters.

**Validates: Requirements 8.6, 8.7, 8.8**

### Property 10: Agent endpoint validation rejects bad requests before rate limiting or calling the LLM

For all generated request bodies that are non-JSON, missing `prompt`, carry an empty/whitespace-only/over-length `prompt`, or carry a malformed/over-length `persona`, the Agent_Endpoint returns the matching 4xx status and a non-empty `error` message, and does not call the LLM_API or consume a rate-limit allowance; a `prompt` of exactly 2000 characters is accepted.

**Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8**

### Property 11: Rate limiting counts correctly per IP within a sliding window

For all sequences of valid requests tagged with generated IP addresses and timestamps, an IP that has made at most 10 requests in the preceding 60 seconds is allowed, an IP that has made more than 10 is rejected with HTTP 429 and a `Retry-After` header, and the count for one IP is unaffected by request volume from other IPs.

**Validates: Requirements 4.2, 4.3, 4.4, 4.5**

### Property 12: Every LLM_API failure mode maps to a friendly, information-free error

For all simulated LLM_API responses (401, 403, 429, other non-2xx statuses, unreadable bodies, timeouts, thrown network errors), the Agent_Endpoint returns the specified HTTP status and an `error` message that is non-empty and contains neither the API_Key, the raw response body, nor a stack trace.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**

### Property 13: Demo mode is deterministic, marked, and never calls the LLM

For all prompts and personas, when no API key is configured, the Agent_Endpoint returns a `text` beginning with `"[demo]"` chosen from a fixed list of at least 5 answers, makes no network call to the LLM_API, and returns the identical answer when the same prompt and persona are sent again.

**Validates: Requirements 7.2, 7.3, 7.4, 7.6**

### Property 14: The agent client never throws and always resolves within the timeout window

For all generated `fetch` outcomes (success with valid body, success with malformed body, non-2xx status, rejected promise, a response that never settles), `createAgentHook`'s returned hook resolves to an `AgentHookResult` within `Agent_Timeout` plus a small margin and never throws or leaves its promise pending indefinitely.

**Validates: Requirements 10.6, 11.2**

### Property 15: A slow or failing agent call never leaves the UI stuck

For all generated `AgentHook` behaviours (resolve, resolve with error, reject, never-settle until timeout, slow resolve near the timeout boundary), the Browse_App's pending state for the clicked button is cleared within Agent_Timeout plus 1 second of the click, and simulated user interactions with other controls during the pending window are accepted throughout.

**Validates: Requirements 11.4**

## Error Handling

- **Engine**: every new code path returns `Result`/`InterpreterResult` values; the one `await` in `AsyncInterpreter` is wrapped in `try`/`catch` so a throwing or rejecting hook becomes an `error` result rather than an unhandled rejection (Requirement 2.5). `setButtonPersona` and the `validateStack` persona check follow the existing non-throwing, `Result`-returning convention of every other engine function — no new error-handling shape is introduced.
- **Agent_Client**: the returned `AgentHook` never rejects and never throws; every branch (abort, network failure, bad JSON, non-2xx, malformed success body) maps to `{ ok: false, message }`, matching Requirement 10.6.
- **Agent_Endpoint**: a single `sendError` helper is the only way a non-2xx response is produced, guaranteeing every failure path returns `{ error: string }` with a non-empty message (Requirement 6.6) and never leaks `LLM_API_KEY`, response bodies, or stack traces (5.5, 6.5). Validation runs before rate limiting and before any LLM_API call (3.8).
- **UI**: `handleButtonClick`'s existing early-return-on-error shape is preserved; the only change is that the final error/success branch is reached after an `await` instead of synchronously, and a mount-state ref guards against setting state after unmount (Requirement 11.6). The existing Script_Error dialog, its autofocused OK button, and its dismiss-returns-to-prior-state behavior (Requirements 10.4, 10.5) are reused unchanged — no new error UI is introduced for agent failures.

## Testing Strategy

**Unit and integration tests** (Vitest, following the existing `src/engine/__tests__` and `src/ui/__tests__` patterns):

- `tokenizer.test.ts` (extend): `ask`/`agent` tokenize as keywords in mixed case.
- `parser.test.ts` (extend): happy-path `AskStmt` parse for each container kind; the three documented errors (missing `agent`, missing `into`, missing container) with correct line numbers.
- `printer.test.ts` (extend): `AskStmt` prints in the documented form.
- `interpreter.test.ts` (extend) / new `interpreter-async.test.ts`: `interpretAsync` happy path (answer stored, execution continues); empty-prompt short-circuit; missing-hook error; a hook that resolves with an error, one that rejects, and one that throws, each producing the right line number; step-limit counts an `AskStmt`.
- `stack-validate.test.ts` (extend): valid persona accepted; non-string persona and over-length persona rejected and named.
- `stack-editor.test.ts` (extend): `setButtonPersona` happy path, over-length rejection, empty-string removal, object-not-found.
- `stack-serialise.test.ts` (extend): a Stack with personas round-trips; a Stack with an invalid persona fails to load.
- new `src/ui/__tests__/agent-client.test.ts`: `createAgentHook` against a mocked `fetch` for the success, non-2xx, bad-JSON, rejected-promise and timeout-via-fake-timers cases.
- new `api/__tests__/agent.test.ts`: `parseAgentRequest`, `clientIp`, `rateLimiter`, `demoAnswer` and `callLlmApi` (with mocked `fetch`) each covered by their documented example cases (wrong method, bad JSON, boundary-length prompt, each LLM_API failure status, demo mode with and without a key).
- `BrowseModeApp.test.tsx` / new `agent-button.test.tsx`: clicking an agent button shows Thinking_State with `role="status"`; a second click while pending is ignored; other buttons, the mode toggle and field editing remain operable while pending (spot checks, not the full property); a resolved hook updates the field/button/variable; a failed hook shows the Script_Error dialog with the button's container left unchanged; dismissing the dialog returns focus to its OK button and clears Thinking_State.
- `SidePanel.test.tsx` (extend): Persona input shown for a selected button with its current value, absent for a selected field; editing calls `onPersona`; an over-length value surfaces the `role="alert"` error via the existing `panelError` plumbing.
- `README.md` / `.env.example`: checked by a small `docs.test.ts` that reads both files and asserts they mention `LLM_API_KEY`, the Demo_Mode behaviour, and the three limit values (Requirement 13) — a plain string-contains check, not a property test, since this is static documentation content.

**Property-based tests** (fast-check, ≥100 runs each, tagged with the design property they check), new files `src/engine/__tests__/ask-agent.property.test.ts`, `src/engine/__tests__/interpreter-async.property.test.ts`, `src/engine/__tests__/stack-serialise-persona.property.test.ts`, `src/engine/__tests__/stack-editor-persona.property.test.ts`, `api/__tests__/agent.property.test.ts`, `src/ui/__tests__/agent-client.property.test.ts`, `src/ui/__tests__/agent-button.property.test.tsx`:

- **Feature: agent-buttons, Property 1**: generate ASTs containing `AskStmt` nodes (reusing the existing AST-generator style from `printer.test.ts`/`parser.test.ts` if present, or a small arbitrary built from `Expr`/`Container` arbitraries), assert `parse(tokenize(print(ast)))` round-trips.
- **Feature: agent-buttons, Property 2**: generate a valid `ask agent "<prompt>" into <container>` source line, then independently drop the `agent` token, the `into` token, or the container token; assert each mutation yields a parser `err` naming the right line and that none throws.
- **Feature: agent-buttons, Property 3**: generate small programs with one `AskStmt`, and generate hook behaviours from `{resolveOk, resolveErr, reject, throw}` via a mock `askAgent`; assert `interpretAsync` always returns (via `await`, wrapped so a would-be rejection is captured and asserted absent).
- **Feature: agent-buttons, Property 4**: generate programs `AskStmt; PutStmt` (or similar two-statement body) and a resolved/erroring/rejecting/throwing hook; assert the container holds the hook's text and the following statement ran on success, or the handler stopped at the right line on failure.
- **Feature: agent-buttons, Property 5**: generate programs with no `AskStmt` from the existing engine's statement arbitrary (per `properties.test.ts` conventions); run both `interpret` and `interpretAsync` against equivalent mock environments and assert equal results and equal recorded environment-call sequences.
- **Feature: agent-buttons, Property 6**: generate prompt expressions whose evaluated string is `""` or whitespace-only, and environments with `askAgent` undefined vs. a spy hook; assert the error result and that the spy, when present, was never called.
- **Feature: agent-buttons, Property 7**: generate valid Stacks (extending the existing `validStackArb`/`stack-serialise.property.test.ts` generator) with Buttons carrying absent/empty/boundary-length personas; assert `loadStack(saveStack(s))` deep-equals `s`.
- **Feature: agent-buttons, Property 8**: generate Stack-shaped JSON with a randomly chosen Button's `persona` replaced by a non-string value or an over-length string; assert `loadStack` errs naming that Button.
- **Feature: agent-buttons, Property 9**: generate Stacks, a target Button id, and candidate persona strings (including boundary lengths 0, 500, 501); assert the three-way behaviour (set/remove/reject) described in Property 9.
- **Feature: agent-buttons, Property 10**: generate malformed request bodies (missing/empty/whitespace/over-length prompt, bad-type/over-length persona, non-JSON body) plus a spy rate limiter and a spy LLM caller; assert the right 4xx and that neither spy was invoked; separately assert a boundary 2000-character prompt is accepted.
- **Feature: agent-buttons, Property 11**: generate request timestamp sequences per synthetic IP within a simulated clock; assert the limiter's allow/reject decisions and that one IP's count is independent of another's (model-based: compare against a simple reference sliding-window counter).
- **Feature: agent-buttons, Property 12**: generate mocked LLM_API responses across the documented status/failure set; assert the mapped status and that the message never contains the injected fake API key, a fixed body-marker string, or the substring "at " (a cheap stack-trace smell check) used in the test fixture.
- **Feature: agent-buttons, Property 13**: generate prompt/persona pairs; assert the demo answer starts with `"[demo]"`, is one of the fixed list, is identical across two calls with the same inputs, and that a spy standing in for the network layer is never called.
- **Feature: agent-buttons, Property 14**: generate mocked `fetch` outcomes (resolve ok-body, resolve malformed-body, resolve non-2xx, reject, never-resolve) using fake timers to advance past `Agent_Timeout`; assert the hook's promise always settles to `{ok:false,...}`/`{ok:true,...}` and never rejects, within the timeout window.
- **Feature: agent-buttons, Property 15**: generate hook behaviours (resolve, resolve-error, reject, never-settle-until-timeout, slow-resolve) via a mocked `askAgent` wired into a rendered `BrowseModeApp`; click the agent button, advance fake timers up to `Agent_Timeout + 1000`ms, and assert the Thinking_State is gone and a probe click on an unrelated control (e.g. "go to next card") is still accepted at every checked point along the way.

Both layers are complementary: unit/integration tests pin down the specific documented examples and error messages; property tests sweep the input and timing space that a handful of examples cannot cover, in particular the "never throws" and "never leaves the UI stuck" guarantees that are the whole point of Requirements 2.10 and 11.4.
