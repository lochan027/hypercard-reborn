/**
 * Feature: agent-buttons, Property 1: Ask-agent round-trip through parse and print.
 *
 * For all valid programs containing `AskStmt` nodes, parse -> print -> parse
 * yields an equivalent AST (line numbers excluded).
 *
 * **Validates: Requirements 1.7**
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { tokenize } from './tokenizer';
import { parse } from './parser';
import { printProgram } from './printer';
import type {
  Expr,
  Stmt,
  HandlerDecl,
  AskStmt,
  PutStmt,
  AnswerStmt,
  IfStmt,
  RepeatStmt,
  NumberLit,
  StringLit,
  VarRef,
  FieldRef,
  ButtonRef,
  BinOp,
  Container,
} from './ast';

const KEYWORDS = new Set([
  'on', 'end', 'put', 'into', 'get', 'if', 'then', 'else', 'repeat', 'times',
  'go', 'to', 'card', 'next', 'previous', 'answer', 'ask', 'agent', 'field',
  'button', 'it',
]);

const identArb: fc.Arbitrary<string> = fc
  .stringMatching(/^[a-z][a-z]{1,5}$/)
  .filter((s) => !KEYWORDS.has(s));

const leafExprArb: fc.Arbitrary<Expr> = fc.oneof(
  fc.integer({ min: 0, max: 999 }).map((value): NumberLit => ({ kind: 'NumberLit', value })),
  fc.stringMatching(/^[a-zA-Z0-9 ]{0,20}$/).map((value): StringLit => ({ kind: 'StringLit', value })),
  identArb.map((name): VarRef => ({ kind: 'VarRef', name })),
  identArb.map((name): FieldRef => ({ kind: 'FieldRef', name })),
  identArb.map((name): ButtonRef => ({ kind: 'ButtonRef', name })),
);

const exprArb: fc.Arbitrary<Expr> = fc.oneof(
  leafExprArb,
  fc
    .record({
      op: fc.constantFrom('+', '-', '*', '/', '&', '=', '<', '>') as fc.Arbitrary<BinOp['op']>,
      left: leafExprArb,
      right: leafExprArb,
    })
    .map(({ op, left, right }): BinOp => ({ kind: 'BinOp', op, left, right })),
);

const containerArb: fc.Arbitrary<Container> = fc.oneof(
  identArb.map((name): VarRef => ({ kind: 'VarRef', name })),
  identArb.map((name): FieldRef => ({ kind: 'FieldRef', name })),
  identArb.map((name): ButtonRef => ({ kind: 'ButtonRef', name })),
);

const askArb: fc.Arbitrary<AskStmt> = fc
  .record({ expr: exprArb, container: containerArb })
  .map(({ expr, container }): AskStmt => ({ kind: 'AskStmt', expr, container, line: 0 }));

const otherStmtArb: fc.Arbitrary<Stmt> = fc.oneof(
  fc
    .record({ expr: exprArb, container: containerArb })
    .map(({ expr, container }): PutStmt => ({ kind: 'PutStmt', expr, container, line: 0 })),
  exprArb.map((expr): AnswerStmt => ({ kind: 'AnswerStmt', expr, line: 0 })),
);

// Statements that may appear anywhere: ask, other, or compound with ask inside.
const stmtArb: fc.Arbitrary<Stmt> = fc.oneof(
  askArb,
  otherStmtArb,
  fc
    .record({
      cond: exprArb,
      then: fc.array(fc.oneof(askArb, otherStmtArb), { maxLength: 2 }),
      else_: fc.array(fc.oneof(askArb, otherStmtArb), { maxLength: 2 }),
    })
    .map(({ cond, then, else_ }): IfStmt => ({ kind: 'IfStmt', cond, then, else_, line: 0 })),
  fc
    .record({
      count: fc.integer({ min: 0, max: 3 }).map((value): NumberLit => ({ kind: 'NumberLit', value })),
      body: fc.array(fc.oneof(askArb, otherStmtArb), { maxLength: 2 }),
    })
    .map(({ count, body }): RepeatStmt => ({ kind: 'RepeatStmt', count, body, line: 0 })),
);

function containsAsk(stmts: Stmt[]): boolean {
  return stmts.some((s) => {
    if (s.kind === 'AskStmt') return true;
    if (s.kind === 'IfStmt') return containsAsk(s.then) || containsAsk(s.else_);
    if (s.kind === 'RepeatStmt') return containsAsk(s.body);
    return false;
  });
}

const handlerArb: fc.Arbitrary<HandlerDecl> = fc.record({
  kind: fc.constant('HandlerDecl' as const),
  name: identArb,
  body: fc.array(stmtArb, { minLength: 1, maxLength: 4 }),
  line: fc.constant(0),
});

const programArb: fc.Arbitrary<HandlerDecl[]> = fc
  .array(handlerArb, { minLength: 1, maxLength: 3 })
  .filter((hs) => hs.some((h) => containsAsk(h.body)));

function stripLines(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(stripLines);
  if (val !== null && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k !== 'line') out[k] = stripLines(v);
    }
    return out;
  }
  return val;
}

function parseSource(src: string): HandlerDecl[] {
  const tokens = tokenize(src);
  if (!tokens.ok) throw new Error(`tokenize failed: ${tokens.error.message}\n${src}`);
  const parsed = parse(tokens.value);
  if (!parsed.ok) throw new Error(`parse failed: ${parsed.error.message}\n${src}`);
  return parsed.value;
}

describe('Feature: agent-buttons, Property 1: ask-agent round-trip through parse and print', () => {
  it('parse -> print -> parse yields an equivalent AST', () => {
    fc.assert(
      fc.property(programArb, (generated) => {
        // Source text of a valid program (trailing newline required by the parser).
        const source = printProgram(generated) + '\n';
        const ast1 = parseSource(source);
        const printed = printProgram(ast1) + '\n';
        const ast2 = parseSource(printed);

        expect(stripLines(ast2)).toEqual(stripLines(ast1));
        expect(stripLines(ast1)).toEqual(stripLines(generated));
      }),
      { numRuns: 100 },
    );
  });

  it('round-trips a concrete ask agent statement', () => {
    const src = 'on mouseUp\n  ask agent "hello" into field "out"\nend mouseUp\n';
    const ast1 = parseSource(src);
    const ast2 = parseSource(printProgram(ast1) + '\n');
    expect(ast1[0].body[0].kind).toBe('AskStmt');
    expect(stripLines(ast2)).toEqual(stripLines(ast1));
  });
});
