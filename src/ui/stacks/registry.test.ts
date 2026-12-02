import { describe, it, expect } from 'vitest';
import { validateStack } from '../../engine/index';
import { stackRegistry, defaultStack } from './registry';
import { sampleStack } from '../sample-stack';

// Feature: stack-library, Property 3: Registry lists only valid stacks
// **Validates: Requirements 1.6, 1.7**
describe('stackRegistry (Property 3)', () => {
  it.each(stackRegistry.map((e) => [e.id, e] as const))(
    'entry "%s" passes validateStack',
    (_id, entry) => {
      expect(validateStack(entry.stack).ok).toBe(true);
    },
  );

  it('has unique entry ids', () => {
    const ids = stackRegistry.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('includes the sample stack as "welcome"', () => {
    const entry = stackRegistry.find((e) => e.id === 'welcome');
    expect(entry?.stack).toBe(sampleStack);
  });

  it('defaultStack is the sample stack', () => {
    expect(defaultStack).toBe(sampleStack);
  });
});
