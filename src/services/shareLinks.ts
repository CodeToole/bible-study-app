import type { BibleData } from '../types/bible';
import type { VerseSelection } from '../types/study';

/** Standard USFM / Paratext book codes, indexed by book number (1 = Genesis … 66 = Revelation). */
export const USFM_BOOK_CODES = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA',
  '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO',
  'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO',
  'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH',
  'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS',
  '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
] as const;

export const SHARE_PATH_PREFIX = '/bible/';

export function usfmCodeForBook(bookNumber: number): string | null {
  return USFM_BOOK_CODES[bookNumber - 1] ?? null;
}

export function bookNumberForUsfm(code: string): number | null {
  const index = (USFM_BOOK_CODES as readonly string[]).indexOf(code.toUpperCase());
  return index >= 0 ? index + 1 : null;
}

/** "PRO.27.17" or "PRO.27.17-19". */
export function shareReferenceCode(
  selection: Pick<VerseSelection, 'bookNumber' | 'chapter' | 'startVerse' | 'endVerse'>,
): string | null {
  const code = usfmCodeForBook(selection.bookNumber);
  if (!code) return null;
  const start = Math.min(selection.startVerse, selection.endVerse);
  const end = Math.max(selection.startVerse, selection.endVerse);
  return start === end
    ? `${code}.${selection.chapter}.${start}`
    : `${code}.${selection.chapter}.${start}-${end}`;
}

/** Full share URL on the current site, e.g. https://bible-study-app-74105.web.app/bible/PRO.27.17-19 */
export function buildShareUrl(
  selection: Pick<VerseSelection, 'bookNumber' | 'chapter' | 'startVerse' | 'endVerse'>,
  origin = window.location.origin,
): string | null {
  const ref = shareReferenceCode(selection);
  return ref ? `${origin}${SHARE_PATH_PREFIX}${ref}` : null;
}

export type ShareLinkResult =
  | { kind: 'none' }
  | { kind: 'invalid'; message: string }
  | { kind: 'ok'; bookNumber: number; chapter: number; startVerse: number; endVerse: number };

/** True when the path looks like a verse share link (/bible/...). */
export function isShareLinkPath(pathname: string): boolean {
  return /^\/bible(\/|$)/i.test(pathname);
}

/**
 * Parse /bible/PRO.27.17 or /bible/PRO.27.17-19 (case-insensitive, optional trailing slash).
 * Checks that the book, chapter, and verses exist in the loaded KJV.
 */
export function parseShareLink(pathname: string, bible: BibleData): ShareLinkResult {
  if (!isShareLinkPath(pathname)) return { kind: 'none' };
  let raw = pathname.replace(/^\/bible\/?/i, '').replace(/\/+$/, '');
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // Keep the raw text; it will fail the pattern below.
  }
  const match = raw.match(/^([1-3]?[A-Za-z]{2,3})\.(\d{1,3})\.(\d{1,3})(?:-(\d{1,3}))?$/);
  if (!match) {
    return { kind: 'invalid', message: 'That Bible link is not valid. Links look like /bible/PRO.27.17 or /bible/PRO.27.17-19.' };
  }
  const bookNumber = bookNumberForUsfm(match[1]);
  const book = bookNumber ? bible.books.find((item) => item.bookNumber === bookNumber) : undefined;
  if (!book) {
    return { kind: 'invalid', message: `That Bible link uses an unknown book code (${match[1].toUpperCase()}).` };
  }
  const chapterNumber = Number(match[2]);
  const chapter = book.chapters.find((item) => item.chapter === chapterNumber);
  if (!chapter) {
    return { kind: 'invalid', message: `${book.name} does not have a chapter ${chapterNumber}.` };
  }
  const lastVerse = chapter.verses[chapter.verses.length - 1]?.verse ?? 0;
  const startVerse = Number(match[3]);
  const endVerse = match[4] ? Number(match[4]) : startVerse;
  if (startVerse < 1 || startVerse > lastVerse || endVerse < 1 || endVerse > lastVerse) {
    return {
      kind: 'invalid',
      message: `${book.name} ${chapterNumber} does not have that verse. It has verses 1–${lastVerse}.`,
    };
  }
  return {
    kind: 'ok',
    bookNumber: book.bookNumber,
    chapter: chapterNumber,
    startVerse: Math.min(startVerse, endVerse),
    endVerse: Math.max(startVerse, endVerse),
  };
}
