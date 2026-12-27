import type { VerseSelection } from '../types/study';

/** "Genesis 1:1" or "Genesis 1:1–17". Uses an en dash for ranges. */
export function formatReference(
  selection: Pick<VerseSelection, 'bookName' | 'chapter' | 'startVerse' | 'endVerse'>,
): string {
  const start = Math.min(selection.startVerse, selection.endVerse);
  const end = Math.max(selection.startVerse, selection.endVerse);
  if (start === end) {
    return `${selection.bookName} ${selection.chapter}:${start}`;
  }
  return `${selection.bookName} ${selection.chapter}:${start}–${end}`;
}

export function normalizeRange(startVerse: number, endVerse: number): { startVerse: number; endVerse: number } {
  return {
    startVerse: Math.min(startVerse, endVerse),
    endVerse: Math.max(startVerse, endVerse),
  };
}
