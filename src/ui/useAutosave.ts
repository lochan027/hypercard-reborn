import { useEffect } from 'react';
import type { Stack } from '../engine/stack-types';
import { saveToStorage } from './stack-storage';

/**
 * Debounced autosave. When enabled, writes the stack to storage after
 * `delayMs` without further changes. Pending writes are cancelled on
 * change, disable or unmount. Failures are silent.
 */
export function useAutosave(stack: Stack, enabled: boolean, delayMs = 500): void {
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => {
      saveToStorage(stack);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [stack, enabled, delayMs]);
}
