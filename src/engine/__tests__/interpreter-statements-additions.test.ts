import { describe, it, expect, vi } from 'vitest';
import { interpret, interpretAsync } from '../interpreter';
import type { AsyncEnvironment } from '../interpreter';
import type { HandlerDecl, Stmt, Expr } from '../ast';

function makeEnv(extra: Partial<AsyncEnvironment> = {}): AsyncEnvironment {
  return {
    getField: vi.fn().mockReturnValue(''),
    setField: vi.fn(),
    getButton: vi.fn().mockReturnValue(''),
    setButton: vi.fn(),
    goToCard: vi.fn(),
    goToNext: vi.fn(),
    goToPrev: vi.fn(),
    showDialog: vi.fn(),
    persona: '',
    ...extra,
  };
}

const num = (value: number): Expr => ({ kind: 'NumberLit', value });
const str = (value: string): Expr => ({ kind: 'StringLit', value });
const wait = (seconds: Expr, line: number): Stmt => ({ kind: 'WaitStmt', seconds, line });
const vis = (visible: boolean, kind: 'ButtonRef' | 'FieldRef', name: string, line: number): Stmt => ({
  kind: 'VisibilityStmt',
  visible,
  target: { kind, name },
  line,
});
const handler = (body: Stmt[]): HandlerDecl[] => [{ kind: 'HandlerDecl', name: 'mouseUp', body, line: 1 }];

async function sleepsFor(seconds: Expr): Promise<number[]> {
  const sleep = vi.fn().mockResolvedValue(undefined);
  const r = await interpretAsync(handler([wait(seconds, 2)]), 'mouseUp', makeEnv({ sleep }));
  expect(r).toEqual({ kind: 'ok' });
  return sleep.mock.calls.map((c) => c[0] as number);
}

