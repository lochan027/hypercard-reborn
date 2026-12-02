# Requirements Document

## Introduction

Agent buttons let a stack author script a button that asks an LLM a question and puts the answer into a field, variable or button. The author writes `ask agent "<prompt>" into <container>` in a HyperTalk script. The HyperTalk engine never performs network access. It calls an asynchronous runtime hook supplied by the UI, and the UI sends the request to `/api/agent`, a Vercel serverless function that forwards it to an LLM API. A button may carry an optional persona string that is sent as the system prompt. When no API key is configured the endpoint answers with canned demo responses. While a call is pending the UI shows a "thinking..." state, and any failure is shown the same way as a script error.

Out of scope: streaming responses, conversation memory across calls, choosing a model or provider per button, per-user authentication, and cancelling a pending call.

Design decisions stated here (concrete limits are starting values that the design may confirm or adjust):
- The maximum prompt length is 2000 characters, the maximum persona length is 500 characters, and the rate limit is 10 requests per minute per client IP address.
- The UI abandons an agent call after 20 seconds.
- The existing interpreter is synchronous. The engine gains an asynchronous execution path for scripts so that `ask agent` can wait on the runtime hook. Scripts without `ask agent` keep their current behaviour.
- `ask` and `agent` become reserved words in the tokenizer.
- The persona is a new optional `persona` property on a Button. The persona is part of the Stack JSON and is edited in the author-mode Side_Panel.
- The only runtime dependency is the platform `fetch`. No new runtime dependency is added.

## Glossary

- **Engine**: The HyperTalk tokenizer, parser, printer and interpreter in `src/engine`. The Engine has no React or DOM imports and performs no network access.
- **Ask_Statement**: The statement `ask agent <expression> into <container>`, where the expression evaluates to the prompt text.
- **Container**: A variable, field or button that can receive a value, as in the existing `put` statement.
- **Agent_Hook**: The asynchronous function the UI passes to the Engine. It takes a prompt and an optional persona and resolves to either answer text or an error message.
- **Agent_Request**: The JSON body sent to `/api/agent`, with a `prompt` string and an optional `persona` string.
- **Agent_Response**: The JSON body returned by `/api/agent`, either `{ "text": string }` on success or `{ "error": string }` on failure.
- **Agent_Endpoint**: The Vercel serverless function at `/api/agent`.
- **LLM_API**: The external LLM provider API that the Agent_Endpoint calls.
- **API_Key**: The LLM_API credential read from the environment variable `LLM_API_KEY`.
- **Demo_Mode**: The Agent_Endpoint behaviour when the API_Key is absent or empty. In Demo_Mode the Agent_Endpoint returns canned responses and makes no call to the LLM_API.
- **Persona**: The optional string on a Button that is sent as the system prompt.
- **Button**: The `Button` type in `src/engine/stack-types.ts`, extended with an optional `persona` string.
- **Agent_Client**: The UI code that implements the Agent_Hook by sending an Agent_Request to the Agent_Endpoint with `fetch`.
- **Browse_App**: The React application in `src/ui/BrowseModeApp.tsx` that runs button scripts.
- **Side_Panel**: The author-mode panel in `src/ui/SidePanel.tsx` that edits the selected Button or Field.
- **Script_Error**: An error shown by the Browse_App in the "Script Error" dialog with the text "Script error (line N): message".
- **Thinking_State**: The visible indication, with the text "thinking...", that an agent call is pending.
- **Rate_Limiter**: The component of the Agent_Endpoint that counts requests per client IP address.
- **Max_Prompt_Length**: 2000 characters.
- **Max_Persona_Length**: 500 characters.
- **Rate_Limit**: 10 requests per client IP address in any 60 second window.
- **Agent_Timeout**: 20 seconds.
- **Stack_Serialiser**: The existing `saveStack`, `loadStack` and `importStackFromText` functions and the `validateStack` function.

## Requirements

### Requirement 1: Parse and print the ask agent statement

**User Story:** As a stack author, I want to write `ask agent "<prompt>" into <container>` in a script, so that a button can put an LLM answer where I choose.

#### Acceptance Criteria

1. WHEN a script contains `ask agent <expression> into <container>`, THE Parser SHALL produce an Ask_Statement holding the expression, the Container and the source line number.
2. THE Parser SHALL accept a variable, a field reference or a button reference as the Container of an Ask_Statement.
3. IF an `ask` keyword is not followed by `agent`, THEN THE Parser SHALL return an error that names the line and states that `agent` was expected.
4. IF an Ask_Statement has no `into` keyword after the prompt expression, THEN THE Parser SHALL return an error that names the line and states that `into` was expected.
5. IF an Ask_Statement has no Container after `into`, THEN THE Parser SHALL return an error that names the line and states that a container was expected.
6. THE Printer SHALL print an Ask_Statement in the form `ask agent <expression> into <container>`.
7. FOR ALL valid programs that contain Ask_Statements, parsing then printing then parsing SHALL produce an equivalent program (round-trip property).
8. THE Tokenizer SHALL treat `ask` and `agent` as keywords regardless of letter case.

