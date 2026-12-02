# Implementation Plan: Agent Buttons

## Overview

Convert the agent-buttons design into incremental coding steps. The engine layer (tokenizer → parser → printer → async interpreter → persona on Button/editor/serialiser) comes first since it has zero React/DOM dependency and the UI depends on it. The server layer (`api/agent.ts` and its pure helpers) is independent of the engine and can follow in parallel waves. The UI layer (Agent_Client, Thinking_State, SidePanel persona input, async `handleButtonClick`) comes last since it depends on both. Documentation and a final checkpoint close out the plan.

Each top-level task's own leaf sub-tasks contain the actual implementation work (not just tests), so a task runner that only dispatches leaf sub-tasks performs every required code change.

## Tasks

- [x] 1. Add the `ask agent` statement to the tokenizer, AST, parser and printer
  - [x] 1.1 Add `ASK`/`AGENT` keywords and the `AskStmt` AST node
    - Add `ask: 'ASK'` and `agent: 'AGENT'` to the `KEYWORDS` table in `src/engine/tokenizer.ts`
    - Add `AskStmt` to `src/engine/ast.ts` (`kind: 'AskStmt'`, `expr: Expr`, `container: Container`, `line: number`) and include it in the `Stmt` union
    - Export `AskStmt` from `src/engine/index.ts` alongside the other AST type exports
    - _Requirements: 1.8_
  - [x] 1.2 Implement `parseAskAgent` in the parser
    - Add an `ASK` case to `parseStmt` that calls a new `parseAskAgent`, following the structure of the existing `parsePut`
    - Produce the line-numbered errors for a missing `agent` keyword, a missing `into` keyword, and a missing container, reusing the existing `parseContainer`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - [x] 1.3 Implement `AskStmt` printing
    - Add an `AskStmt` case to `printStmt` in `src/engine/printer.ts` producing `ask agent <expr> into <container>`
    - _Requirements: 1.6_
  - [x] 1.4 Write unit tests for tokenizing, parsing and printing `ask agent`
    - Cover case-insensitive keyword matching, each container kind, and each of the three documented parse errors with their line numbers
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.8_
  - [x] 1.5 Write property test for the ask-agent parse/print round-trip
    - **Property 1: Ask-agent round-trip through parse and print**
    - **Validates: Requirements 1.7**
  - [x] 1.6 Write property test for malformed ask-agent statements
    - **Property 2: Parser rejects malformed ask-agent statements with a located error**
    - **Validates: Requirements 1.3, 1.4, 1.5**

