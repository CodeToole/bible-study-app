import type {
  BibleBook,
  BibleChapter,
  BibleData,
  BibleVerse,
  KjvFile,
  KjvVerseRecord,
  SearchHit,
} from '../types/bible';

const KJV_URL = '/data/kjv.json';

let cache: Promise<BibleData> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isVerseRecord(value: unknown): value is KjvVerseRecord {
  if (!isRecord(value)) return false;
  return (
    typeof value.book_name === 'string' &&
    typeof value.book === 'number' &&
    typeof value.chapter === 'number' &&
    typeof value.verse === 'number' &&
    typeof value.text === 'string'
  );
}

/**
 * Parse the flat KJV file into books and chapters.
 * Schema: { metadata, verses: [{ book_name, book, chapter, verse, text }] }.
 * Verse text is kept exactly as stored.
 */
export function parseKjv(raw: unknown): BibleData {
  if (!isRecord(raw) || !Array.isArray(raw.verses)) {
    throw new Error('KJV data is not in the expected format (missing verses array).');
  }

  const file = raw as unknown as KjvFile;
  const books: BibleBook[] = [];
  const bookIndex = new Map<number, BibleBook>();

  for (const record of file.verses) {
    if (!isVerseRecord(record)) {
      throw new Error('KJV data contains a verse with an unexpected shape.');
    }

    let book = bookIndex.get(record.book);
    if (!book) {
      book = {
        bookNumber: record.book,
        name: record.book_name,
        testament: record.book <= 39 ? 'OT' : 'NT',
        chapters: [],
      };
      bookIndex.set(record.book, book);
      books.push(book);
    }

    let chapter: BibleChapter | undefined = book.chapters[record.chapter - 1];
    if (!chapter || chapter.chapter !== record.chapter) {
      chapter = book.chapters.find((item) => item.chapter === record.chapter);
    }
    if (!chapter) {
      chapter = { chapter: record.chapter, verses: [] };
      book.chapters.push(chapter);
    }

    const verse: BibleVerse = { verse: record.verse, text: record.text };
    chapter.verses.push(verse);
  }

  books.sort((a, b) => a.bookNumber - b.bookNumber);
  for (const book of books) {
    book.chapters.sort((a, b) => a.chapter - b.chapter);
    for (const chapter of book.chapters) {
      chapter.verses.sort((a, b) => a.verse - b.verse);
    }
  }

  return {
    metadata: file.metadata,
    books,
    verseCount: file.verses.length,
  };
}

