/** Canned Demo_Mode answers. Every entry starts with "[demo] ". */
export const DEMO_ANSWERS: readonly string[] = [
  '[demo] This is a demo answer. Set LLM_API_KEY on the server to get real responses.',
  '[demo] Hello from demo mode. No language model was called for this reply.',
  '[demo] Demo mode is active, so this is a canned response.',
  '[demo] Pretend a clever agent wrote this. It is actually one of a few fixed strings.',
  '[demo] Configure an API key to replace this placeholder with a real answer.',
  '[demo] Same question, same demo answer. Demo replies are deterministic.',
];

/** FNV-1a 32-bit hash of a string; deterministic and stateless. */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Returns a deterministic canned answer for a prompt and persona.
 * Identical inputs always give the identical answer; no network call is made.
 */
export function demoAnswer(prompt: string, persona: string): string {
  // A separator avoids ("ab","c") colliding with ("a","bc") by construction.
  const index = hash(`${prompt}\u0000${persona}`) % DEMO_ANSWERS.length;
  return DEMO_ANSWERS[index];
}