describe('wait', () => {
  it('clamps above 10 seconds', async () => expect(await sleepsFor(num(30))).toEqual([10000]));
  it('clamps negatives to 0', async () =>
    expect(await sleepsFor({ kind: 'BinOp', op: '-', left: num(0), right: num(2) })).toEqual([0]));
  it('allows fractions', async () => expect(await sleepsFor(num(0.5))).toEqual([500]));

  it('errors on a non-number', async () => {
    const sleep = vi.fn();
    const r = await interpretAsync(handler([wait(str('abc'), 4)]), 'mouseUp', makeEnv({ sleep }));
    expect(r.kind).toBe('error');
    if (r.kind === 'error') expect(r.error.line).toBe(4);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('costs one step each', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const body = [wait(num(1), 2), wait(num(1), 3)];
    expect((await interpretAsync(handler(body), 'mouseUp', makeEnv({ sleep }), 2)).kind).toBe('ok');
    expect((await interpretAsync(handler(body), 'mouseUp', makeEnv({ sleep }), 1)).kind).toBe('stepLimitExceeded');
  });

  it('reports a rejecting sleep with the line number', async () => {
    const sleep = vi.fn().mockRejectedValue(new Error('boom'));
    const r = await interpretAsync(handler([wait(num(1), 7)]), 'mouseUp', makeEnv({ sleep }));
    expect(r).toEqual({ kind: 'error', error: { message: 'boom', line: 7 } });
  });

  it('reports a synchronously throwing sleep with the line number', async () => {
    const sleep = vi.fn(() => {
      throw new Error('bad');
    });
    const r = await interpretAsync(handler([wait(num(1), 7)]), 'mouseUp', makeEnv({ sleep }));
    expect(r).toEqual({ kind: 'error', error: { message: 'bad', line: 7 } });
  });

  it('uses a setTimeout sleep by default', async () => {
    vi.useFakeTimers();
    try {
      let done = false;
      const p = interpretAsync(handler([wait(num(2), 2)]), 'mouseUp', makeEnv()).then((r) => {
        done = true;
        return r;
      });
      await vi.advanceTimersByTimeAsync(1999);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await p).toEqual({ kind: 'ok' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('errors in the sync interpreter', () => {
    const r = interpret(handler([wait(num(1), 3)]), 'mouseUp', makeEnv());
    expect(r).toEqual({ kind: 'error', error: { message: 'wait requires the async interpreter', line: 3 } });
  });
});

describe('show / hide', () => {
  it.each([
    [false, 'ButtonRef', 'button'],
    [true, 'FieldRef', 'field'],
  ] as const)('calls setVisible (visible=%s, %s)', async (visible, refKind, kind) => {
    const body = [vis(visible, refKind, 'X', 2)];
    const setVisible = vi.fn();
    expect(interpret(handler(body), 'mouseUp', makeEnv({ setVisible }))).toEqual({ kind: 'ok' });
    expect(await interpretAsync(handler(body), 'mouseUp', makeEnv({ setVisible }))).toEqual({ kind: 'ok' });
    expect(setVisible).toHaveBeenCalledTimes(2);
    expect(setVisible).toHaveBeenCalledWith(kind, 'X', visible);
  });

  it('errors when setVisible is missing (both interpreters)', async () => {
    const body = [vis(false, 'ButtonRef', 'X', 5)];
    const a = interpret(handler(body), 'mouseUp', makeEnv());
    const b = await interpretAsync(handler(body), 'mouseUp', makeEnv());
    for (const r of [a, b]) {
      expect(r.kind).toBe('error');
      if (r.kind === 'error') expect(r.error.line).toBe(5);
    }
  });

  it('reports a throwing setVisible with the line number', async () => {
    const setVisible = vi.fn(() => {
      throw new Error('nope');
    });
    const body = [vis(true, 'FieldRef', 'X', 6)];
    const expected = { kind: 'error', error: { message: 'nope', line: 6 } };
    expect(interpret(handler(body), 'mouseUp', makeEnv({ setVisible }))).toEqual(expected);
    expect(await interpretAsync(handler(body), 'mouseUp', makeEnv({ setVisible }))).toEqual(expected);
  });
});

describe('expression errors inside statements carry the statement line', () => {
  const rnd: Expr = { kind: 'RandomExpr', max: num(5) };
  const count: Expr = { kind: 'CardCountExpr' };
  const throwing = (m: string) => () => {
    throw new Error(m);
  };
  const stmts = (e: Expr, line: number): Stmt[] => [
    { kind: 'PutStmt', expr: e, container: { kind: 'VarRef', name: 'x' }, line },
    { kind: 'GetStmt', expr: e, line },
    { kind: 'AnswerStmt', expr: e, line },
    { kind: 'GoToCardStmt', target: e, line },
    { kind: 'RepeatStmt', count: e, body: [], line },
    { kind: 'IfStmt', cond: e, then: [], else_: [], line },
    { kind: 'WaitStmt', seconds: e, line },
  ];

  it.each([
    ['random', rnd, { random: throwing('r') }],
    ['getCardCount', count, { getCardCount: throwing('c') }],
  ] as const)('%s hook failure -> line 4 (sync and async)', async (_n, expr, hooks) => {
    for (const stmt of stmts(expr, 4)) {
      if (stmt.kind === 'WaitStmt') {
        const r = await interpretAsync(handler([stmt]), 'mouseUp', makeEnv(hooks));
        expect(r.kind === 'error' && r.error.line).toBe(4);
        continue;
      }
      const s = interpret(handler([stmt]), 'mouseUp', makeEnv(hooks));
      const a = await interpretAsync(handler([stmt]), 'mouseUp', makeEnv(hooks));
      expect(s.kind === 'error' && s.error.line, stmt.kind).toBe(4);
      expect(a.kind === 'error' && a.error.line, stmt.kind).toBe(4);
    }
  });

  it('ask agent prompt error carries the line', async () => {
    const stmt: Stmt = { kind: 'AskStmt', expr: rnd, container: { kind: 'VarRef', name: 'x' }, line: 9 };
    const r = await interpretAsync(handler([stmt]), 'mouseUp', makeEnv({ random: throwing('r') }));
    expect(r.kind === 'error' && r.error.line).toBe(9);
  });

  it('keeps an existing non-null line unchanged', () => {
    const e: Expr = { kind: 'BinOp', op: '/', left: num(1), right: num(0) };
    const r = interpret(handler([{ kind: 'GetStmt', expr: e, line: 3 }]), 'mouseUp', makeEnv());
    expect(r.kind === 'error' && r.error.line).toBe(3);
  });
});