export function loadBible(): Promise<BibleData> {
  if (!cache) {
    cache = fetch(KJV_URL)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Could not load the KJV text (${response.status}).`);
        }
        const raw: unknown = await response.json();
        return parseKjv(raw);
      })
      .catch((error: unknown) => {
        cache = null;
        throw error;
      });
  }
  return cache;
}

export function getBook(data: BibleData, bookNumber: number): BibleBook | undefined {
  return data.books.find((book) => book.bookNumber === bookNumber);
}

export function getChapter(
  data: BibleData,
  bookNumber: number,
  chapterNumber: number,
): BibleChapter | undefined {
  return getBook(data, bookNumber)?.chapters.find((chapter) => chapter.chapter === chapterNumber);
}

export function getVerseText(
  data: BibleData,
  bookNumber: number,
  chapterNumber: number,
  startVerse: number,
  endVerse: number,
): string {
  const chapter = getChapter(data, bookNumber, chapterNumber);
  if (!chapter) return '';
  const start = Math.min(startVerse, endVerse);
  const end = Math.max(startVerse, endVerse);
  return chapter.verses
    .filter((verse) => verse.verse >= start && verse.verse <= end)
    .map((verse) => `${verse.verse} ${verse.text}`)
    .join(' ');
}

export function getPassageVerses(
  data: BibleData,
  bookNumber: number,
  chapterNumber: number,
  startVerse: number,
  endVerse: number,
): BibleVerse[] {
  const chapter = getChapter(data, bookNumber, chapterNumber);
  if (!chapter) return [];
  const start = Math.min(startVerse, endVerse);
  const end = Math.max(startVerse, endVerse);
  return chapter.verses.filter((verse) => verse.verse >= start && verse.verse <= end);
}

export interface ChapterLocation {
  bookNumber: number;
  chapter: number;
}

export function adjacentChapter(
  data: BibleData,
  bookNumber: number,
  chapterNumber: number,
  direction: -1 | 1,
): ChapterLocation | null {
  const book = getBook(data, bookNumber);
  if (!book) return null;
  const nextChapter = chapterNumber + direction;
  if (book.chapters.some((chapter) => chapter.chapter === nextChapter)) {
    return { bookNumber, chapter: nextChapter };
  }
  const bookPosition = data.books.findIndex((item) => item.bookNumber === bookNumber);
  const neighbor = data.books[bookPosition + direction];
  if (!neighbor || neighbor.chapters.length === 0) return null;
  const chapter = direction === 1 ? neighbor.chapters[0] : neighbor.chapters[neighbor.chapters.length - 1];
  return { bookNumber: neighbor.bookNumber, chapter: chapter.chapter };
}

/**
 * Strip source markup so displayed scripture is plain KJV text.
 * Removes ¶ paragraph marks, [ ] around supplied words (keeping the words),
 * and ‹ › red-letter markers. The stored kjv.json text is unchanged.
 */
export function plainVerseText(text: string): string {
  return text
    .replace(/¶/g, '')
    .replace(/[‹›]/g, '')
    .replace(/[\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchBible(data: BibleData, query: string, limit = 40): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];

  const hits: SearchHit[] = [];
  for (const book of data.books) {
    for (const chapter of book.chapters) {
      for (const verse of chapter.verses) {
        if (plainVerseText(verse.text).toLowerCase().includes(needle)) {
          hits.push({
            bookNumber: book.bookNumber,
            bookName: book.name,
            chapter: chapter.chapter,
            verse: verse.verse,
            text: verse.text,
          });
          if (hits.length >= limit) return hits;
        }
      }
    }
  }
  return hits;
}

export interface VerseSegment {
  text: string;
  /** True when this run of text is Jesus' spoken words (inside ‹ › in the source). */
  red: boolean;
}

/**
 * Split stored KJV text into plain and red-letter runs for Study Mode rendering.
 * The concatenated segment text is identical to plainVerseText(text): ¶, [ ], and
 * ‹ › are removed, whitespace is collapsed, and the result is trimmed.
 * Red-letter markers in kjv.json are balanced within each verse, so each verse
 * can be split on its own.
 */
export function verseSegments(text: string): VerseSegment[] {
  // 1. Drop paragraph marks and supplied-word brackets, recording red-letter state per character.
  const chars: { ch: string; red: boolean }[] = [];
  let red = false;
  for (const ch of text) {
    if (ch === '‹') {
      red = true;
    } else if (ch === '›') {
      red = false;
    } else if (ch === '¶' || ch === '[' || ch === ']') {
      continue;
    } else {
      chars.push({ ch, red });
    }
  }

  // 2. Collapse whitespace runs to one space (keeping the state of the first whitespace
  //    character) and trim, mirroring plainVerseText.
  const collapsed: { ch: string; red: boolean }[] = [];
  let pendingSpace: { ch: string; red: boolean } | null = null;
  for (const item of chars) {
    if (/\s/.test(item.ch)) {
      if (collapsed.length > 0 && !pendingSpace) pendingSpace = { ch: ' ', red: item.red };
      continue;
    }
    if (pendingSpace) {
      collapsed.push(pendingSpace);
      pendingSpace = null;
    }
    collapsed.push(item);
  }

  // 3. Merge neighbouring characters with the same state into runs.
  const segments: VerseSegment[] = [];
  for (const item of collapsed) {
    const last = segments[segments.length - 1];
    if (last && last.red === item.red) last.text += item.ch;
    else segments.push({ text: item.ch, red: item.red });
  }
  return segments;
}
