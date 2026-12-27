/** One verse record exactly as stored in public/data/kjv.json. */
export interface KjvVerseRecord {
  book_name: string;
  book: number;
  chapter: number;
  verse: number;
  text: string;
}

export interface KjvMetadata {
  name: string;
  shortname: string;
  module: string;
  year: string;
  copyright?: number | string;
  copyright_statement?: string;
}

/** Top-level shape of public/data/kjv.json. */
export interface KjvFile {
  metadata: KjvMetadata;
  verses: KjvVerseRecord[];
}

export interface BibleVerse {
  verse: number;
  text: string;
}

export interface BibleChapter {
  chapter: number;
  verses: BibleVerse[];
}

export interface BibleBook {
  bookNumber: number;
  name: string;
  testament: 'OT' | 'NT';
  chapters: BibleChapter[];
}

export interface BibleData {
  metadata: KjvMetadata;
  books: BibleBook[];
  verseCount: number;
}

export interface SearchHit {
  bookNumber: number;
  bookName: string;
  chapter: number;
  verse: number;
  text: string;
}
