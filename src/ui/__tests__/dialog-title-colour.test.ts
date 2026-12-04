import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../library-dialogs.css', import.meta.url)), 'utf8');
const titleRule = /\.hc-dialog__title\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';

describe('library dialog title', () => {
  // index.css styles every h2 with --text-h, which is light grey in dark mode.
  it('sets its own black text colour and pixel font instead of inheriting the global h2 style', () => {
    expect(titleRule).toMatch(/color:\s*var\(--hc-black\)/);
    expect(titleRule).toMatch(/font-family:\s*var\(--hc-font\)/);
  });
});
