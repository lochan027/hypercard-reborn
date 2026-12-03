import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, tokenize } from '../../engine/index';
import { stackRegistry } from './registry';

/** Walks a value and returns every string `script` property, keyed by path. */
function collectScripts(value: unknown, path: string, out: Record<string, string>): void {
  if (Array.isArray(value)) {
    value.forEach((v, i) => collectScripts(v, `${path}[${i}]`, out));
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'script' && typeof v === 'string') out[`${path}.${k}`] = v;
      else collectScripts(v, `${path}.${k}`, out);
    }
  }
}

type Snapshot = Record<string, { source: string; ast: unknown }>;

const snapshot = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../engine/__tests__/fixtures/builtin-stack-asts.json', import.meta.url)),
    'utf8',
  ),
) as Snapshot;

describe('built-in stack scripts keep their pre-change ASTs (Req 8.4)', () => {
  const current: Record<string, string> = {};
  // Only compare entries that the snapshot already covers (keys are `<id>.<path>`);
  // newer registry entries are not part of the pre-change snapshot.
  const snapshotKeys = Object.keys(snapshot);
  const snapshotted = stackRegistry.filter((e) => snapshotKeys.some((k) => k.startsWith(`${e.id}.`)));
  for (const entry of snapshotted) {
    const scripts: Record<string, string> = {};
    collectScripts(entry.stack, '', scripts);
    for (const [p, src] of Object.entries(scripts)) current[`${entry.id}${p}`] = src;
  }

  it('has the same set of script paths as the snapshot', () => {
    expect(Object.keys(current).sort()).toEqual(Object.keys(snapshot).sort());
  });

  it('has the same script sources as the snapshot', () => {
    for (const [p, src] of Object.entries(current)) expect(snapshot[p]?.source).toBe(src);
  });

  it.each(Object.keys(snapshot))('parses %s to the stored AST', (p) => {
    const toks = tokenize(snapshot[p].source);
    const result = toks.ok ? parse(toks.value) : toks;
    expect(JSON.parse(JSON.stringify(result))).toEqual(snapshot[p].ast);
  });
});