### Requirement 2: Execute the ask agent statement through the Agent_Hook

**User Story:** As a stack author, I want the engine to wait for the agent's answer and store it in my chosen container, so that later statements in the same handler can use the answer.

#### Acceptance Criteria

1. THE Engine SHALL provide an asynchronous script execution function that accepts an environment containing the Agent_Hook.
2. WHEN the Engine executes an Ask_Statement, THE Engine SHALL evaluate the prompt expression and call the Agent_Hook with the resulting prompt text and the Persona of the running Button.
3. WHEN the Agent_Hook resolves with answer text, THE Engine SHALL store the answer text in the Container and continue with the next statement.
4. WHEN the Agent_Hook resolves with an error message, THE Engine SHALL stop the handler and return an error result that carries the message and the line number of the Ask_Statement.
5. IF the Agent_Hook rejects or throws, THEN THE Engine SHALL stop the handler and return an error result that carries a message and the line number of the Ask_Statement.
6. IF the prompt expression evaluates to an empty string, THEN THE Engine SHALL return an error result for the Ask_Statement without calling the Agent_Hook.
7. IF the environment supplies no Agent_Hook, THEN THE Engine SHALL return an error result for the Ask_Statement that states that agent calls are unavailable.
8. THE Engine SHALL count each Ask_Statement as one step toward the existing step limit.
9. WHEN a script contains no Ask_Statement, THE Engine SHALL produce the same result and the same environment effects as the existing synchronous interpreter.
10. FOR ALL generated programs that contain Ask_Statements and for ALL Agent_Hook behaviours (resolve, resolve with error, reject, throw), THE Engine SHALL return a result value and SHALL NOT throw.
11. THE Engine SHALL perform no network access and SHALL import no React or DOM module.

### Requirement 3: Agent endpoint request validation and limits

**User Story:** As the site operator, I want the endpoint to reject abusive or malformed requests, so that the LLM_API key is not drained or misused.

#### Acceptance Criteria

1. WHEN the Agent_Endpoint receives a POST request with a valid Agent_Request, THE Agent_Endpoint SHALL return an Agent_Response with HTTP status 200 and a `text` string.
2. IF the request method is not POST, THEN THE Agent_Endpoint SHALL return HTTP status 405 and an Agent_Response with an `error` message.
3. IF the request body is not valid JSON or has no `prompt` string, THEN THE Agent_Endpoint SHALL return HTTP status 400 and an Agent_Response with an `error` message.
4. IF the `prompt` is empty or contains only whitespace, THEN THE Agent_Endpoint SHALL return HTTP status 400 and an Agent_Response with an `error` message.
5. IF the `prompt` is longer than Max_Prompt_Length, THEN THE Agent_Endpoint SHALL return HTTP status 413 and an Agent_Response with an `error` message that states Max_Prompt_Length.
6. IF the `persona` is present and is not a string, or is longer than Max_Persona_Length, THEN THE Agent_Endpoint SHALL return HTTP status 400 and an Agent_Response with an `error` message.
7. WHEN a prompt is exactly Max_Prompt_Length characters long, THE Agent_Endpoint SHALL accept the prompt.
8. THE Agent_Endpoint SHALL apply the validation checks before it calls the LLM_API and before it consumes a Rate_Limit allowance.

### Requirement 4: Per-IP rate limiting

**User Story:** As the site operator, I want each client IP address limited to a fixed number of requests, so that one client cannot exhaust the LLM_API budget.

#### Acceptance Criteria

1. THE Rate_Limiter SHALL count valid requests per client IP address, taken from the `x-forwarded-for` header or, when absent, from the connection address.
2. WHEN a client IP address makes no more than Rate_Limit valid requests in a 60 second window, THE Agent_Endpoint SHALL process each of those requests.
3. IF a client IP address makes more than Rate_Limit valid requests in a 60 second window, THEN THE Agent_Endpoint SHALL return HTTP status 429, a `Retry-After` header with the number of seconds until the window allows another request, and an Agent_Response with a friendly `error` message.
4. WHEN a 60 second window has elapsed since the oldest counted request of a client IP address, THE Rate_Limiter SHALL stop counting that request.
5. THE Rate_Limiter SHALL count the requests of each client IP address independently of other client IP addresses.
6. THE Rate_Limiter SHALL keep its counters in memory and SHALL limit the number of tracked IP addresses to a fixed maximum so that memory use stays bounded.

