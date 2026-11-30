import { describe, it, expect } from 'vitest';
import { validateStack } from '../../engine/index';
import { sampleStack } from '../sample-stack';

describe('sampleStack', () => {
  it('passes validateStack', () => {
    const result = validateStack(sampleStack);
    expect(result.ok).toBe(true);
  });

  it('has at least two cards', () => {
    expect(sampleStack.cards.length).toBeGreaterThanOrEqual(2);
  });

  it('has at least one background', () => {
    expect(sampleStack.backgrounds.length).toBeGreaterThanOrEqual(1);
  });

  it('every card has at least one button and one field', () => {
    for (const card of sampleStack.cards) {
      expect(card.buttons.length).toBeGreaterThanOrEqual(1);
      expect(card.fields.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('currentCardIndex is valid', () => {
    expect(sampleStack.currentCardIndex).toBeGreaterThanOrEqual(0);
    expect(sampleStack.currentCardIndex).toBeLessThan(sampleStack.cards.length);
  });
});
