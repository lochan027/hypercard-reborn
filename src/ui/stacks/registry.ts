import type { Stack } from '../../engine/index';
import { sampleStack } from '../sample-stack';

export interface StackEntry {
  id: string;
  name: string;
  stack: Stack;
}

/** The only place built-in stacks are listed. */
export const stackRegistry: readonly StackEntry[] = [
  { id: 'welcome', name: sampleStack.name, stack: sampleStack },
];

export const defaultStack: Stack = sampleStack;
