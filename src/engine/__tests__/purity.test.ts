import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const engineDir = fileURLToPath(new URL('..', import.meta.url));
const FORBIDDEN = /^(react|react-dom|react\/.*|react-dom\/.*|@types\/react.*)$/;
const DOM_ONLY = /(^|\/)(ui|components)(\/|$)|\.(tsx|jsx|css)$/;

function listTs(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === 'fixtures' ? [] : listTs(p);
    return /\.tsx?$/.test(name) ? [p] : [];
  });
}

function specifiers(src: string): string[] {
  const re = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;
  return [...src.matchAll(re)].map((m) => m[1]);
}

describe('engine purity (Req 8.5)', () => {
  const files = listTs(engineDir);

  it('finds engine files', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('imports nothing from react, react-dom or UI/DOM-only modules', () => {
    const bad: string[] = [];
    for (const f of files) {
      for (const s of specifiers(readFileSync(f, 'utf8'))) {
        if (FORBIDDEN.test(s) || DOM_ONLY.test(s)) bad.push(`${f}: ${s}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('does not reference document or window globals in non-test sources', () => {
    const bad = files
      .filter((f) => !/\.test\.ts$/.test(f) && !f.includes('__tests__'))
      .filter((f) => /\b(document|window)\./.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
