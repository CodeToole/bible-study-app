import { getBook, getPassageVerses } from './bibleService';
import { formatReference } from './reference';
import type { BibleData } from '../types/bible';
import type { Slide } from '../types/teach';

export type QuickTemplateId = 'scripture-only' | 'scripture-background' | 'full-service';

export interface QuickTemplate {
  id: QuickTemplateId;
  name: string;
  description: string;
  scheduleTitle: string;
}

export const QUICK_TEMPLATES: QuickTemplate[] = [
  {
    id: 'scripture-only',
    name: 'Scripture Only',
    description: 'Psalm 23:1–3 and Psalm 23:4–6',
    scheduleTitle: 'Scripture Only',
  },
  {
    id: 'scripture-background',
    name: 'Scripture + Background',
    description: 'Welcome, John 3:16–17, and a background note',
    scheduleTitle: 'Scripture + Background',
  },
  {
    id: 'full-service',
    name: 'Full Service with Media',
    description: 'Welcome, Psalm 100, media slot, Romans 8, notes, benediction',
    scheduleTitle: 'Full Service',
  },
];

/** Placeholder address for the media slot; the teacher edits it to their own video or website. */
export const MEDIA_PLACEHOLDER_URL = 'https://www.youtube.com/';

function scriptureSlide(
  bible: BibleData,
  bookName: string,
  chapter: number,
  startVerse: number,
  endVerse: number,
): Slide | null {
  const book = bible.books.find((item) => item.name === bookName);
  if (!book) return null;
  const verses = getPassageVerses(bible, book.bookNumber, chapter, startVerse, endVerse);
  if (verses.length === 0) return null;
  const first = verses[0].verse;
  const last = verses[verses.length - 1].verse;
  return {
    id: crypto.randomUUID(),
    type: 'scripture',
    bookNumber: book.bookNumber,
    bookName: getBook(bible, book.bookNumber)?.name ?? book.name,
    chapter,
    startVerse: first,
    endVerse: last,
    reference: formatReference({ bookName: book.name, chapter, startVerse: first, endVerse: last }),
    // Same storage format as slides added by hand: exact kjv.json text, cleaned only when displayed.
    text: verses.map((verse) => `${verse.verse} ${verse.text}`).join(' '),
    speakerNotes: '',
  };
}

function noteSlide(title: string, subtitle: string, body: string): Slide {
  return { id: crypto.randomUUID(), type: 'note', title, subtitle, body, speakerNotes: '' };
}

function mediaSlot(): Slide {
  return {
    id: crypto.randomUUID(),
    type: 'media',
    title: 'Video or website (edit this slide)',
    url: MEDIA_PLACEHOLDER_URL,
    speakerNotes: 'Edit this slide and paste the YouTube or website address you want to show.',
  };
}

/** Build the starter slides for a Quick Template. Every scripture slide is pulled from the loaded kjv.json. */
export function buildTemplateSlides(id: QuickTemplateId, bible: BibleData): Slide[] {
  const slides: (Slide | null)[] = [];
  if (id === 'scripture-only') {
    slides.push(scriptureSlide(bible, 'Psalms', 23, 1, 3), scriptureSlide(bible, 'Psalms', 23, 4, 6));
  } else if (id === 'scripture-background') {
    slides.push(
      noteSlide('Welcome', 'Scripture + Background', 'Welcome. Please open your Bible to John 3.'),
      scriptureSlide(bible, 'John', 3, 16, 17),
      noteSlide(
        'Background',
        'Historical / teaching note',
        'Add the historical background and teaching notes for this passage here.',
      ),
    );
  } else {
    slides.push(
      noteSlide('Welcome', 'Full Service', 'Welcome. We are glad you are here.'),
      scriptureSlide(bible, 'Psalms', 100, 1, 5),
      mediaSlot(),
      scriptureSlide(bible, 'Romans', 8, 28, 31),
      noteSlide('Teaching notes', 'Historical / teaching note', 'Add your teaching notes here.'),
      scriptureSlide(bible, 'Numbers', 6, 24, 26),
    );
  }
  return slides.filter((slide): slide is Slide => slide !== null);
}
