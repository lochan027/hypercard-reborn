import { describe, it, expect, vi } from 'vitest';
import { interpretAsync } from '../interpreter';
import type { AsyncEnvironment, AgentHook } from '../interpreter';
import type { HandlerDecl, Stmt, Expr, Container } from '../ast';

function makeEnv(askAgent?: AgentHook, persona = ''): AsyncEnvironment {
  return {
    getField: vi.fn().mockReturnValue(''),
    setField: vi.fn(),
    getButton: vi.fn().mockReturnValue(''),
    setButton: vi.fn(),
    goToCard: vi.fn(),
    goToNext: vi.fn(),
    goToPrev: vi.fn(),
    showDialog: vi.fn(),
    askAgent,
    persona,
  };
}

const str = (value: string): Expr => ({ kind: 'StringLit', value });
const v = (name: string): Expr => ({ kind: 'VarRef', name });
const field = (name: string): Container => ({ kind: 'FieldRef', name });

function ask(prompt: Expr, container: Container, line: number): Stmt {
  return { kind: 'AskStmt', expr: prompt, container, line };
}
function answer(expr: Expr, line: number): Stmt {
  return { kind: 'AnswerStmt', expr, line };
}
function handler(body: Stmt[]): HandlerDecl[] {
  return [{ kind: 'HandlerDecl', name: 'mouseUp', body, line: 1 }];
}

describe('interpretAsync ask agent', () => {
  it('stores the answer and continues with the next statement', async () => {
    const hook = vi.fn<AgentHook>().mockResolvedValue({ ok: true, text: 'hi there' });
    const env = makeEnv(hook, 'pirate');
    const r = await interpretAsync(
      handler([ask(str('hello'), field('Out'), 2), answer(v('x'), 3), ask(str('again'), { kind: 'VarRef', name: 'x' }, 4), answer(v('x'), 5)]),
      'mouseUp',
      env,
    );
    expect(r).toEqual({ kind: 'ok' });
    expect(hook).toHaveBeenCalledWith('hello', 'pirate');
    expect(env.setField).toHaveBeenCalledWith('Out', 'hi there');
    expect(env.showDialog).toHaveBeenNthCalledWith(2, 'hi there');
  });

  it('returns an error for an empty prompt without calling the hook', async () => {
    const hook = vi.fn<AgentHook>().mockResolvedValue({ ok: true, text: 'x' });
    const env = makeEnv(hook);
    const r = await interpretAsync(handler([ask(str('   '), field('Out'), 7)]), 'mouseUp', env);
    expect(r.kind).toBe('error');
    if (r.kind === 'error') expect(r.error.line).toBe(7);
    expect(hook).not.toHaveBeenCalled();
    expect(env.setField).not.toHaveBeenCalled();
  });

  it('returns an unavailable error when no hook is supplied', async () => {
    const r = await interpretAsync(handler([ask(str('hi'), field('Out'), 4)]), 'mouseUp', makeEnv());
    expect(r.kind).toBe('error');
    if (r.kind === 'error') {
      expect(r.error.message).toMatch(/unavailable/i);
      expect(r.error.line).toBe(4);
    }
  });

  it('stops with the hook message and ask line when the hook resolves with an error', async () => {
    const hook: AgentHook = async () => ({ ok: false, message: 'Rate limited' });
    const env = makeEnv(hook);
    const r = await interpretAsync(handler([ask(str('hi'), field('Out'), 5), answer(str('after'), 6)]), 'mouseUp', env);
    expect(r).toEqual({ kind: 'error', error: { message: 'Rate limited', line: 5 } });
    expect(env.showDialog).not.toHaveBeenCalled();
    expect(env.setField).not.toHaveBeenCalled();
  });

  it('returns an error with the ask line when the hook rejects', async () => {
    const hook: AgentHook = () => Promise.reject(new Error('boom'));
    const r = await interpretAsync(handler([answer(str('a'), 2), ask(str('hi'), field('Out'), 8)]), 'mouseUp', makeEnv(hook));
    expect(r).toEqual({ kind: 'error', error: { message: 'boom', line: 8 } });
  });

  it('uses a fallback message when the hook rejects with a non-error value', async () => {
    const hook: AgentHook = () => Promise.reject(undefined);
    const r = await interpretAsync(handler([ask(str('hi'), field('Out'), 3)]), 'mouseUp', makeEnv(hook));
    expect(r.kind).toBe('error');
    if (r.kind === 'error') {
      expect(r.error.message.length).toBeGreaterThan(0);
      expect(r.error.line).toBe(3);
    }
  });

  it('returns an error with the ask line when the hook throws synchronously', async () => {
    const hook: AgentHook = () => {
      throw new Error('sync fail');
    };
    const r = await interpretAsync(handler([ask(str('hi'), field('Out'), 9)]), 'mouseUp', makeEnv(hook));
    expect(r).toEqual({ kind: 'error', error: { message: 'sync fail', line: 9 } });
  });

  it('counts each ask statement as one step toward the step limit', async () => {
    const hook: AgentHook = async () => ({ ok: true, text: 'a' });
    const body = [ask(str('1'), field('F'), 2), ask(str('2'), field('F'), 3), ask(str('3'), field('F'), 4)];

    const exact = await interpretAsync(handler(body), 'mouseUp', makeEnv(hook), 3);
    expect(exact).toEqual({ kind: 'ok' });

    const env = makeEnv(hook);
    const over = await interpretAsync(handler(body), 'mouseUp', env, 2);
    expect(over.kind).toBe('stepLimitExceeded');
    if (over.kind === 'stepLimitExceeded') expect(over.error.line).toBe(4);
    expect(env.setField).toHaveBeenCalledTimes(2);
  });
});
