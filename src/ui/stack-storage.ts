import { saveStack, loadStack } from '../engine/stack-serialise';
import type { Stack } from '../engine/stack-types';

export const STORAGE_KEY = 'hypercard-reborn:stack';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Writes the stack under STORAGE_KEY. Returns false on any failure. Never throws. */
export function saveToStorage(stack: Stack, storage?: StorageLike): boolean {
  try {
    const target = storage ?? globalThis.localStorage;
    target.setItem(STORAGE_KEY, saveStack(stack));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the saved stack. Returns null when missing, unreadable, or invalid.
 * Corrupt or invalid entries are removed. Never throws.
 */
export function loadFromStorage(storage?: StorageLike): Stack | null {
  try {
    const target = storage ?? globalThis.localStorage;
    const raw = target.getItem(STORAGE_KEY);
    if (raw === null || raw === undefined) return null;
    const result = loadStack(raw);
    if (result.ok) return result.value;
    try {
      target.removeItem(STORAGE_KEY);
    } catch {
      // ignore removal failure
    }
    return null;
  } catch {
    return null;
  }
}

/** Removes the saved stack. Never throws. */
export function clearStorage(storage?: StorageLike): void {
  try {
    const target = storage ?? globalThis.localStorage;
    target.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