- [x] 2. Checkpoint - Ensure tokenizer/parser/printer tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. Implement the asynchronous interpreter path for `ask agent`
  - [x] 3.1 Extract shared expression evaluation and step-limit checking
    - Refactor `src/engine/interpreter.ts` so `evalExpr` and `checkLimit` (and a new `setContainer` helper factored out of `PutStmt`'s container-assignment branch) are usable by both the existing synchronous `Interpreter` and a new async interpreter, without changing `interpret`'s existing behavior or signature
    - _Requirements: 2.9, 2.11_
  - [x] 3.2 Implement `AgentHook`, `AsyncEnvironment` and `interpretAsync`
    - Add `AgentHookResult`, `AgentHook` and `AsyncEnvironment` types and an `AsyncInterpreter` class with an `async execStmt` mirroring the synchronous one, plus the public `interpretAsync(handlers, handlerName, env, stepLimit?)` function, all in `src/engine/interpreter.ts`
    - Implement the `AskStmt` case: evaluate the prompt, short-circuit on an empty/whitespace prompt or a missing `askAgent` hook, `await` the hook inside a `try`/`catch`, store the resolved text via `setContainer` on success, and produce a line-numbered error result on a resolved error, a rejection, or a thrown value
    - Count each `AskStmt` toward the existing step limit via `checkLimit`
    - Export `interpretAsync`, `AgentHook`, `AgentHookResult` and `AsyncEnvironment` from `src/engine/index.ts`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.11_
  - [x] 3.3 Write unit tests for `interpretAsync`
    - Cover: answer stored and execution continues; empty-prompt short-circuit without calling the hook; missing-hook error; hook resolves with an error, hook rejects, hook throws, each producing the right line number; an `AskStmt` counted against the step limit
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_
  - [x] 3.4 Write property test that the engine never throws on ask-agent programs
    - **Property 3: The engine never throws on ask-agent programs under any hook behaviour**
    - **Validates: Requirements 2.10**
  - [x] 3.5 Write property test for successful/failing ask-agent execution
    - **Property 4: Successful ask-agent calls store the answer and continue; failures stop with location**
    - **Validates: Requirements 2.3, 2.4, 2.5**
  - [x] 3.6 Write property test that non-ask-agent scripts are unaffected
    - **Property 5: Scripts without ask-agent are unaffected by the async path**
    - **Validates: Requirements 2.9**
  - [x] 3.7 Write property test for empty prompt and missing hook
    - **Property 6: Empty prompt and missing hook never reach the network**
    - **Validates: Requirements 2.6, 2.7**

- [x] 4. Checkpoint - Ensure interpreter tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Add the `persona` property to Button, its validation, and an editor operation
  - [x] 5.1 Add `persona` to the `Button` type and validate it
    - Add `persona?: string` to the `Button` interface in `src/engine/stack-types.ts`
    - Export `MAX_PERSONA_LENGTH = 500` from `src/engine/stack-editor.ts` and import it in `src/engine/stack-validate.ts` to check, inside the button-validating branch, that a present `persona` is a string of at most `MAX_PERSONA_LENGTH` characters, erring with a message that names the button on failure
    - _Requirements: 8.1, 8.10_
  - [x] 5.2 Implement `setButtonPersona` in the stack editor
    - Add `setButtonPersona(stack, cardId, buttonId, persona): Result<Stack, EngineError>` to `src/engine/stack-editor.ts` using the existing `updateObject` helper: reject (leaving the stack unchanged) when `persona.length > MAX_PERSONA_LENGTH`, remove the `persona` property when `persona === ''`, otherwise set it
    - Export `setButtonPersona` and `MAX_PERSONA_LENGTH` from `src/engine/index.ts`
    - _Requirements: 8.6, 8.7, 8.8_
  - [x] 5.3 Write unit tests for persona validation and editing
    - Cover: valid persona accepted by `validateStack`; non-string and over-length persona rejected and named; `setButtonPersona` happy path, over-length rejection, empty-string removal, and object-not-found
    - _Requirements: 8.1, 8.6, 8.7, 8.8, 8.10_
  - [x] 5.4 Write property test for persona save/load round-trip
    - **Property 7: Persona round-trips through save and load**
    - **Validates: Requirements 8.9, 8.11, 8.12**
  - [x] 5.5 Write property test for rejecting invalid loaded personas
    - **Property 8: Loaded Buttons with an invalid persona are rejected by name**
    - **Validates: Requirements 8.10**
  - [x] 5.6 Write property test for `setButtonPersona`'s three-way behaviour
    - **Property 9: Setting a persona enforces the length limit and the empty-removes rule**
    - **Validates: Requirements 8.6, 8.7, 8.8**

- [x] 6. Checkpoint - Ensure engine tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Implement the Agent_Endpoint's pure request-validation and support helpers
  - [x] 7.1 Implement `parseAgentRequest`
    - Create `api/agent.ts` (or `api/_agent/validation.ts` imported by it, mirroring how the engine splits concerns) with `parseAgentRequest(body: unknown)` returning the parsed `{ prompt, persona }` or a `{ status, message }` failure for: non-JSON/missing-`prompt` body, empty/whitespace-only prompt, prompt longer than 2000 characters, persona present but not a string or longer than 500 characters; a prompt of exactly 2000 characters is accepted
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_
  - [x] 7.2 Implement `clientIp` and the in-memory `rateLimiter`
    - Implement `clientIp(req)` reading `x-forwarded-for` (first entry) with a fallback to the connection address
    - Implement a module-level `rateLimiter` with `check(ip)` that prunes timestamps older than 60 seconds, allows up to 10 requests per IP in the window, returns `{ allowed, retryAfterSeconds }`, counts IPs independently, and bounds the number of tracked IPs with oldest-IP eviction
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_
  - [x] 7.3 Implement `demoAnswer`
    - Implement `demoAnswer(prompt, persona)` returning a deterministic pick (hash of `prompt + persona`) from a fixed array of at least 5 strings each prefixed `"[demo] "`
    - _Requirements: 7.3, 7.4, 7.6_
  - [x] 7.4 Write unit tests for the validation, rate-limiter and demo helpers
    - Cover: each documented 4xx case and the 2000-character boundary for `parseAgentRequest`; allow/reject/independent-IP/window-expiry/bounded-tracking cases for `rateLimiter`; prefix and fixed-list membership for `demoAnswer`
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 7.3, 7.4, 7.6_
  - [x] 7.5 Write property test for request validation ordering and limits
    - **Property 10: Agent endpoint validation rejects bad requests before rate limiting or calling the LLM**
    - **Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8**
  - [x] 7.6 Write property test for the rate limiter's sliding window
    - **Property 11: Rate limiting counts correctly per IP within a sliding window**
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5**
  - [x] 7.7 Write property test for demo-mode determinism
    - **Property 13: Demo mode is deterministic, marked, and never calls the LLM**
    - **Validates: Requirements 7.2, 7.3, 7.4, 7.6**

- [x] 8. Implement `callLlmApi` and wire the Agent_Endpoint handler
  - [x] 8.1 Implement `callLlmApi`
    - Implement `callLlmApi(prompt, persona, apiKey)` calling the Anthropic Messages API with the platform `fetch`, a 25-second `AbortController` timeout, sending `persona` as the `system` field when non-empty, and mapping the response to `{ ok: true, text }` or `{ ok: false, status, message }` per the documented status buckets (401/403 → 502, 429 → 503, other non-2xx or unreadable body → 502, timeout/network error → 504), never including the API key, raw body, or a stack trace in `message`
    - _Requirements: 5.1, 5.2, 5.3, 5.6, 6.1, 6.2, 6.3, 6.4, 6.5_
  - [x] 8.2 Implement the `handler` entry point and `sendError`
    - Implement `sendError(res, status, message)` writing `{ error: message }` with a non-empty message
    - Implement the default-exported `handler(req, res)`: reject non-POST with 405; call `parseAgentRequest`; call `rateLimiter.check` (returning 429 with a `Retry-After` header on rejection) only after validation passes; read `LLM_API_KEY` from `process.env` and branch to `demoAnswer` when absent/empty or to `callLlmApi` otherwise, calling `callLlmApi` at most once per request; respond 200 with `{ text }` on success or via `sendError` on failure
    - _Requirements: 3.1, 3.8, 5.4, 5.5, 5.7, 6.6, 7.1, 7.2, 7.5, 12.3_
  - [x] 8.3 Write unit tests for the endpoint handler and `callLlmApi`
    - Cover: non-POST → 405; valid request → 200 with `text`; each LLM_API failure status mapped via a mocked `fetch`; demo mode used when the key is absent and real call made when present; validation failure consumes no rate-limit allowance (spy on `rateLimiter.check`)
    - _Requirements: 3.1, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 7.1, 7.2, 7.5, 12.3_
  - [x] 8.4 Write property test for LLM failure-mode mapping
    - **Property 12: Every LLM_API failure mode maps to a friendly, information-free error**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**

- [x] 9. Checkpoint - Ensure server-side tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement the Agent_Client
  - [x] 10.1 Implement `createAgentHook`
    - Create `src/ui/agent-client.ts` with `createAgentHook(timeoutMs = 20000): AgentHook` that POSTs to `/api/agent` with the platform `fetch`, aborts via `AbortController` after `timeoutMs`, and resolves (never throws) to `{ ok: true, text }` or `{ ok: false, message }` for a successful response, a non-2xx response, an unreadable/malformed body, a network failure, and a timeout, sending `persona` only when non-empty
    - _Requirements: 10.6, 11.1, 11.2, 12.1, 12.2_
  - [x] 10.2 Write unit tests for `createAgentHook`
    - Cover: success; non-2xx with an `error` body; malformed JSON body; a rejected `fetch`; a timeout via fake timers; confirm the request URL is the relative `/api/agent` and that no API key or absolute LLM URL appears in the module
    - _Requirements: 10.6, 11.1, 11.2, 12.1, 12.2_
  - [x] 10.3 Write property test that the agent client never throws and resolves within the timeout
    - **Property 14: The agent client never throws and always resolves within the timeout window**
    - **Validates: Requirements 10.6, 11.2**

- [x] 11. Add the Persona input to the author-mode Side_Panel
  - [x] 11.1 Add the Persona field to `SidePanel`
    - Add an `onPersona?: (persona: string) => void` prop to `SidePanelProps` in `src/ui/SidePanel.tsx` and a labelled "Persona" text input (with `aria-label="Persona"`) shown only inside the existing `selected.kind === 'button'` branch, bound to `selected.button.persona ?? ''`
    - _Requirements: 8.4, 8.5_
  - [x] 11.2 Wire `onPersona` in `BrowseModeApp`
    - Add a `handlePersona(persona: string)` handler in `src/ui/BrowseModeApp.tsx` that calls `setButtonPersona` on the currently selected button and follows the existing `panelError` pattern used by `handleRename`/`handleScript` (set `panelError` and leave `stack` unchanged on failure, clear `panelError` and call `setStack` on success); pass `handlePersona` to `SidePanel`'s `onPersona`
    - _Requirements: 8.6, 8.7_
  - [x] 11.3 Write unit tests for the Persona input
    - Cover: Persona input shown with the current value for a selected button, absent for a selected field; typing calls `onPersona`/`setButtonPersona` and updates the stack; an over-length value shows the `role="alert"` panel error and leaves the stack unchanged
    - _Requirements: 8.4, 8.5, 8.6, 8.7_

- [x] 12. Implement the Thinking_State on buttons
  - [x] 12.1 Add a `pending` prop to `ButtonComponent`
    - Add a `pending?: boolean` prop to `src/ui/ButtonComponent.tsx` that, when true, renders a `role="status"` element with the text "thinking...", applies a black/white dithered-pattern visual state (reusing the existing 1-bit pattern styling conventions), and makes the button ignore clicks
    - _Requirements: 9.1, 9.2, 9.6_
  - [x] 12.2 Write unit tests for the pending button state
    - Cover: `role="status"` element with "thinking..." text present when `pending`; absent otherwise; a click while `pending` does not invoke the click handler; only black/white classes/styles are applied
    - _Requirements: 9.1, 9.2, 9.6_

- [x] 13. Make `handleButtonClick` asynchronous and wire ask-agent end to end
  - [x] 13.1 Track pending agent buttons and mount state in `BrowseModeApp`
    - Add a `pendingAgentButtons: Set<string>` state (or equivalent) and an `isMountedRef` set `false` in a `useEffect` cleanup
    - Pass `pending={pendingAgentButtons.has(button.id)}` down through `CardView` to each `ButtonComponent`
    - _Requirements: 9.4, 11.6_
  - [x] 13.2 Convert `handleButtonClick` to use `interpretAsync` and record-and-replay environment ops
    - Make `handleButtonClick` `async`; after tokenizing/parsing, add the clicked button's id to `pendingAgentButtons`, build an `AsyncEnvironment` whose `setField`/`setButton`/`goToCard`/`goToNext`/`goToPrev` record operations (instead of mutating a local snapshot) and whose `askAgent` is `createAgentHook()`'s hook, with `persona` set from the clicked button's `persona ?? ''`
    - `await interpretAsync(...)`; remove the button id from `pendingAgentButtons` (checking `isMountedRef` before any state update); on error, show `Script_Error` exactly as today without applying any recorded operations; on success, apply the recorded operations to the latest `stack` via a function updater passed to `setStack`
    - _Requirements: 2.2, 8.2, 8.3, 9.3, 9.4, 10.1, 10.2, 10.3, 11.3, 11.5, 11.6, 11.7_
  - [x] 13.3 Write unit/integration tests for the end-to-end ask-agent flow
    - Cover: clicking an agent button shows Thinking_State then applies a resolved answer to its container; a second click while pending is ignored; a failing hook shows the Script_Error dialog with the container left unchanged and prior statements' effects kept, dialog OK gets focus, dismissing clears Thinking_State; other buttons, navigation and field editing remain usable while a call is pending; navigating to another card while pending still lands the answer on the original card; unmounting while pending raises no error
    - _Requirements: 8.2, 8.3, 9.1, 9.2, 9.3, 9.4, 9.5, 10.1, 10.2, 10.3, 10.4, 10.5, 11.5, 11.6, 11.7_
  - [x] 13.4 Write property test that the UI never gets stuck on a slow or failing agent call
    - **Property 15: A slow or failing agent call never leaves the UI stuck**
    - **Validates: Requirements 11.4**

- [x] 14. Checkpoint - Ensure UI tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Document configuration
  - [x] 15.1 Update the README and add `.env.example`
    - Add a section to `README.md` documenting the `LLM_API_KEY` environment variable, the Demo_Mode fallback when it is absent, and the `Max_Prompt_Length` (2000), `Max_Persona_Length` (500), and `Rate_Limit` (10 requests/minute/IP) values
    - Add an `.env.example` file at the project root listing `LLM_API_KEY=`
    - _Requirements: 13.1, 13.2_
  - [x] 15.2 Write a test that the documentation mentions the required values
    - A small test that reads `README.md` and `.env.example` and asserts each required term/value from Requirement 13 is present
    - _Requirements: 13.1, 13.2_

- [x] 16. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP; they are all test-authoring sub-tasks, never core implementation.
- Every implementation sub-task is a leaf item directly under its parent task, so a task runner dispatching only leaf tasks performs the full build, not just the tests.
- Property tests are placed immediately after the implementation they validate, per task group, to catch errors as early as possible.
- The server layer (tasks 7–9) has no dependency on the engine layer (tasks 1–6) and could be built in parallel; the UI layer (tasks 10–14) depends on both.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "1.5", "1.6"] },
    { "id": 3, "tasks": ["2"] },
    { "id": 4, "tasks": ["3.1"] },
    { "id": 5, "tasks": ["3.2"] },
    { "id": 6, "tasks": ["3.3", "3.4", "3.5", "3.6", "3.7"] },
    { "id": 7, "tasks": ["4"] },
    { "id": 8, "tasks": ["5.1"] },
    { "id": 9, "tasks": ["5.2"] },
    { "id": 10, "tasks": ["5.3", "5.4", "5.5", "5.6"] },
    { "id": 11, "tasks": ["6"] },
    { "id": 12, "tasks": ["7.1", "7.2", "7.3"] },
    { "id": 13, "tasks": ["7.4", "7.5", "7.6", "7.7"] },
    { "id": 14, "tasks": ["8.1"] },
    { "id": 15, "tasks": ["8.2"] },
    { "id": 16, "tasks": ["8.3", "8.4"] },
    { "id": 17, "tasks": ["9"] },
    { "id": 18, "tasks": ["10.1"] },
    { "id": 19, "tasks": ["10.2", "10.3"] },
    { "id": 20, "tasks": ["11.1"] },
    { "id": 21, "tasks": ["11.2"] },
    { "id": 22, "tasks": ["11.3"] },
    { "id": 23, "tasks": ["12.1"] },
    { "id": 24, "tasks": ["12.2"] },
    { "id": 25, "tasks": ["13.1"] },
    { "id": 26, "tasks": ["13.2"] },
    { "id": 27, "tasks": ["13.3", "13.4"] },
    { "id": 28, "tasks": ["14"] },
    { "id": 29, "tasks": ["15.1"] },
    { "id": 30, "tasks": ["15.2"] },
    { "id": 31, "tasks": ["16"] }
  ]
}
```
