// Shared test support: deterministic Agent_Hooks for the demo stack tests.
import type { AgentHook } from '../../engine/index';
import { demoAnswer } from '../../../api/_agent/demo';

/** Resolves with the deterministic demo answer; no network call. */
export const demoHook: AgentHook = async (prompt, persona) => ({
  ok: true,
  text: demoAnswer(prompt, persona),
});

/** Always resolves with a failure result. */
export const failingDemoHook: AgentHook = async () => ({
  ok: false,
  message: 'demo hook failure',
});
