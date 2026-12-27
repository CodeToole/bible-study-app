export interface LastRead {
  bookNumber: number;
  chapter: number;
}

const STORAGE_KEY = 'bible-study-last-read';

/** Shown on the dashboard before the reader has opened any chapter. */
export const DEFAULT_LAST_READ: LastRead = { bookNumber: 19, chapter: 23 };

/** Last chapter opened in Study Mode, or null if none has been saved on this device. */
export function readLastRead(): LastRead | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { bookNumber, chapter } = parsed as Record<string, unknown>;
    if (typeof bookNumber !== 'number' || typeof chapter !== 'number') return null;
    if (!Number.isInteger(bookNumber) || !Number.isInteger(chapter)) return null;
    if (bookNumber < 1 || bookNumber > 66 || chapter < 1) return null;
    return { bookNumber, chapter };
  } catch {
    return null;
  }
}

export function writeLastRead(value: LastRead) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode); the dashboard falls back to the default.
  }
}