### Requirement 5: Forwarding to the LLM API

**User Story:** As the site operator, I want the endpoint to forward valid requests to the LLM_API with a key held on the server, so that browsers never see the key.

#### Acceptance Criteria

1. WHILE the API_Key is present and non-empty, THE Agent_Endpoint SHALL send the prompt to the LLM_API as the user message with the API_Key as the credential.
2. WHERE a Persona is present and non-empty in the Agent_Request, THE Agent_Endpoint SHALL send the Persona to the LLM_API as the system prompt.
3. WHEN the LLM_API returns an answer, THE Agent_Endpoint SHALL return the answer text in the `text` field of an Agent_Response.
4. THE Agent_Endpoint SHALL read the API_Key only from the environment variable `LLM_API_KEY`.
5. THE Agent_Endpoint SHALL exclude the API_Key from every response body, response header and log message.
6. THE Agent_Endpoint SHALL abandon an LLM_API call that has not completed within 25 seconds and return an error as in Requirement 6.
7. THE Agent_Endpoint SHALL call the LLM_API with the platform `fetch` and SHALL add no runtime dependency to `package.json`.

### Requirement 6: Friendly error messages

**User Story:** As a stack author, I want clear, plain-language errors when an agent call fails, so that I can tell what to do next.

#### Acceptance Criteria

1. IF the LLM_API returns HTTP status 401 or 403, THEN THE Agent_Endpoint SHALL return HTTP status 502 and an `error` message that states that the agent service is not configured correctly.
2. IF the LLM_API returns HTTP status 429, THEN THE Agent_Endpoint SHALL return HTTP status 503 and an `error` message that states that the agent service is busy and asks the user to try again later.
3. IF the LLM_API returns any other non-success status or an unreadable body, THEN THE Agent_Endpoint SHALL return HTTP status 502 and an `error` message that states that the agent could not answer.
4. IF the LLM_API call times out or the network fails, THEN THE Agent_Endpoint SHALL return HTTP status 504 and an `error` message that states that the agent did not respond in time.
5. THE Agent_Endpoint SHALL exclude raw LLM_API response bodies, stack traces and the API_Key from every `error` message.
6. FOR ALL failure conditions, THE Agent_Endpoint SHALL return an Agent_Response with a non-empty `error` string.

### Requirement 7: Demo mode

**User Story:** As a visitor to a deployment without an API key, I want agent buttons to still respond, so that I can see how the feature works.

#### Acceptance Criteria

1. WHILE the API_Key is absent or empty, THE Agent_Endpoint SHALL operate in Demo_Mode.
2. WHILE the Agent_Endpoint is in Demo_Mode, THE Agent_Endpoint SHALL return a canned answer in the `text` field of an Agent_Response and SHALL make no call to the LLM_API.
3. WHILE the Agent_Endpoint is in Demo_Mode, THE Agent_Endpoint SHALL start each canned answer with the text "[demo]" so that the answer is distinguishable from a real LLM answer.
4. WHEN the same prompt and Persona are sent twice in Demo_Mode, THE Agent_Endpoint SHALL return the same canned answer both times.
5. WHILE the Agent_Endpoint is in Demo_Mode, THE Agent_Endpoint SHALL apply the validation checks of Requirement 3 and the Rate_Limit of Requirement 4.
6. THE Agent_Endpoint SHALL select the canned answer from a fixed list of at least 5 answers.

### Requirement 8: Persona on a button

**User Story:** As a stack author, I want to give an agent button a persona, so that the agent answers in the voice or role I choose.

#### Acceptance Criteria

1. THE Button type SHALL provide an optional `persona` string.
2. WHEN a Button script runs an Ask_Statement, THE Browse_App SHALL pass the Persona of that Button to the Agent_Hook.
3. WHEN a Card, Background or Stack script that handles the message runs an Ask_Statement for a clicked Button, THE Browse_App SHALL pass the Persona of the clicked Button to the Agent_Hook.
4. WHILE a Button is the Selection in author mode, THE Side_Panel SHALL show a labelled text input named "Persona" with the current Persona of that Button.
5. WHILE a Field is the Selection in author mode, THE Side_Panel SHALL not show the Persona input.
6. WHEN the user edits the Persona input, THE Stack_Editor SHALL set the Persona of the selected Button to the entered value.
7. IF the entered Persona is longer than Max_Persona_Length, THEN THE Stack_Editor SHALL return an error, leave the Stack unchanged, and THE Side_Panel SHALL show the error message.
8. WHEN the entered Persona is the empty string, THE Stack_Editor SHALL remove the `persona` property from the Button.
9. THE Stack_Serialiser SHALL save and load the `persona` property of a Button.
10. IF a loaded Button has a `persona` that is not a string, or is longer than Max_Persona_Length, THEN THE Stack_Serialiser SHALL return an error that names the Button.
11. FOR ALL valid Stacks, saving then loading SHALL produce an equivalent Stack, including every Persona (round-trip property).
12. WHEN a loaded Stack has Buttons with no `persona`, THE Stack_Serialiser SHALL load the Stack without error.

