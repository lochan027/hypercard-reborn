import type { Stack } from '../../engine/index';
import { sampleStack } from '../sample-stack';
import { flashcardsStack } from './flashcards';
import { storyAdventureStack } from './story-adventure';
import { notesSummarizerStack } from './notes-summarizer';
import { learnHyperTalkStack } from './learn-hypertalk';

export interface StackEntry {
  id: string;
  name: string;
  stack: Stack;
}

/** The only place built-in stacks are listed. */
export const stackRegistry: readonly StackEntry[] = [
  { id: 'welcome', name: sampleStack.name, stack: sampleStack },
  { id: 'flashcards', name: flashcardsStack.name, stack: flashcardsStack },
  { id: 'story-adventure', name: storyAdventureStack.name, stack: storyAdventureStack },
  { id: 'notes-summarizer', name: notesSummarizerStack.name, stack: notesSummarizerStack },
  { id: 'learn-hypertalk', name: learnHyperTalkStack.name, stack: learnHyperTalkStack },
];

export const defaultStack: Stack = sampleStack;
