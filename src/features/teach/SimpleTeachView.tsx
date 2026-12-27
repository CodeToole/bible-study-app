import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, MonitorUp, Send } from 'lucide-react';
import { adjacentChapter, getBook, getChapter, plainVerseText } from '../../services/bibleService';
import { formatReference } from '../../services/reference';
import { parseScriptures } from '../../services/scriptureParser';
import {
  createOperatorSync,
  openAudienceWindow,
  readLogo,
  type OperatorSync,
} from '../../services/liveOutputSync';
import type { BibleData } from '../../types/bible';
import type { ScriptureSlide } from '../../types/teach';

interface SimpleTeachViewProps {
  bible: BibleData;
}

/** A passage resolved from the lookup bar, always within a single chapter. */
interface SimplePassage {
  bookNumber: number;
  bookName: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
}

function buildSlide(bible: BibleData, passage: SimplePassage): ScriptureSlide | null {
  const chapter = getChapter(bible, passage.bookNumber, passage.chapter);
  if (!chapter) return null;
  const verses = chapter.verses.filter(
    (verse) => verse.verse >= passage.startVerse && verse.verse <= passage.endVerse,
  );
  if (verses.length === 0) return null;
  return {
    id: `simple-${passage.bookNumber}-${passage.chapter}-${passage.startVerse}-${passage.endVerse}`,
    type: 'scripture',
    bookNumber: passage.bookNumber,
    bookName: passage.bookName,
    chapter: passage.chapter,
    startVerse: passage.startVerse,
    endVerse: passage.endVerse,
    reference: formatReference(passage),
    text: verses.map((verse) => `${verse.verse} ${verse.text}`).join(' '),
    speakerNotes: '',
  };
}

/**
 * Step the passage one verse forward or back, keeping its length.
 * At a chapter edge the passage moves into the neighbouring chapter or book.
 */
function stepPassage(bible: BibleData, passage: SimplePassage, direction: -1 | 1): SimplePassage | null {
  const chapter = getChapter(bible, passage.bookNumber, passage.chapter);
  if (!chapter || chapter.verses.length === 0) return null;
  const length = passage.endVerse - passage.startVerse + 1;
  const numbers = chapter.verses.map((verse) => verse.verse);
  const first = numbers[0];
  const last = numbers[numbers.length - 1];

  if (direction === 1) {
    if (passage.endVerse < last) {
      const startVerse = passage.startVerse + 1;
      return { ...passage, startVerse, endVerse: Math.min(last, startVerse + length - 1) };
    }
  } else if (passage.startVerse > first) {
    const startVerse = passage.startVerse - 1;
    return { ...passage, startVerse, endVerse: startVerse + length - 1 };
  }

  const neighbour = adjacentChapter(bible, passage.bookNumber, passage.chapter, direction);
  if (!neighbour) return null;
  const nextChapter = getChapter(bible, neighbour.bookNumber, neighbour.chapter);
  const book = getBook(bible, neighbour.bookNumber);
  if (!nextChapter || !book || nextChapter.verses.length === 0) return null;
  const nextNumbers = nextChapter.verses.map((verse) => verse.verse);
  const nextFirst = nextNumbers[0];
  const nextLast = nextNumbers[nextNumbers.length - 1];
  if (direction === 1) {
    return {
      bookNumber: book.bookNumber,
      bookName: book.name,
      chapter: nextChapter.chapter,
      startVerse: nextFirst,
      endVerse: Math.min(nextLast, nextFirst + length - 1),
    };
  }
  const startVerse = Math.max(nextFirst, nextLast - length + 1);
  return {
    bookNumber: book.bookNumber,
    bookName: book.name,
    chapter: nextChapter.chapter,
    startVerse,
    endVerse: nextLast,
  };
}

function resolveLookup(bible: BibleData, query: string): SimplePassage | null {
  const [match] = parseScriptures(query, bible);
  if (!match) return null;
  // Comma lists (e.g. "Genesis 1:1, 3") show the span from the first to the last cited verse.
  return {
    bookNumber: match.bookNumber,
    bookName: match.bookName,
    chapter: match.chapter,
    startVerse: match.startVerse,
    endVerse: match.endVerse,
  };
}

function samePassage(a: SimplePassage | null, b: SimplePassage | null): boolean {
  return Boolean(
    a &&
      b &&
      a.bookNumber === b.bookNumber &&
      a.chapter === b.chapter &&
      a.startVerse === b.startVerse &&
      a.endVerse === b.endVerse,
  );
}

