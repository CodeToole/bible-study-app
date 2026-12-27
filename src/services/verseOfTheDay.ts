import { getBook, getPassageVerses, plainVerseText } from './bibleService';
import type { BibleData } from '../types/bible';

export interface VerseOfTheDayRef {
  bookNumber: number;
  chapter: number;
  startVerse: number;
  endVerse: number;
}

export interface VerseOfTheDay extends VerseOfTheDayRef {
  reference: string;
  /** Clean plain KJV text resolved from the loaded kjv.json. */
  text: string;
}

/**
 * Well-known passages used for the Verse of the Day. Only references live here;
 * the verse text is always read from kjv.json at runtime.
 */
export const VERSE_OF_THE_DAY_REFS: VerseOfTheDayRef[] = [
  { bookNumber: 19, chapter: 23, startVerse: 1, endVerse: 1 },
  { bookNumber: 20, chapter: 3, startVerse: 5, endVerse: 6 },
  { bookNumber: 23, chapter: 40, startVerse: 31, endVerse: 31 },
  { bookNumber: 43, chapter: 3, startVerse: 16, endVerse: 16 },
  { bookNumber: 45, chapter: 8, startVerse: 28, endVerse: 28 },
  { bookNumber: 50, chapter: 4, startVerse: 13, endVerse: 13 },
  { bookNumber: 6, chapter: 1, startVerse: 9, endVerse: 9 },
  { bookNumber: 19, chapter: 46, startVerse: 1, endVerse: 1 },
  { bookNumber: 24, chapter: 29, startVerse: 11, endVerse: 11 },
  { bookNumber: 19, chapter: 119, startVerse: 105, endVerse: 105 },
  { bookNumber: 23, chapter: 41, startVerse: 10, endVerse: 10 },
  { bookNumber: 40, chapter: 11, startVerse: 28, endVerse: 28 },
  { bookNumber: 45, chapter: 12, startVerse: 2, endVerse: 2 },
  { bookNumber: 48, chapter: 5, startVerse: 22, endVerse: 23 },
  { bookNumber: 49, chapter: 2, startVerse: 8, endVerse: 9 },
  { bookNumber: 58, chapter: 11, startVerse: 1, endVerse: 1 },
  { bookNumber: 19, chapter: 27, startVerse: 1, endVerse: 1 },
  { bookNumber: 19, chapter: 91, startVerse: 1, endVerse: 2 },
  { bookNumber: 20, chapter: 18, startVerse: 10, endVerse: 10 },
  { bookNumber: 23, chapter: 26, startVerse: 3, endVerse: 3 },
  { bookNumber: 25, chapter: 3, startVerse: 22, endVerse: 23 },
  { bookNumber: 33, chapter: 6, startVerse: 8, endVerse: 8 },
  { bookNumber: 40, chapter: 6, startVerse: 33, endVerse: 33 },
  { bookNumber: 43, chapter: 14, startVerse: 6, endVerse: 6 },
  { bookNumber: 46, chapter: 13, startVerse: 4, endVerse: 5 },
  { bookNumber: 47, chapter: 5, startVerse: 17, endVerse: 17 },
  { bookNumber: 50, chapter: 4, startVerse: 6, endVerse: 7 },
  { bookNumber: 51, chapter: 3, startVerse: 23, endVerse: 23 },
  { bookNumber: 55, chapter: 1, startVerse: 7, endVerse: 7 },
  { bookNumber: 60, chapter: 5, startVerse: 7, endVerse: 7 },
  { bookNumber: 62, chapter: 4, startVerse: 19, endVerse: 19 },
  { bookNumber: 4, chapter: 6, startVerse: 24, endVerse: 26 },
];

/** Day of the year (1–366) in local time. */
export function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getFullYear(), 0, 0);
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((today - start) / 86_400_000);
}

function formatVerseRef(bookName: string, ref: VerseOfTheDayRef): string {
  if (ref.startVerse === ref.endVerse) return `${bookName} ${ref.chapter}:${ref.startVerse}`;
  return `${bookName} ${ref.chapter}:${ref.startVerse}–${ref.endVerse}`;
}

/** Pick the day's passage deterministically and resolve its text from the loaded KJV data. */
export function getVerseOfTheDay(bible: BibleData, date = new Date()): VerseOfTheDay | null {
  const index = (dayOfYear(date) - 1) % VERSE_OF_THE_DAY_REFS.length;
  const ref = VERSE_OF_THE_DAY_REFS[index];
  const book = getBook(bible, ref.bookNumber);
  if (!book) return null;
  const verses = getPassageVerses(bible, ref.bookNumber, ref.chapter, ref.startVerse, ref.endVerse);
  if (verses.length === 0) return null;
  return {
    ...ref,
    reference: formatVerseRef(book.name, ref),
    text: verses.map((verse) => plainVerseText(verse.text)).join(' '),
  };
}
