import { getChapter, plainVerseText } from './bibleService';
import type { BibleBook, BibleData, BibleVerse } from '../types/bible';

export interface ParsedVerse {
  verse: number;
  /** Exact text from kjv.json. */
  text: string;
  /** Display text with brackets, pilcrows, and red-letter markers removed. */
  plainText: string;
}

export interface ParsedScriptureRef {
  rawMatch: string;
  bookNumber: number;
  bookName: string;
  chapter: number;
  verseNumbers: number[];
  wholeChapter: boolean;
  verses: ParsedVerse[];
  /** e.g. "Genesis 1:1–3", "Genesis 1:1, 3–5", or "Psalms 23" for a whole chapter. */
  referenceLabel: string;
  startVerse: number;
  endVerse: number;
}

interface AliasEntry {
  alias: string;
  bookName: string;
}

const EXTRA_ALIASES: Record<string, string[]> = {
  Genesis: ['Gen', 'Ge', 'Gn'],
  Exodus: ['Ex', 'Exo', 'Exod'],
  Leviticus: ['Lev', 'Le', 'Lv'],
  Numbers: ['Num', 'Nu', 'Nm'],
  Deuteronomy: ['Deut', 'Deu', 'Dt'],
  Joshua: ['Josh', 'Jos', 'Jsh'],
  Judges: ['Judg', 'Jdg', 'Jg'],
  Ruth: ['Ru', 'Rth'],
  '1 Samuel': ['1 Sam', '1Sam', '1 Sa', 'I Samuel', 'I Sam', '1st Samuel'],
  '2 Samuel': ['2 Sam', '2Sam', '2 Sa', 'II Samuel', 'II Sam', '2nd Samuel'],
  '1 Kings': ['1 Kgs', '1Kgs', '1 Ki', 'I Kings', 'I Kgs', '1st Kings'],
  '2 Kings': ['2 Kgs', '2Kgs', '2 Ki', 'II Kings', 'II Kgs', '2nd Kings'],
  '1 Chronicles': ['1 Chr', '1Chr', '1 Chron', 'I Chronicles', 'I Chr', '1st Chronicles'],
  '2 Chronicles': ['2 Chr', '2Chr', '2 Chron', 'II Chronicles', 'II Chr', '2nd Chronicles'],
  Ezra: ['Ezr'],
  Nehemiah: ['Neh', 'Ne'],
  Esther: ['Est', 'Esth'],
  Job: ['Job'],
  Psalms: ['Ps', 'Psa', 'Pss', 'Psalm'],
  Proverbs: ['Prov', 'Pro', 'Pr'],
  Ecclesiastes: ['Eccl', 'Ecc', 'Ec'],
  'Song of Solomon': ['Song', 'Songs', 'Song of Songs', 'SoS', 'Cant', 'Canticles'],
  Isaiah: ['Isa', 'Is'],
  Jeremiah: ['Jer', 'Je'],
  Lamentations: ['Lam', 'La'],
  Ezekiel: ['Ezek', 'Eze', 'Ezk'],
  Daniel: ['Dan', 'Da', 'Dn'],
  Hosea: ['Hos', 'Ho'],
  Joel: ['Joel', 'Joe'],
  Amos: ['Amos', 'Am'],
  Obadiah: ['Obad', 'Ob'],
  Jonah: ['Jonah', 'Jon'],
  Micah: ['Mic', 'Mi'],
  Nahum: ['Nah', 'Na'],
  Habakkuk: ['Hab', 'Hb'],
  Zephaniah: ['Zeph', 'Zep', 'Zp'],
  Haggai: ['Hag', 'Hg'],
  Zechariah: ['Zech', 'Zec', 'Zc'],
  Malachi: ['Mal', 'Ml'],
  Matthew: ['Matt', 'Mt'],
  Mark: ['Mk', 'Mr'],
  Luke: ['Lk', 'Lu'],
  John: ['Jn', 'Joh'],
  Acts: ['Ac'],
  Romans: ['Rom', 'Ro'],
  '1 Corinthians': ['1 Cor', '1Cor', '1 Co', 'I Corinthians', 'I Cor', '1st Corinthians'],
  '2 Corinthians': ['2 Cor', '2Cor', '2 Co', 'II Corinthians', 'II Cor', '2nd Corinthians'],
  Galatians: ['Gal', 'Ga'],
  Ephesians: ['Eph', 'Ephes'],
  Philippians: ['Phil', 'Php', 'Pp'],
  Colossians: ['Col'],
  '1 Thessalonians': ['1 Thess', '1Thess', '1 Thes', '1 Th', 'I Thessalonians', 'I Thess', '1st Thessalonians'],
  '2 Thessalonians': ['2 Thess', '2Thess', '2 Thes', '2 Th', 'II Thessalonians', 'II Thess', '2nd Thessalonians'],
  '1 Timothy': ['1 Tim', '1Tim', '1 Ti', 'I Timothy', 'I Tim', '1st Timothy'],
  '2 Timothy': ['2 Tim', '2Tim', '2 Ti', 'II Timothy', 'II Tim', '2nd Timothy'],
  Titus: ['Tit'],
  Philemon: ['Philem', 'Phlm', 'Phm'],
  Hebrews: ['Heb'],
  James: ['Jas', 'Jm'],
  '1 Peter': ['1 Pet', '1Pet', '1 Pe', '1 Pt', 'I Peter', 'I Pet', '1st Peter'],
  '2 Peter': ['2 Pet', '2Pet', '2 Pe', '2 Pt', 'II Peter', 'II Pet', '2nd Peter'],
  '1 John': ['1 Jn', '1Jn', '1 Jo', '1 Joh', 'I John', 'I Jn', '1st John'],
  '2 John': ['2 Jn', '2Jn', '2 Jo', '2 Joh', 'II John', 'II Jn', '2nd John'],
  '3 John': ['3 Jn', '3Jn', '3 Jo', '3 Joh', 'III John', 'III Jn', '3rd John'],
  Jude: ['Jud'],
  Revelation: ['Rev', 'Re', 'Rv'],
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function aliasPattern(alias: string): string {
  return escapeRegExp(alias).replace(/\s+/g, '\\s*');
}

function buildAliases(books: BibleBook[]): AliasEntry[] {
  const entries: AliasEntry[] = [];
  const seen = new Set<string>();
  for (const book of books) {
    const names = [book.name, ...(EXTRA_ALIASES[book.name] ?? [])];
    for (const alias of names) {
      const key = alias.toLowerCase().replace(/\s+/g, ' ');
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({ alias, bookName: book.name });
    }
  }
  entries.sort((a, b) => b.alias.length - a.alias.length);
  return entries;
}

/** Expand "1, 3-5" / "1–3" into ordered, de-duplicated verse numbers. */
export function parseVerseNumbers(verseSpec: string): number[] {
  const expanded: number[] = [];
  for (const segment of verseSpec.split(',')) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const range = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(trimmed);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      const step = start <= end ? 1 : -1;
      const span = Math.abs(end - start);
      if (span > 200) continue;
      for (let i = start; step > 0 ? i <= end : i >= end; i += step) expanded.push(i);
    } else if (/^\d+$/.test(trimmed)) {
      expanded.push(Number(trimmed));
    }
  }
  const seen = new Set<number>();
  const ordered: number[] = [];
  for (const verse of expanded) {
    if (seen.has(verse)) continue;
    seen.add(verse);
    ordered.push(verse);
  }
  return ordered;
}

