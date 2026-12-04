/**
 * Every HyperTalk example in the docs must work, and every "common mistake"
 * example must really fail. Fenced blocks tagged `hypertalk` are tokenized,
 * parsed and run (mouseUp) in the async interpreter with a recording
 * environment. Blocks that do not start with `on <name>` are wrapped in
 * `on mouseUp ... end mouseUp`, as a beginner would paste them.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tokenize, parse, interpretAsync } from '../index';
import type { AsyncEnvironment, InterpreterResult } from '../index';

const root = process.cwd();
const README = readFileSync(resolve(root, 'README.md'), 'utf8');
const REFERENCE = readFileSync(resolve(root, 'docs/language-reference.md'), 'utf8');
const FENCE = /^```([\w-]*)\n([\s\S]*?)^```$/gm;

interface Block {
  lang: string;
  code: string;
}

function blocks(markdown: string): Block[] {
  return [...markdown.matchAll(FENCE)].map((m) => ({ lang: m[1], code: m[2] }));
}

/** Markdown between a heading and the next heading of the same or higher level. */
function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(heading);
  if (start < 0) throw new Error(`missing heading ${heading}`);
  const level = /^#+/.exec(heading)![0].length;
  const rest = markdown.slice(start + heading.length);
  const next = new RegExp(`^#{1,${level}} `, 'm').exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

function asScript(code: string): string {
  const firstLine = code.split('\n').find((l) => l.trim() !== '' && !l.trim().startsWith('--')) ?? '';
  return /^\s*on\s/i.test(firstLine) ? code : `on mouseUp\n${code}end mouseUp\n`;
}

/** Fields an example may read, with sensible contents. */
const SEEDED_FIELDS: Record<string, string> = {
  Name: 'Ada',
  Score: '7',
  Notes: 'Ship on Friday. Tests pass.',
  Title: 'Welcome',
  Body: 'Text',
};

type Outcome = { stage: 'tokenize' | 'parse'; message: string } | { stage: 'run'; result: InterpreterResult };

async function run(code: string): Promise<Outcome> {
  const tokens = tokenize(asScript(code));
  if (!tokens.ok) return { stage: 'tokenize', message: tokens.error.message };
  const handlers = parse(tokens.value);
  if (!handlers.ok) return { stage: 'parse', message: handlers.error.message };
  const fields = { ...SEEDED_FIELDS };
  const env: AsyncEnvironment = {
    persona: '',
    getField: (n) => fields[n] ?? '',
    setField: (n, v) => {
      fields[n] = v;
    },
    getButton: (n) => n,
    setButton: () => {},
    goToCard: () => {},
    goToNext: () => {},
    goToPrev: () => {},
    showDialog: () => {},
    setVisible: () => {},
    getCardCount: () => 4,
    sleep: async () => {},
    askAgent: async () => ({ ok: true, text: 'reply' }),
  };
  return { stage: 'run', result: await interpretAsync(handlers.value, 'mouseUp', env) };
}

const docs = [
  { name: 'README.md', markdown: README },
  { name: 'docs/language-reference.md', markdown: REFERENCE },
];

describe.each(docs)('$name examples', ({ markdown }) => {
  const working = blocks(markdown).filter((b) => b.lang === 'hypertalk');

  it('has HyperTalk examples', () => {
    expect(working.length).toBeGreaterThan(0);
  });

  it.each(working.map((b, i) => [i + 1, b.code] as const))('example %i runs without error', async (_i, code) => {
    expect(await run(code)).toEqual({ stage: 'run', result: { kind: 'ok' } });
  });

  it('marks every code block as hypertalk, text or a known config language', () => {
    for (const b of blocks(markdown)) expect(['hypertalk', 'text', 'sh', 'json', 'bash']).toContain(b.lang);
  });
});

describe('language reference: common mistakes', () => {
  const wrong = blocks(section(REFERENCE, '## Common mistakes')).filter((b) => b.lang === 'text');

  it('has mistake examples', () => {
    expect(wrong.length).toBeGreaterThanOrEqual(5);
  });

  it.each(wrong.map((b) => [b.code.split('\n')[0], b.code] as const))('"%s" fails', async (_first, code) => {
    const outcome = await run(code);
    const failed = outcome.stage !== 'run' || outcome.result.kind !== 'ok';
    expect(failed).toBe(true);
  });
});

describe('coverage of the command set', () => {
  const allCode = (md: string) =>
    blocks(md)
      .filter((b) => b.lang === 'hypertalk')
      .map((b) => b.code)
      .join('\n');
  const forms: [string, RegExp][] = [
    ['go', /^\s*go\b/m],
    ['put', /^\s*put\b/m],
    ['get', /^\s*get\b/m],
    ['answer', /^\s*answer\b/m],
    ['hide', /^\s*hide\b/m],
    ['show', /^\s*show\b/m],
    ['wait', /^\s*wait\b/m],
    ['repeat', /^\s*repeat\b[\s\S]*end repeat/m],
    ['if/else', /^\s*if\b[\s\S]*^\s*else\s*$[\s\S]*end if/m],
    ['random', /\brandom\(/],
    ['ask agent', /^\s*ask agent\b/m],
    ['the number of cards', /\bthe number of cards\b/],
  ];

  it.each(forms)('the language reference shows %s', (_name, re) => {
    expect(allCode(REFERENCE)).toMatch(re);
  });

  it.each(forms.filter(([n]) => n !== 'get' && n !== 'the number of cards'))(
    'the README cheat sheet shows %s',
    (_name, re) => {
      expect(allCode(section(README, '### Cheat sheet'))).toMatch(re);
    },
  );

  it('the README says button scripts use on mouseUp ... end mouseUp', () => {
    const first = section(README, '## Write your first script');
    expect(first).toContain('`on mouseUp`');
    expect(first).toContain('`end mouseUp`');
    expect(first).toMatch(/author mode/i);
    expect(first).toContain('Script');
  });
});
