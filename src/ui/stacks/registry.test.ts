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

  it('lists the expected ids in order (Requirements 1.1, 1.3)', () => {
    expect(stackRegistry.map((e) => e.id)).toEqual([
      'welcome',
      'flashcards',
      'story-adventure',
      'notes-summarizer',
      'learn-hypertalk',
    ]);
  });

  it('lists the expected names in order (Requirements 1.1, 1.3)', () => {
    expect(stackRegistry.map((e) => e.name)).toEqual([
      sampleStack.name,
      'Flashcards',
      'Story Adventure',
      'Notes Summarizer',
      'Learn HyperTalk',
    ]);
  });

  it('entry names equal their stack names', () => {
    for (const e of stackRegistry) {
      expect(e.name).toBe(e.stack.name);
    }
  });

  it('has unique entry names (Requirement 1.4)', () => {
    const names = stackRegistry.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('has unique stack ids (Requirement 7.3)', () => {
    const stackIds = stackRegistry.map((e) => e.stack.id);
    expect(new Set(stackIds).size).toBe(stackIds.length);
  });

  it('includes the sample stack as "welcome"', () => {
    const entry = stackRegistry.find((e) => e.id === 'welcome');
    expect(entry?.stack).toBe(sampleStack);
  });

  it('defaultStack is the sample stack', () => {
    expect(defaultStack).toBe(sampleStack);
  });
});