function formatVerseSpec(verseNumbers: number[], rawSpec: string): string {
  const cleaned = rawSpec.trim().replace(/\s*[-–—]\s*/g, '–').replace(/\s*,\s*/g, ', ');
  if (cleaned) return cleaned;
  if (verseNumbers.length === 1) return String(verseNumbers[0]);
  return verseNumbers.join(', ');
}

function labelFor(bookName: string, chapter: number, verseNumbers: number[], rawSpec: string, wholeChapter: boolean): string {
  if (wholeChapter) return `${bookName} ${chapter}`;
  return `${bookName} ${chapter}:${formatVerseSpec(verseNumbers, rawSpec)}`;
}

function toParsedVerses(verses: BibleVerse[], numbers: number[]): ParsedVerse[] {
  const byNumber = new Map(verses.map((verse) => [verse.verse, verse]));
  const result: ParsedVerse[] = [];
  for (const number of numbers) {
    const verse = byNumber.get(number);
    if (!verse) continue;
    result.push({
      verse: verse.verse,
      text: verse.text,
      plainText: plainVerseText(verse.text),
    });
  }
  return result;
}

/**
 * Find scripture citations in free text and resolve them against the loaded KJV.
 * Case-insensitive. Supports full book names, common abbreviations (including a
 * trailing period), numbered books, single verses, ranges, en/em dashes,
 * comma lists, and whole chapters.
 */
