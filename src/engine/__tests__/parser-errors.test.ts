import { describe, it, expect } from 'vitest';
import { tokenize } from '../tokenizer';
import { parse } from '../parser';

function parseSource(src: string) {
  const t = tokenize(src);
  if (!t.ok) throw new Error(`Tokenize failed: ${t.error.message}`);
  return parse(t.value);
}

function stmts(body: string) {
  const r = parseSource(`on h\n${body}\nend h\n`);
  if (!r.ok) throw new Error(`Parse failed: ${r.error.message}`);
  return r.value[0].body;
}

function failure(src: string) {
  const r = parseSource(src);
  if (r.ok) throw new Error(`Expected a parse error for: ${JSON.stringify(src)}`);
  return r.error;
}

describe('go forms (Requirement 1)', () => {
  const next = ['go next card', 'go to next card', 'go next', 'go to next', 'GO To NEXT Card'];
  const prev = ['go previous card', 'go to previous card', 'go previous', 'go to previous', 'Go PREVIOUS'];

  for (const src of next) {
    it(`parses "${src}" as go-to-next`, () => {
      expect(stmts(src).map((s) => s.kind)).toEqual(['GoToNextStmt']);
    });
  }
  for (const src of prev) {
    it(`parses "${src}" as go-to-previous`, () => {
      expect(stmts(src).map((s) => s.kind)).toEqual(['GoPrevStmt']);
    });
  }
  for (const src of ['go card 3', 'go to card 3', 'GO TO CARD 3']) {
    it(`parses "${src}" as go-to-card`, () => {
      const [s] = stmts(src);
      expect(s.kind).toBe('GoToCardStmt');
      if (s.kind === 'GoToCardStmt') expect(s.target).toEqual({ kind: 'NumberLit', value: 3 });
    });
  }
});

describe('go error messages (Requirement 2.3, 2.4)', () => {
  it('go nowhere', () => {
    const e = failure('on h\ngo nowhere\nend h\n');
    expect(e.message).toBe("I didn't understand 'nowhere'. After 'go', expect 'to', 'next', 'previous' or 'card'.");
    expect(e.line).toBe(2);
  });

  it('go to nowhere', () => {
    const e = failure('on h\ngo to nowhere\nend h\n');
    expect(e.message).toBe("I didn't understand 'nowhere'. After 'go to', expect 'next', 'previous' or 'card'.");
    expect(e.line).toBe(2);
  });
});

describe('parser error shape (Requirement 2.1, 2.2, 2.5, 2.6)', () => {
  it('reports the line of the offending token on a multi-line script', () => {
    const e = failure('on h\n  put 1 into x\n\n  put 2 into y\n  go sideways\nend h\n');
    expect(e.line).toBe(5);
  });

  it('says the line ended too soon at a NEWLINE', () => {
    const e = failure('on h\n  put 1 into\nend h\n');
    expect(e.message.startsWith('The line ended too soon.')).toBe(true);
    expect(e.message).toContain("After 'into'");
    expect(e.line).toBe(2);
  });

  it('says the script ended too soon at EOF', () => {
    const e = failure('on h\n  go');
    expect(e.message.startsWith('The script ended too soon.')).toBe(true);
    expect(e.line).toBe(2);
  });

  it('reports a missing end handler at the end of the script', () => {
    const e = failure('on h\n  get 1\n');
    expect(e.message).toBe("The script ended too soon. After 'on h', expect 'end h'.");
    expect(typeof e.line).toBe('number');
  });

  it('formats a mismatched end name', () => {
    const e = failure('on h\n  get 1\nend g\n');
    expect(e.message).toBe("I didn't understand 'g'. After 'end', expect 'h'.");
    expect(e.line).toBe(3);
  });

  it('lists statement words with commas and a final "or" (no comma before it)', () => {
    const e = failure('on h\n  frobnicate\nend h\n');
    expect(e.message).toMatch(
      /^I didn't understand 'frobnicate'\. After 'the previous line', expect 'put', 'get', 'if', 'repeat', 'go', 'answer', .*[^,] or '[a-z ]+'\.$/,
    );
  });

  it('formats a missing "into" and "then"', () => {
    expect(failure('on h\n  put 1 x\nend h\n').message).toBe(
      "I didn't understand 'x'. After 'put <value>', expect 'into'.",
    );
    expect(failure('on h\n  if 1 = 1\n  end if\nend h\n').message).toBe(
      "The line ended too soon. After 'if <condition>', expect 'then'.",
    );
  });

  it('never leaks token kind names', () => {
    const sources = [
      'on h\n  put\nend h',
      'on h\n  put 1 into\n',
      'on h\n  get (1\nend h',
      'put 1 into x',
      'on\n',
      'on h\n  go to\nend h',
      'on h\n  repeat 2\nend h',
      'on h\n  get field\nend h',
      'on h\n  get field 5\nend h',
    ];
    for (const src of sources) {
      const e = failure(src);
      expect(e.message).not.toMatch(/NEWLINE|IDENT|EOF|LPAREN|RPAREN|STRING|NUMBER/);
      expect(Number.isInteger(e.line)).toBe(true);
      expect(e.line as number).toBeGreaterThanOrEqual(1);
    }
  });
});
