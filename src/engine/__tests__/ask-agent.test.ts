import { describe, it, expect } from 'vitest';
import { tokenize } from '../tokenizer';
import { parse } from '../parser';
import { printStmt } from '../printer';
import type { AskStmt, Stmt } from '../ast';

function parseSource(src: string) {
  const tok = tokenize(src);
  if (!tok.ok) throw new Error(`Tokenize failed: ${tok.error.message}`);
  return parse(tok.value);
}

function firstStmt(src: string): Stmt {
  const result = parseSource(src);
  if (!result.ok) throw new Error(`Parse failed: ${result.error.message}`);
  return result.value[0].body[0];
}

const wrap = (body: string) => `on mouseUp\n${body}\nend mouseUp\n`;

describe('tokenizer: ask / agent keywords', () => {
  it.each(['ask', 'ASK', 'Ask', 'aSk'])('tokenizes "%s" as ASK', (word) => {
    const r = tokenize(word);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value[0].kind).toBe('ASK');
  });

  it.each(['agent', 'AGENT', 'Agent', 'aGeNt'])('tokenizes "%s" as AGENT', (word) => {
    const r = tokenize(word);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value[0].kind).toBe('AGENT');
  });

  it('tokenizes a mixed-case ask agent statement', () => {
    const r = tokenize('ASK Agent "hi" INTO x');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.map((t) => t.kind).slice(0, 5)).toEqual(['ASK', 'AGENT', 'STRING', 'INTO', 'IDENT']);
  });
});

describe('parser: ask agent containers', () => {
  it('parses into a variable', () => {
    const stmt = firstStmt(wrap('ask agent "hello" into answerVar')) as AskStmt;
    expect(stmt.kind).toBe('AskStmt');
    expect(stmt.expr).toEqual({ kind: 'StringLit', value: 'hello' });
    expect(stmt.container).toEqual({ kind: 'VarRef', name: 'answerVar' });
    expect(stmt.line).toBe(2);
  });

  it('parses into a field', () => {
    const stmt = firstStmt(wrap('ask agent "hello" into field "Out"')) as AskStmt;
    expect(stmt.container).toEqual({ kind: 'FieldRef', name: 'Out' });
  });

  it('parses into a button', () => {
    const stmt = firstStmt(wrap('ask agent "hello" into button "Go"')) as AskStmt;
    expect(stmt.container).toEqual({ kind: 'ButtonRef', name: 'Go' });
  });

  it('accepts a compound prompt expression', () => {
    const stmt = firstStmt(wrap('ask agent "a" & name into x')) as AskStmt;
    expect(stmt.expr.kind).toBe('BinOp');
  });

  it('parses keywords in any letter case', () => {
    const stmt = firstStmt(wrap('ASK AGENT "hi" INTO x')) as AskStmt;
    expect(stmt.kind).toBe('AskStmt');
    expect(stmt.container).toEqual({ kind: 'VarRef', name: 'x' });
  });

  it('records the source line of the statement', () => {
    const stmt = firstStmt('on mouseUp\nput 1 into a\nask agent "q" into a\nend mouseUp\n');
    // first stmt is the put; fetch the ask from the handler body
    const r = parseSource('on mouseUp\nput 1 into a\nask agent "q" into a\nend mouseUp\n');
    expect(stmt.kind).toBe('PutStmt');
    if (!r.ok) throw new Error('parse failed');
    expect((r.value[0].body[1] as AskStmt).line).toBe(3);
  });
});

describe('parser: ask agent errors', () => {
  it('errors when "agent" is missing, naming the line', () => {
    const r = parseSource(wrap('ask "hello" into x'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.line).toBe(2);
    expect(r.error.message).toContain("'agent'");
  });

  it('errors when "into" is missing, naming the line', () => {
    const r = parseSource(wrap('ask agent "hello" x'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.line).toBe(2);
    expect(r.error.message).toContain("'into'");
  });

  it('errors when "into" is missing at end of line', () => {
    const r = parseSource('on mouseUp\nput 1 into a\nask agent "hello"\nend mouseUp\n');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.line).toBe(3);
    expect(r.error.message).toContain("'into'");
  });

  it('errors when the container is missing, naming the line', () => {
    const r = parseSource('on mouseUp\nput 1 into a\nask agent "hello" into\nend mouseUp\n');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.line).toBe(3);
    expect(r.error.message).toMatch(/variable name/);
  });
});

describe('printer: ask agent', () => {
  it.each([
    ['ask agent "hello" into x', 'ask agent "hello" into x'],
    ['ASK AGENT "hello" INTO field "Out"', 'ask agent "hello" into field "Out"'],
    ['Ask Agent "hello" Into button "Go"', 'ask agent "hello" into button "Go"'],
  ])('prints %s', (src, expected) => {
    const stmt = firstStmt(wrap(src));
    expect(printStmt(stmt, 0)).toBe(expected);
  });

  it('indents by nesting depth', () => {
    const stmt = firstStmt(wrap('ask agent "q" into x'));
    expect(printStmt(stmt, 1)).toMatch(/^\s+ask agent "q" into x$/);
  });
});
