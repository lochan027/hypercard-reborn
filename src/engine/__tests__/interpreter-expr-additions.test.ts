import { describe, it, expect } from 'vitest';
import { evalExpr } from '../interpreter';
import type { Expr } from '../ast';

const base = { getField: () => '', getButton: () => '' };
const num = (value: number): Expr => ({ kind: 'NumberLit', value });
const rnd = (max: Expr): Expr => ({ kind: 'RandomExpr', max });
const count: Expr = { kind: 'CardCountExpr' };
const run = (e: Expr, env: Parameters<typeof evalExpr>[1] = base) => evalExpr(e, env, new Map());

describe('RandomExpr', () => {
  it('uses the injected source', () => {
    const calls: number[] = [];
    const r = run(rnd(num(6)), { ...base, random: (m) => (calls.push(m), 4) });
    expect(r).toEqual({ ok: true, value: '4' });
    expect(calls).toEqual([6]);
  });

  it('floors the argument before calling the source', () => {
    const calls: number[] = [];
    run(rnd(num(6.9)), { ...base, random: (m) => (calls.push(m), 1) });
    expect(calls).toEqual([6]);
  });

  it.each([
    [-5, '1'],
    [0, '1'],
    [NaN, '1'],
    [Infinity, '1'],
    [-Infinity, '1'],
    [99, '10'],
    [3.7, '3'],
  ])('clamps hostile source value %s to %s', (value, expected) => {
    expect(run(rnd(num(10)), { ...base, random: () => value })).toEqual({ ok: true, value: expected });
  });

  it('treats a non-number source result as 1', () => {
    const r = run(rnd(num(10)), { ...base, random: () => 'x' as unknown as number });
    expect(r).toEqual({ ok: true, value: '1' });
  });

  it('defaults to Math.random', () => {
    for (let i = 0; i < 50; i++) {
      const r = run(rnd(num(3)));
      expect(r.ok && ['1', '2', '3'].includes(r.value)).toBe(true);
    }
  });

  it('errors for random(0), negative, and non-numeric arguments', () => {
    for (const arg of [num(0), num(-3), num(0.5), { kind: 'StringLit', value: 'x' } as Expr]) {
      const r = run(rnd(arg));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.message).toBe('random needs a whole number of 1 or more');
    }
  });

  it('returns an error when the source throws', () => {
    const r = run(rnd(num(5)), {
      ...base,
      random: () => {
        throw new Error('boom');
      },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toBe('boom');
  });
});

describe('CardCountExpr', () => {
  it('returns the count as a decimal string', () => {
    expect(run(count, { ...base, getCardCount: () => 7 })).toEqual({ ok: true, value: '7' });
  });

  it('floors, and maps negative or non-finite counts to safe values', () => {
    expect(run(count, { ...base, getCardCount: () => 2.9 })).toEqual({ ok: true, value: '2' });
    expect(run(count, { ...base, getCardCount: () => -4 })).toEqual({ ok: true, value: '0' });
    expect(run(count, { ...base, getCardCount: () => NaN })).toEqual({ ok: true, value: '0' });
  });

  it('errors when getCardCount is missing', () => {
    const r = run(count);
    expect(r.ok).toBe(false);
  });

  it('errors when getCardCount throws', () => {
    const r = run(count, {
      ...base,
      getCardCount: () => {
        throw new Error('nope');
      },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toBe('nope');
  });
});