export function parseScriptures(text: string, bible: BibleData): ParsedScriptureRef[] {
  if (!text.trim()) return [];
  const aliases = buildAliases(bible.books);
  if (aliases.length === 0) return [];

  const aliasGroup = aliases.map((entry) => aliasPattern(entry.alias)).join('|');
  const citation = new RegExp(
    String.raw`(?<![A-Za-z0-9])(${aliasGroup})\.?\s*(\d{1,3})(?:\s*[:.]\s*(\d{1,3}(?:\s*[-–—]\s*\d{1,3})?(?:\s*,\s*\d{1,3}(?:\s*[-–—]\s*\d{1,3})?)*))?`,
    'gi',
  );

  const bookByName = new Map(bible.books.map((book) => [book.name, book]));
  const aliasLookup = new Map(aliases.map((entry) => [entry.alias.toLowerCase().replace(/\s+/g, ''), entry.bookName]));

  const results: ParsedScriptureRef[] = [];
  const seen = new Set<string>();

  for (const match of text.matchAll(citation)) {
    const rawBook = (match[1] ?? '').trim();
    const chapter = Number(match[2]);
    const rawSpec = match[3];
    if (!Number.isFinite(chapter) || chapter < 1) continue;

    const bookName = aliasLookup.get(rawBook.toLowerCase().replace(/\s+/g, ''));
    if (!bookName) continue;

    // "1 John" must not also resolve as the Gospel of John.
    const numberedBook = /^[1-3]\s/.test(bookName) || bookName.startsWith('1 ') || bookName.startsWith('2 ') || bookName.startsWith('3 ');
    if (!numberedBook && match.index !== undefined) {
      const before = text.slice(0, match.index);
      if (/(?:^|[^A-Za-z0-9])(?:[1-3]|III|II|I)\s*$/i.test(before)) continue;
    }
    const book = bookByName.get(bookName);
    if (!book) continue;
    const chapterData = getChapter(bible, book.bookNumber, chapter);
    if (!chapterData) continue;

    const wholeChapter = rawSpec === undefined;
    const verseNumbers = wholeChapter
      ? chapterData.verses.map((verse) => verse.verse)
      : parseVerseNumbers(rawSpec);
    if (verseNumbers.length === 0) continue;

    const verses = toParsedVerses(chapterData.verses, verseNumbers);
    if (verses.length === 0) continue;

    const dedupeKey = `${book.bookNumber}:${chapter}:${verses.map((verse) => verse.verse).join(',')}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      rawMatch: match[0],
      bookNumber: book.bookNumber,
      bookName: book.name,
      chapter,
      verseNumbers: verses.map((verse) => verse.verse),
      wholeChapter,
      verses,
      referenceLabel: labelFor(book.name, chapter, verses.map((verse) => verse.verse), rawSpec ?? '', wholeChapter),
      startVerse: Math.min(...verses.map((verse) => verse.verse)),
      endVerse: Math.max(...verses.map((verse) => verse.verse)),
    });
  }

  return results;
}

export function formatStudyExport(title: string, commentary: string, passages: ParsedScriptureRef[]): string {
  const lines: string[] = [];
  const heading = title.trim() || 'Bible Study Notes';
  lines.push('========================================');
  lines.push(heading.toUpperCase());
  lines.push('========================================');
  lines.push('');
  if (commentary.trim()) {
    lines.push('STUDY COMMENTARY & NOTES:');
    lines.push('----------------------------------------');
    lines.push(commentary.trim());
    lines.push('');
  }
  if (passages.length > 0) {
    lines.push('SCRIPTURE READINGS (KING JAMES VERSION):');
    lines.push('----------------------------------------');
    lines.push('');
    for (const passage of passages) {
      lines.push(`--- ${passage.referenceLabel.toUpperCase()} ---`);
      for (const verse of passage.verses) {
        lines.push(`${verse.verse}. ${verse.plainText}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n').trim();
}