/** BibleShow-style Simple view: look up a reference, preview it, and send it to the screen. */
export function SimpleTeachView({ bible }: SimpleTeachViewProps) {
  const [query, setQuery] = useState('');
  const [passage, setPassage] = useState<SimplePassage | null>(null);
  const [onScreen, setOnScreen] = useState<SimplePassage | null>(null);
  const [audienceConnected, setAudienceConnected] = useState(false);
  const [audienceMessage, setAudienceMessage] = useState<string | null>(null);
  const syncRef = useRef<OperatorSync | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = createOperatorSync((connected) => setAudienceConnected(connected));
    syncRef.current = sync;
    inputRef.current?.focus();
    return () => {
      sync.close();
      syncRef.current = null;
    };
  }, []);

  const slide = useMemo(() => (passage ? buildSlide(bible, passage) : null), [bible, passage]);
  const previewVerses = useMemo(() => {
    if (!passage) return [];
    const chapter = getChapter(bible, passage.bookNumber, passage.chapter);
    return (chapter?.verses ?? []).filter(
      (verse) => verse.verse >= passage.startVerse && verse.verse <= passage.endVerse,
    );
  }, [bible, passage]);

  const typed = query.trim().length > 0;
  const lookupMiss = typed && !resolveLookup(bible, query);
  const isOnScreen = samePassage(passage, onScreen);
  const previous = passage ? stepPassage(bible, passage, -1) : null;
  const next = passage ? stepPassage(bible, passage, 1) : null;

  function publish(target: SimplePassage) {
    const nextSlide = buildSlide(bible, target);
    if (!nextSlide) return;
    syncRef.current?.publish({
      output: 'live',
      slide: nextSlide,
      overlay: null,
      overlayLabel: '',
      logo: readLogo(),
      scheduleTitle: 'Simple',
      index: 0,
      total: 1,
    });
    setOnScreen(target);
  }

  function sendToScreen() {
    // Enter sends whatever is typed; if the box is empty, it sends the current preview.
    const resolved = typed ? resolveLookup(bible, query) : passage;
    if (!resolved) return;
    setPassage(resolved);
    publish(resolved);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    sendToScreen();
  }

  function step(direction: -1 | 1) {
    if (!passage) return;
    const target = stepPassage(bible, passage, direction);
    if (!target) return;
    setPassage(target);
    setQuery(formatReference(target));
    if (samePassage(passage, onScreen)) publish(target);
  }

  function toggleSecondMonitor() {
    setAudienceMessage(
      openAudienceWindow()
        ? null
        : 'The browser blocked the Audience window. Allow pop-ups for this site and try again.',
    );
  }

  return (
    <section className="simple-teach" aria-label="Simple Teach Mode">
      <div className="simple-teach-inner">
        <p className="gold-eyebrow simple-teach-eyebrow">Teach Mode · Simple</p>
        <form className="simple-lookup" onSubmit={submit} role="search">
          <label className="sr-only" htmlFor="simple-reference-input">
            Verse or reference lookup
          </label>
          <input
            id="simple-reference-input"
            ref={inputRef}
            className="simple-lookup-input"
            value={query}
            autoComplete="off"
            spellCheck={false}
            placeholder="Type a reference, e.g. John 3:16 or Psalm 23:1-3"
            onChange={(event) => {
              const value = event.target.value;
              setQuery(value);
              const resolved = resolveLookup(bible, value);
              if (resolved) setPassage(resolved);
            }}
          />
        </form>
        {lookupMiss ? (
          <p className="simple-lookup-hint" role="status">
            No matching reference yet. Try a book, chapter, and verse, like John 3:16.
          </p>
        ) : null}

        <div className="simple-preview" aria-live="polite">
          {slide && passage ? (
            <>
              <div className="simple-preview-head">
                <p className="simple-preview-reference">{slide.reference}</p>
                {isOnScreen ? (
                  <span className="on-screen-badge" role="status">
                    <span className="on-screen-dot" aria-hidden="true" />
                    On Screen
                  </span>
                ) : null}
              </div>
              <p className="simple-preview-text">
                {previewVerses.map((verse) => (
                  <span key={verse.verse} className="simple-preview-verse">
                    <sup>{verse.verse}</sup>
                    {plainVerseText(verse.text)}{' '}
                  </span>
                ))}
              </p>
            </>
          ) : (
            <p className="simple-preview-empty">The verse you look up will appear here before you send it to the screen.</p>
          )}
        </div>

        <div className="simple-actions">
          <button
            type="button"
            className="ghost simple-step"
            disabled={!previous}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={20} aria-hidden="true" />
            Previous Verse
          </button>
          <button type="button" className="primary simple-send" disabled={!slide && !(typed && !lookupMiss)} onClick={sendToScreen}>
            <Send size={20} aria-hidden="true" />
            Send to Screen
          </button>
          <button type="button" className="ghost simple-step" disabled={!next} onClick={() => step(1)}>
            Next Verse
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="simple-monitor">
          <button
            type="button"
            className={audienceConnected ? 'ghost simple-monitor-button connected' : 'ghost simple-monitor-button'}
            onClick={toggleSecondMonitor}
            title={audienceConnected ? 'Audience window connected. Click to focus it.' : 'Open the Audience window for a second monitor'}
          >
            <MonitorUp size={18} aria-hidden="true" />
            {audienceConnected ? 'Focus Second Monitor' : 'Second Monitor'}
          </button>
          <span className={audienceConnected ? 'audience-badge light-surface connected' : 'audience-badge light-surface'} role="status">
            <span className="audience-dot" aria-hidden="true" />
            {audienceConnected ? 'Audience connected' : 'Audience not connected'}
          </span>
        </div>
        {audienceMessage ? (
          <p className="muted" role="alert">
            {audienceMessage}
          </p>
        ) : null}
      </div>
    </section>
  );
}
