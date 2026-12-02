import { describe, it, expect } from 'vitest';
import { tokenize } from '../tokenizer';
import { parse } from '../parser';
import type { Stmt, Expr } from '../ast';

function parseSource(src: string) {
  const t = tokenize(src);
  if (!t.ok) throw new Error('tokenize failed: ' + t.error.message);
  return parse(t.value);
}

function stmts(body: string): Stmt[] {
  const r = parseSource(`on t\n${body}\nend t`);
  if (!r.ok) throw new Error(r.error.message);
  return r.value[0].body;
}

function exprOf(src: string): Expr {
  const s = stmts(`put ${src} into x`)[0];
  if (s.kind !== 'PutStmt') throw new Error('not put');
  return s.expr;
}

function errorOf(body: string) {
  const r = parseSource(`on t\n${body}\nend t`);
  if (r.ok) throw new Error('expected a parse error');
  return r.error;
}

describe('wait', () => {
  it.each(['wait 2 seconds', 'WAIT 2 SECONDS', 'Wait 2 Seconds', 'wait 2 second', 'wAiT 2 SeCoNd'])(
    'parses %s',
    (src) => {
      const [s] = stmts(src);
      expect(s).toMatchObject({ kind: 'WaitStmt', seconds: { kind: 'NumberLit', value: 2 } });
    },
  );

  it('holds a general expression', () => {
    const [s] = stmts('wait n + 1 seconds');
    expect(s).toMatchObject({ kind: 'WaitStmt', seconds: { kind: 'BinOp', op: '+' } });
  });

  it('rejects a missing unit', () => {
    const e = errorOf('wait 2');
    expect(e.message).toBe("The line ended too soon. After 'wait <value>', expect 'seconds'.");
    expect(e.line).toBe(2);
  });

  it('rejects a wrong unit', () => {
    expect(errorOf('wait 2 ticks').message).toBe(
      "I didn't understand 'ticks'. After 'wait <value>', expect 'seconds'.",
    );
  });
});

describe('show / hide', () => {
  it.each([
    ['hide button "A"', false, 'ButtonRef'],
    ['HIDE BUTTON "A"', false, 'ButtonRef'],
    ['Hide Field "A"', false, 'FieldRef'],
    ['show button "A"', true, 'ButtonRef'],
    ['SHOW FIELD "A"', true, 'FieldRef'],
    ['sHoW fIeLd "A"', true, 'FieldRef'],
  ])('parses %s', (src, visible, refKind) => {
    const [s] = stmts(src);
    expect(s).toMatchObject({ kind: 'VisibilityStmt', visible, target: { kind: refKind, name: 'A' } });
  });

  it('rejects hide card "x"', () => {
    const e = errorOf('hide card "x"');
    expect(e.message).toBe("I didn't understand 'card'. After 'hide', expect 'button' or 'field'.");
    expect(e.line).toBe(2);
  });

  it('rejects a missing name', () => {
    expect(errorOf('show field').message).toBe(
      "The line ended too soon. After 'show field', expect a name in quotes.",
    );
  });
});

describe('random(', () => {
  it.each(['random(6)', 'RANDOM(6)', 'Random (6)'])('parses %s', (src) => {
    expect(exprOf(src)).toEqual({ kind: 'RandomExpr', max: { kind: 'NumberLit', value: 6 } });
  });

  it('works inside larger expressions', () => {
    expect(exprOf('1 + random(n)')).toMatchObject({
      kind: 'BinOp',
      right: { kind: 'RandomExpr', max: { kind: 'VarRef', name: 'n' } },
    });
  });

  it('remains usable as a variable name', () => {
    expect(exprOf('random')).toEqual({ kind: 'VarRef', name: 'random' });
    const [s] = stmts('put 1 into random');
    expect(s).toMatchObject({ kind: 'PutStmt', container: { kind: 'VarRef', name: 'random' } });
  });

  it('reports a missing close paren', () => {
    expect(errorOf('put random(3 into x').message).toBe(
      "I didn't understand 'into'. After 'random(', expect ')'.",
    );
  });
});

describe('the number of cards', () => {
  it.each(['the number of cards', 'THE NUMBER OF CARDS', 'The Number Of Cards'])('parses %s', (src) => {
    expect(exprOf(src)).toEqual({ kind: 'CardCountExpr' });
  });

  it('works in go to card', () => {
    const [s] = stmts('go to card the number of cards');
    expect(s).toMatchObject({ kind: 'GoToCardStmt', target: { kind: 'CardCountExpr' } });
  });

  it('keeps the, number, of, cards usable as variable names', () => {
    for (const w of ['the', 'number', 'of', 'cards']) {
      expect(exprOf(w)).toEqual({ kind: 'VarRef', name: w });
    }
    expect(exprOf('the + number')).toMatchObject({ kind: 'BinOp' });
  });

  it('rejects the number of cows', () => {
    const e = errorOf('put the number of cows into x');
    expect(e.message).toBe("I didn't understand 'cows'. After 'the number of', expect 'cards'.");
    expect(e.line).toBe(2);
  });

  it('rejects the number of at end of line', () => {
    expect(errorOf('put the number of').message).toBe(
      "The line ended too soon. After 'the number of', expect 'cards'.",
    );
  });
});

describe('statement-start message', () => {
  it('lists wait, show and hide', () => {
    const e = errorOf('banana');
    expect(e.message).toContain("'wait', 'show' or 'hide'");
  });
});