### Requirement 9: Thinking state

**User Story:** As a stack user, I want to see that the agent is working, so that I know my click was received.

#### Acceptance Criteria

1. WHILE an agent call is pending, THE Browse_App SHALL display the Thinking_State.
2. WHILE an agent call is pending, THE Browse_App SHALL expose the Thinking_State to assistive technology through a `role="status"` element with the text "thinking...".
3. WHEN the pending agent call settles, THE Browse_App SHALL remove the Thinking_State.
4. WHILE an agent call is pending for a Button, THE Browse_App SHALL ignore further activations of that Button.
5. WHILE an agent call is pending, THE Browse_App SHALL keep navigation, mode toggling, field editing and every other Button operable.
6. THE Thinking_State SHALL use only black and white and SHALL meet the 1-bit retro Mac aesthetic of the design steering rule.

### Requirement 10: Agent errors surface as script errors

**User Story:** As a stack author, I want agent failures to look like any other script error, so that I handle them the same way.

#### Acceptance Criteria

1. WHEN a script run ends with an agent error, THE Browse_App SHALL show the Script_Error dialog with the text "Script error (line N): message", where N is the line of the Ask_Statement and message is the friendly error message.
2. WHEN a script run ends with an agent error, THE Browse_App SHALL leave the Container of the failed Ask_Statement unchanged.
3. WHEN a script run ends with an agent error, THE Browse_App SHALL keep the stack changes made by statements that ran before the failed Ask_Statement.
4. WHEN the Script_Error dialog opens, THE Browse_App SHALL move keyboard focus to its OK button, as the existing Script_Error dialog does.
5. WHEN the user dismisses the Script_Error dialog, THE Browse_App SHALL return to the state before the click with the Thinking_State removed.
6. IF a network failure, a non-JSON response or an unexpected HTTP status occurs, THEN THE Agent_Client SHALL resolve the Agent_Hook with a friendly error message instead of throwing.

### Requirement 11: UI stays responsive

**User Story:** As a stack user, I want the interface to stay usable when the agent is slow or broken, so that I am never stuck.

#### Acceptance Criteria

1. THE Agent_Client SHALL send each Agent_Request with the platform `fetch` and SHALL await the response without blocking the browser main thread.
2. IF an agent call has not completed within Agent_Timeout, THEN THE Agent_Client SHALL abort the request and resolve the Agent_Hook with an error message that states that the agent did not respond in time.
3. WHEN an agent call settles for any reason, THE Browse_App SHALL clear the pending state of the clicked Button.
4. FOR ALL generated Agent_Hook behaviours (resolve, resolve with error, reject, never-settle until timeout, slow resolve), THE Browse_App SHALL leave the pending state cleared within Agent_Timeout plus 1 second of the click and SHALL keep accepting user input throughout.
5. WHEN an agent call settles after the user has navigated to another Card, THE Browse_App SHALL apply the result to the Container on the Card where the script started.
6. WHEN an agent call settles after the Browse_App has unmounted, THE Browse_App SHALL discard the result without raising an error.
7. WHEN a script run resumes after an agent call, THE Browse_App SHALL apply the script's stack changes on top of the latest Stack, so that edits the user made while waiting are not lost.

### Requirement 12: All LLM traffic goes through the endpoint

**User Story:** As the site operator, I want a single path for LLM calls, so that limits and the key are enforced in one place.

#### Acceptance Criteria

1. THE Agent_Client SHALL send every Agent_Request to the relative URL `/api/agent`.
2. THE Browse_App SHALL contain no reference to the LLM_API URL and no API_Key.
3. THE Agent_Endpoint SHALL send no more than one LLM_API request for each accepted Agent_Request.

### Requirement 13: Documentation of configuration

**User Story:** As a deployer, I want to know which environment variable to set, so that I can turn on real agent answers.

#### Acceptance Criteria

1. THE project README SHALL document the environment variable `LLM_API_KEY`, the Demo_Mode behaviour when the variable is absent, and the Max_Prompt_Length, Max_Persona_Length and Rate_Limit values.
2. THE project SHALL include an `.env.example` file that lists `LLM_API_KEY` with an empty value.
