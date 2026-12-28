import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark as BookmarkIcon, ChevronDown, ChevronLeft, ChevronRight, Highlighter, Presentation, Search, Share2, StickyNote, Volume2, X } from 'lucide-react';
import { BookNavigator } from './BookNavigator';
import { StudyNotesCommentary } from './StudyNotesCommentary';
import { SpeechBar, type ListenSource } from './SpeechBar';
import { useStudyVoiceReader } from '../../hooks/useStudyVoiceReader';
import type { SpeechVerse } from '../../hooks/useSpeechReader';
import { VerseText } from '../../components/VerseText';
import { adjacentChapter, getBook, getChapter, plainVerseText, searchBible } from '../../services/bibleService';
import { readLastRead, writeLastRead } from '../../services/lastRead';
import { formatReference } from '../../services/reference';
import type { BibleData } from '../../types/bible';
import type { Commentary } from '../../types/commentary';
import type { ParsedScriptureRef } from '../../services/scriptureParser';
import { normalizeHighlightColor, type Highlight, type HighlightColor, type Note, type VerseSelection } from '../../types/study';
import type { Bookmark } from '../../services/bookmarkService';
import { ShareDialog } from './ShareDialog';
import { useVerseSelection } from './useVerseSelection';

const COLORS: { id: HighlightColor; label: string }[] = [
  { id: 'yellow', label: 'Yellow' },
  { id: 'amber', label: 'Amber' },
  { id: 'orange', label: 'Orange' },
  { id: 'coral', label: 'Coral' },
  { id: 'pink', label: 'Pink' },
  { id: 'rose', label: 'Rose' },
  { id: 'purple', label: 'Purple' },
  { id: 'indigo', label: 'Indigo' },
  { id: 'blue', label: 'Blue' },
  { id: 'teal', label: 'Teal' },
  { id: 'green', label: 'Green' },
  { id: 'lime', label: 'Lime' },
  { id: 'olive', label: 'Olive' },
  { id: 'mint', label: 'Mint' },
  { id: 'aqua', label: 'Aqua' },
  { id: 'cyan', label: 'Cyan' },
  { id: 'sky', label: 'Sky blue' },
  { id: 'violet', label: 'Violet' },
  { id: 'magenta', label: 'Magenta' },
  { id: 'fuchsia', label: 'Fuchsia' },
  { id: 'red', label: 'Red' },
  { id: 'peach', label: 'Peach' },
  { id: 'gold', label: 'Gold' },
  { id: 'slate', label: 'Slate' },
];

interface StudyModeProps {
  bible: BibleData;
  highlights: Highlight[];
  notes: Note[];
  canSendToSchedule: boolean;
  onHighlight: (selection: VerseSelection, color: HighlightColor) => Promise<void>;
  onClearHighlight: (selection: VerseSelection) => Promise<void>;
  onSaveNote: (selection: VerseSelection, text: string, noteId?: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onSendToSchedule: (selection: VerseSelection) => void;
  commentaries: Commentary[];
  onSaveCommentary: (draft: { id?: string; title: string; content: string; parsedReferences: string[] }) => Promise<string>;
  onDeleteCommentary: (commentaryId: string) => Promise<void>;
  onSendCommentaryToTeach: (note: { title: string; commentary: string; passages: ParsedScriptureRef[] }) => void;
  /** A chapter (and optional verse range) to open, requested from the Home dashboard. */
  openRequest?: StudyOpenRequest | null;
  onOpenRequestConsumed?: () => void;
  /** False while another app mode (Home or Teach) is showing; the reader stays mounted but hidden. */
  active?: boolean;
  /** Guest (signed out): reading, selecting, search, and listening stay open; saving asks for sign-in. */
  guest?: boolean;
  onRequireSignIn?: (reason: 'highlight' | 'note' | 'commentary' | 'saved-notes') => void;
  /** Bookmarked verses or ranges (Firestore when signed in, localStorage for guests). */
  bookmarks?: Bookmark[];
  onToggleBookmark?: (selection: VerseSelection) => Promise<void> | void;
  onDeleteBookmark?: (bookmarkId: string) => Promise<void> | void;
  /** Message about a shared verse link, shown above the chapter. */
  linkNotice?: string | null;
  onDismissLinkNotice?: () => void;
}

export interface StudyOpenRequest {
  token: number;
  bookNumber: number;
  chapter: number;
  startVerse?: number;
  endVerse?: number;
  workspace: 'reader' | 'commentary';
}

export function StudyMode({
  bible,
  highlights,
  notes,
  canSendToSchedule,
  onHighlight,
  onClearHighlight,
  onSaveNote,
  onDeleteNote,
  onSendToSchedule,
  commentaries,
  onSaveCommentary,
  onDeleteCommentary,
  onSendCommentaryToTeach,
  openRequest,
  onOpenRequestConsumed,
  active = true,
  guest = false,
  onRequireSignIn,
  bookmarks = [],
  onToggleBookmark,
  onDeleteBookmark,
  linkNotice = null,
  onDismissLinkNotice,
}: StudyModeProps) {
  // Start where the reader left off on this device (Genesis 1 when nothing is saved yet).
  const [initialLocation] = useState(() => readLastRead());
  const [bookNumber, setBookNumber] = useState(initialLocation?.bookNumber ?? 1);
  const [chapterNumber, setChapterNumber] = useState(initialLocation?.chapter ?? 1);
  const [query, setQuery] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesScope, setNotesScope] = useState<'chapter' | 'all'>('chapter');
  const [noteEditor, setNoteEditor] = useState<{ selection: VerseSelection; text: string; id?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [workspace, setWorkspace] = useState<'reader' | 'commentary'>('reader');
  const pendingReaderRef = useRef<{ startVerse: number; endVerse: number } | null>(null);
  const [readerJump, setReaderJump] = useState(0);
  const [actionHint, setActionHint] = useState<string | null>(null);
  const locationReadyRef = useRef(false);
  const speech = useStudyVoiceReader();
  const [listenOpen, setListenOpen] = useState(false);
  const [listenSource, setListenSource] = useState<ListenSource>('chapter');
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [shareSelection, setShareSelection] = useState<VerseSelection | null>(null);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const stopSpeech = speech.stop;

  const book = getBook(bible, bookNumber) ?? bible.books[0];
  const chapter = getChapter(bible, book.bookNumber, chapterNumber) ?? book.chapters[0];
  const chapterKey = `${book.bookNumber}:${chapter.chapter}`;
  const selection = useVerseSelection(chapterKey);

  const hits = useMemo(() => searchBible(bible, query), [bible, query]);

  const selected: VerseSelection | null =
    selection.startVerse !== null && selection.endVerse !== null
      ? {
          bookNumber: book.bookNumber,
          bookName: book.name,
          chapter: chapter.chapter,
          startVerse: selection.startVerse,
          endVerse: selection.endVerse,
        }
      : null;

  const chapterHighlights = highlights.filter(
    (item) => item.bookNumber === book.bookNumber && item.chapter === chapter.chapter,
  );

  const selectionHighlight = selected
    ? chapterHighlights.find(
        (item) => selected.startVerse >= item.startVerse && selected.startVerse <= item.endVerse,
      ) ??
      chapterHighlights.find(
        (item) => item.startVerse <= selected.endVerse && item.endVerse >= selected.startVerse,
      )
    : undefined;
  const selectedIsHighlighted = Boolean(selectionHighlight);
  const activeSelectionColor = selectionHighlight ? normalizeHighlightColor(selectionHighlight.color) : null;

  const visibleNotes = notes.filter((note) =>
    notesScope === 'all'
      ? true
      : note.bookNumber === book.bookNumber && note.chapter === chapter.chapter,
  );

  function goTo(nextBook: number, nextChapter: number) {
    if (nextBook !== bookNumber || nextChapter !== chapterNumber) stopSpeech();
    setBookNumber(nextBook);
    setChapterNumber(nextChapter);
    setQuery('');
  }

  function move(direction: -1 | 1) {
    const next = adjacentChapter(bible, book.bookNumber, chapter.chapter, direction);
    if (next) goTo(next.bookNumber, next.chapter);
  }

  const chapterBookmarks = bookmarks.filter(
    (item) => item.bookNumber === book.bookNumber && item.chapter === chapter.chapter,
  );

  function bookmarkForVerse(verse: number): Bookmark | undefined {
    return chapterBookmarks.find((item) => verse >= item.startVerse && verse <= item.endVerse);
  }

  const selectionBookmark = selected
    ? bookmarks.find(
        (item) =>
          item.bookNumber === selected.bookNumber &&
          item.chapter === selected.chapter &&
          item.startVerse === selected.startVerse &&
          item.endVerse === selected.endVerse,
      )
    : undefined;

  async function toggleBookmark() {
    if (!selected || !onToggleBookmark) return;
    setBookmarkBusy(true);
    try {
      await onToggleBookmark(selected);
    } finally {
      setBookmarkBusy(false);
    }
  }

  function openBookmark(bookmark: Bookmark) {
    pendingReaderRef.current = { startVerse: bookmark.startVerse, endVerse: bookmark.endVerse };
    setWorkspace('reader');
    goTo(bookmark.bookNumber, bookmark.chapter);
    setReaderJump((value) => value + 1);
    setBookmarksOpen(false);
  }

  function highlightForVerse(verse: number): Highlight | undefined {
    return chapterHighlights.find((item) => verse >= item.startVerse && verse <= item.endVerse);
  }

  async function applyHighlight(color: HighlightColor) {
    if (!selected) return;
    if (guest) {
      onRequireSignIn?.('highlight');
      return;
    }
    setBusy(true);
    try {
      await onHighlight(selected, color);
    } finally {
      setBusy(false);
    }
  }

  async function clearHighlight() {
    if (!selected) return;
    if (guest) {
      onRequireSignIn?.('highlight');
      return;
    }
    setBusy(true);
    try {
      await onClearHighlight(selected);
    } finally {
      setBusy(false);
    }
  }

  async function submitNote() {
    if (!noteEditor || noteEditor.text.trim().length === 0) return;
    if (guest) {
      onRequireSignIn?.('note');
      return;
    }
    setBusy(true);
    try {
      await onSaveNote(noteEditor.selection, noteEditor.text.trim(), noteEditor.id);
      setNoteEditor(null);
      setNotesOpen(true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const pending = pendingReaderRef.current;
    if (!pending || workspace !== 'reader') return;
    pendingReaderRef.current = null;
    selection.selectVerse(pending.startVerse, false, true);
    if (pending.endVerse !== pending.startVerse) {
      selection.selectVerse(pending.endVerse, true, true);
    }
    const startVerse = pending.startVerse;
    window.requestAnimationFrame(() => {
      document
        .querySelector(`.reader [data-verse="${startVerse}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }, [bookNumber, chapterNumber, workspace, readerJump, selection]);

  // Remember the chapter being read so the Home dashboard can offer "Continue Reading".
  useEffect(() => {
    if (!locationReadyRef.current) {
      locationReadyRef.current = true;
      return;
    }
    writeLastRead({ bookNumber: book.bookNumber, chapter: chapter.chapter });
  }, [book.bookNumber, chapter.chapter]);

  useEffect(() => {
    if (!openRequest) return;
    setWorkspace(openRequest.workspace);
    if (openRequest.workspace === 'reader') {
      if (openRequest.startVerse) {
        pendingReaderRef.current = {
          startVerse: openRequest.startVerse,
          endVerse: openRequest.endVerse ?? openRequest.startVerse,
        };
      }
      goTo(openRequest.bookNumber, openRequest.chapter);
      setReaderJump((value) => value + 1);
    }
    onOpenRequestConsumed?.();
    // openRequest is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);

  useEffect(() => {
    if (selected) setActionHint(null);
  }, [selected]);

  function openInReader(passage: ParsedScriptureRef) {
    pendingReaderRef.current = { startVerse: passage.startVerse, endVerse: passage.endVerse };
    setWorkspace('reader');
    goTo(passage.bookNumber, passage.chapter);
    setReaderJump((value) => value + 1);
  }

  // Voice reader sources: the whole chapter, the current selection, or this chapter's highlighted verses.
  const chapterLabel = `${book.name} ${chapter.chapter}`;
  const highlightedVerses = chapter.verses.filter((verse) => Boolean(highlightForVerse(verse.verse)));
  const hasHighlights = highlightedVerses.length > 0;
  const selectionLabel = selected
    ? selected.startVerse === selected.endVerse
      ? `Selected (v. ${selected.startVerse})`
      : `Selected (v. ${selected.startVerse}–${selected.endVerse})`
    : null;
  const effectiveSource: ListenSource =
    listenSource === 'selected' && !selected
      ? 'chapter'
      : listenSource === 'highlighted' && !hasHighlights
        ? 'chapter'
        : listenSource;

  function versesToSpeech(source: ListenSource): SpeechVerse[] {
    let verses = chapter.verses;
    if (source === 'selected' && selected) {
      verses = verses.filter((verse) => verse.verse >= selected.startVerse && verse.verse <= selected.endVerse);
    } else if (source === 'highlighted') {
      verses = highlightedVerses;
    }
    return verses.map((verse) => ({
      verse: verse.verse,
      text: plainVerseText(verse.text),
      label: `${book.name} ${chapter.chapter}:${verse.verse}`,
    }));
  }

  function startListening(source: ListenSource) {
    setListenSource(source);
    setListenOpen(true);
    speech.restoreEngine();
    if (speech.supported) speech.play(versesToSpeech(source));
  }

  function openListenFromHeader() {
    if (listenOpen && speech.status === 'idle') {
      setListenOpen(false);
      return;
    }
    setListenSource(selected ? 'selected' : 'chapter');
    setListenOpen(true);
    speech.restoreEngine();
  }

  function changeListenSource(source: ListenSource) {
    setListenSource(source);
    if (speech.status !== 'idle' && speech.supported) speech.play(versesToSpeech(source));
  }

  function togglePlayPause() {
    if (!speech.supported) return;
    if (speech.status === 'playing') speech.pause();
    else if (speech.status === 'paused') speech.resume();
    else speech.play(versesToSpeech(effectiveSource));
  }

  function closeListen() {
    stopSpeech();
    setListenOpen(false);
  }

  // Stop reading when the chapter changes for any reason (sidebar, navigator, notes, dashboard).
  useEffect(() => {
    stopSpeech();
  }, [chapterKey, stopSpeech]);

  // Stop reading when leaving the Reader for Study Notes & Commentary, or leaving Study Mode for Home or Teach.
  useEffect(() => {
    if (workspace !== 'reader' || !active) {
      stopSpeech();
      setListenOpen(false);
    }
  }, [workspace, active, stopSpeech]);

  // Gently keep the verse being read in view.
  const speakingVerse = speech.status === 'idle' ? null : speech.currentVerse;
  useEffect(() => {
    if (speakingVerse === null) return;
    const element = document.querySelector(`.reader [data-verse="${speakingVerse}"]`);
    element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [speakingVerse]);

  const previous = adjacentChapter(bible, book.bookNumber, chapter.chapter, -1);
  const next = adjacentChapter(bible, book.bookNumber, chapter.chapter, 1);

  return (
    <div className="study-shell">
      <div className="study-workspace-tabs" role="tablist" aria-label="Study workspace">
        <button
          type="button"
          role="tab"
          aria-selected={workspace === 'reader'}
          className={workspace === 'reader' ? 'tab active' : 'tab'}
          onClick={() => setWorkspace('reader')}
        >
          Reader
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={workspace === 'commentary'}
          className={workspace === 'commentary' ? 'tab active' : 'tab'}
          onClick={() => setWorkspace('commentary')}
        >
          Study Notes & Commentary
        </button>
      </div>
      <div className={workspace === 'reader' ? 'study-workspace' : 'study-workspace hidden-workspace'} hidden={workspace !== 'reader'}>
    <div className={notesOpen || bookmarksOpen ? 'study layout-notes' : 'study'}>
      <aside className="study-nav" aria-label="Books and search">
        <label className="search-field">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder="Search books or verses"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <BookList
          bible={bible}
          bookNumber={book.bookNumber}
          chapterNumber={chapter.chapter}
          filter={query}
          onSelect={goTo}
        />
        <section className="sidebar-chapters" aria-label={`${book.name} chapters`}>
          <h2>
            Chapters <span>· {book.name}</span>
          </h2>
          <div className="sidebar-chapter-grid">
            {book.chapters.map((item) => {
              const current = item.chapter === chapter.chapter;
              return (
                <button
                  key={item.chapter}
                  type="button"
                  className={current ? 'sidebar-chapter current' : 'sidebar-chapter'}
                  aria-current={current ? 'true' : undefined}
                  aria-label={`${book.name} ${item.chapter}`}
                  onClick={() => goTo(book.bookNumber, item.chapter)}
                >
                  {item.chapter}
                </button>
              );
            })}
          </div>
        </section>
        {query.trim().length >= 2 ? (
          <div className="search-results">
            <h2 className="sidebar-heading">Verses</h2>
            <p className="muted">{hits.length === 0 ? 'No verses matched.' : `${hits.length} result${hits.length === 1 ? '' : 's'}`}</p>
            <ul>
              {hits.map((hit) => (
                <li key={`${hit.bookNumber}-${hit.chapter}-${hit.verse}`}>
                  <button
                    type="button"
                    onClick={() => {
                      const sameChapter = hit.bookNumber === book.bookNumber && hit.chapter === chapter.chapter;
                      goTo(hit.bookNumber, hit.chapter);
                      selection.selectVerse(hit.verse, false, !sameChapter);
                    }}
                  >
                    <strong>
                      {hit.bookName} {hit.chapter}:{hit.verse}
                    </strong>
                    <span>
                      <VerseText text={hit.text} redLetter />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>

      <section className={selected ? 'reader has-selection' : 'reader'} aria-label="Bible text">
        <div className="reader-toolbar">
          <div className="reader-location">
            <p className="eyebrow">{book.testament === 'OT' ? 'Old Testament' : 'New Testament'}</p>
            <div className="book-label-nav">
              <button
                type="button"
                className="ghost icon-button chapter-jump"
                onClick={() => move(-1)}
                disabled={!previous}
                aria-label="Previous chapter"
                title="Previous chapter"
              >
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
              <h1 className="book-label-heading">
                <button
                  type="button"
                  className="book-label"
                  onClick={() => setNavigatorOpen(true)}
                  aria-haspopup="dialog"
                  aria-expanded={navigatorOpen}
                  title="Choose a book and chapter"
                >
                  <span>
                    {book.name} {chapter.chapter}
                  </span>
                  <ChevronDown size={22} aria-hidden="true" className="book-label-caret" />
                </button>
              </h1>
              <button
                type="button"
                className="ghost icon-button chapter-jump"
                onClick={() => move(1)}
                disabled={!next}
                aria-label="Next chapter"
                title="Next chapter"
              >
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="reader-actions" role="toolbar" aria-label="Reader actions">
            <button
              type="button"
              className={listenOpen ? 'ghost reader-action listen-action active' : 'ghost reader-action listen-action'}
              aria-pressed={listenOpen}
              onClick={openListenFromHeader}
              title={selected ? 'Listen to the selected verses or this chapter' : 'Listen to this chapter'}
            >
              <Volume2 size={16} aria-hidden="true" />
              Listen
            </button>
            <button
              type="button"
              className="ghost reader-action"
              onClick={() => {
                if (!selected) {
                  setActionHint('Select a verse first, then choose a highlight color below.');
                  return;
                }
                document.querySelector('.selection-toolbar')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
              }}
              title="Highlight the selected verses"
            >
              <Highlighter size={16} aria-hidden="true" />
              Highlight
            </button>
            <button
              type="button"
              className="ghost reader-action"
              onClick={() => {
                if (!selected) {
                  setActionHint('Select a verse first to add a note.');
                  return;
                }
                setNoteEditor({ selection: selected, text: '' });
              }}
              title="Add a note to the selected verses"
            >
              <StickyNote size={16} aria-hidden="true" />
              Add Note
            </button>
            <button
              type="button"
              className={bookmarksOpen ? 'ghost reader-action active' : 'ghost reader-action'}
              aria-pressed={bookmarksOpen}
              onClick={() => setBookmarksOpen((open) => !open)}
              title={bookmarksOpen ? 'Hide bookmarks' : 'Show bookmarked verses'}
            >
              <BookmarkIcon size={16} aria-hidden="true" />
              Bookmarks{bookmarks.length > 0 ? ` (${bookmarks.length})` : ''}
            </button>
            <button
              type="button"
              className={notesOpen ? 'ghost reader-action active' : 'ghost reader-action'}
              aria-pressed={notesOpen}
              onClick={() => setNotesOpen((open) => !open)}
              title={notesOpen ? 'Hide the notes panel' : 'Show the notes panel'}
            >
              <StickyNote size={16} aria-hidden="true" />
              Notes
            </button>
            {canSendToSchedule ? (
              <button
                type="button"
                className="ghost reader-action"
                onClick={() => {
                  if (!selected) {
                    setActionHint('Select a verse first to send it to Teach Mode.');
                    return;
                  }
                  onSendToSchedule(selected);
                }}
                title="Send the selected verses to a Teach Mode schedule"
              >
                <Presentation size={16} aria-hidden="true" />
                Send to Teach Mode
              </button>
            ) : null}
          </div>
        </div>

        {listenOpen ? (
          <SpeechBar
            supported={speech.supported}
            engine={speech.engine}
            notice={speech.notice}
            kokoro={speech.kokoro}
            onEngineChange={speech.setEngine}
            onKokoroVoiceChange={speech.setKokoroVoice}
            onDismissNotice={speech.dismissNotice}
            status={speech.status}
            rate={speech.rate}
            voiceURI={speech.voiceURI}
            voices={speech.voices}
            currentLabel={speech.currentLabel}
            error={speech.error}
            source={effectiveSource}
            chapterLabel={chapterLabel}
            selectionLabel={selectionLabel}
            hasHighlights={hasHighlights}
            onSourceChange={changeListenSource}
            onPlayPause={togglePlayPause}
            onStop={stopSpeech}
            onRateChange={speech.setRate}
            onVoiceChange={speech.setVoiceURI}
            onClose={closeListen}
          />
        ) : null}

        {linkNotice ? (
          <div className="link-notice" role="status">
            <span>{linkNotice}</span>
            <button type="button" className="ghost" onClick={onDismissLinkNotice} aria-label="Dismiss link message">
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <h2 className="reader-title">
          {book.name} {chapter.chapter}
        </h2>
        <p className="hint" role={actionHint ? 'status' : undefined}>
          {actionHint ?? (
            <>
              <span className="hint-pointer">Click a verse, drag across verses, or Shift+click to select a range.</span>
              <span className="hint-touch">Tap a verse to select it, tap another to extend, or long-press and drag.</span>
            </>
          )}
        </p>

        <ol className={selection.dragging || selection.touchSelecting ? 'verses dragging' : 'verses'}>
          {chapter.verses.map((verse) => {
            const inSelection =
              selection.startVerse !== null &&
              selection.endVerse !== null &&
              verse.verse >= selection.startVerse &&
              verse.verse <= selection.endVerse;
            const highlight = highlightForVerse(verse.verse);
            const classes = [
              'verse',
              inSelection ? 'selected' : '',
              highlight ? `hl-${normalizeHighlightColor(highlight.color)}` : '',
              speakingVerse === verse.verse ? 'speaking' : '',
              bookmarkForVerse(verse.verse) ? 'bookmarked' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <li key={verse.verse}>
                <div
                  className={classes}
                  data-verse={verse.verse}
                  role="button"
                  tabIndex={0}
                  aria-pressed={inSelection}
                  onPointerDown={(event) => selection.onPointerDown(verse.verse, event)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      selection.selectVerse(verse.verse, event.shiftKey);
                    }
                  }}
                >
                  <span className="verse-number">
                    {verse.verse}
                    {bookmarkForVerse(verse.verse) ? (
                      <BookmarkIcon className="verse-bookmark-marker" size={11} aria-label="Bookmarked" />
                    ) : null}
                  </span>
                  <span className="verse-text">
                    <VerseText text={verse.text} redLetter dropCap={verse.verse === 1} />
                  </span>
                </div>
              </li>
            );
          })}
        </ol>

        {selected ? (
          <div className="selection-toolbar" role="toolbar" aria-label="Selection actions">
            <strong>{formatReference(selected)}</strong>
            <span className="selection-touch-hint">Tap another verse to extend, or long-press &amp; drag</span>
            <div className="swatches" role="group" aria-label="Highlight colors">
              {COLORS.map((color) => {
                const active = selectedIsHighlighted && activeSelectionColor === color.id;
                return (
                  <button
                    key={color.id}
                    type="button"
                    className={active ? `swatch ${color.id} active` : `swatch ${color.id}`}
                    aria-label={`Highlight ${color.label}`}
                    aria-pressed={active}
                    title={color.label}
                    disabled={busy}
                    onClick={() => void applyHighlight(color.id)}
                  />
                );
              })}
              <button type="button" className="ghost" disabled={busy} onClick={() => void clearHighlight()}>
                Clear highlight
              </button>
            </div>
            <button
              type="button"
              className="ghost selection-listen"
              onClick={() => startListening('selected')}
              title="Listen to the selected verses"
            >
              <Volume2 size={16} aria-hidden="true" />
              Listen
            </button>
            <button
              type="button"
              className={selectionBookmark ? 'ghost selection-bookmark active' : 'ghost selection-bookmark'}
              aria-pressed={Boolean(selectionBookmark)}
              disabled={bookmarkBusy}
              onClick={() => void toggleBookmark()}
              title={selectionBookmark ? 'Remove bookmark' : 'Bookmark the selected verses'}
            >
              <BookmarkIcon size={16} aria-hidden="true" fill={selectionBookmark ? 'currentColor' : 'none'} />
              {selectionBookmark ? 'Bookmarked' : 'Bookmark'}
            </button>
            <button
              type="button"
              className="ghost selection-share"
              onClick={() => setShareSelection(selected)}
              title="Share the selected verses"
            >
              <Share2 size={16} aria-hidden="true" />
              Share
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => setNoteEditor({ selection: selected, text: '' })}
            >
              Add note
            </button>
            {canSendToSchedule ? (
              <button type="button" className="ghost" onClick={() => onSendToSchedule(selected)}>
                Add to schedule
              </button>
            ) : null}
            <button type="button" className="ghost" onClick={selection.clearSelection} aria-label="Clear selection">
              <X size={16} aria-hidden="true" />
              Clear selection
            </button>
          </div>
        ) : null}
      </section>

      {bookmarksOpen ? (
        <aside className="notes-panel bookmarks-panel" aria-label="Bookmarks">
          <div className="panel-head">
            <h2>Bookmarks</h2>
            <button type="button" className="ghost" onClick={() => setBookmarksOpen(false)} aria-label="Close bookmarks">
              <X size={16} />
            </button>
          </div>
          <p className="muted bookmarks-storage-note">
            {guest
              ? 'Saved on this device. Sign in to keep bookmarks with your account.'
              : 'Saved to your account.'}
          </p>
          {bookmarks.length === 0 ? (
            <p className="muted">No bookmarks yet. Select a verse or range and tap Bookmark.</p>
          ) : (
            <ul className="note-list bookmark-list">
              {bookmarks.map((bookmark) => (
                <li key={bookmark.id}>
                  <button type="button" className="note-ref bookmark-jump" onClick={() => openBookmark(bookmark)}>
                    <BookmarkIcon size={14} aria-hidden="true" fill="currentColor" />
                    {bookmark.reference}
                  </button>
                  <div className="row">
                    <button type="button" className="ghost" onClick={() => openBookmark(bookmark)}>
                      Open
                    </button>
                    <button
                      type="button"
                      className="ghost danger"
                      onClick={() => void onDeleteBookmark?.(bookmark.id)}
                      aria-label={`Remove bookmark ${bookmark.reference}`}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      ) : null}

      {notesOpen ? (
        <aside className="notes-panel" aria-label="Notes">
          <div className="panel-head">
            <h2>Notes</h2>
            <button type="button" className="ghost" onClick={() => setNotesOpen(false)} aria-label="Close notes">
              <X size={16} />
            </button>
          </div>
          <div className="scope-toggle">
            <button
              type="button"
              className={notesScope === 'chapter' ? 'tab active' : 'tab'}
              onClick={() => setNotesScope('chapter')}
            >
              This chapter
            </button>
            <button
              type="button"
              className={notesScope === 'all' ? 'tab active' : 'tab'}
              onClick={() => setNotesScope('all')}
            >
              All notes
            </button>
          </div>
          {visibleNotes.length === 0 ? (
            <p className="muted">{guest ? 'Sign in to save notes and see them here.' : 'No notes yet.'}</p>
          ) : null}
          <ul className="note-list">
            {visibleNotes.map((note) => (
              <li key={note.id}>
                <button
                  type="button"
                  className="note-ref"
                  onClick={() => goTo(note.bookNumber, note.chapter)}
                >
                  {note.reference}
                </button>
                <p>{note.text}</p>
                <div className="row">
                  <button
                    type="button"
                    className="ghost"
                    onClick={() =>
                      setNoteEditor({
                        id: note.id,
                        text: note.text,
                        selection: {
                          bookNumber: note.bookNumber,
                          bookName: note.bookName,
                          chapter: note.chapter,
                          startVerse: note.startVerse,
                          endVerse: note.endVerse,
                        },
                      })
                    }
                  >
                    Edit
                  </button>
                  <button type="button" className="ghost danger" onClick={() => void onDeleteNote(note.id)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      ) : null}

      {shareSelection ? (
        <ShareDialog bible={bible} selection={shareSelection} onClose={() => setShareSelection(null)} />
      ) : null}

      {navigatorOpen ? (
        <BookNavigator
          bible={bible}
          currentBookNumber={book.bookNumber}
          currentChapter={chapter.chapter}
          onSelect={goTo}
          onClose={() => setNavigatorOpen(false)}
        />
      ) : null}

      {noteEditor ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setNoteEditor(null)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="note-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="note-title">{noteEditor.id ? 'Edit note' : 'Add note'}</h2>
            <p className="muted">{formatReference(noteEditor.selection)}</p>
            <textarea
              value={noteEditor.text}
              rows={6}
              autoFocus
              onChange={(event) => setNoteEditor({ ...noteEditor, text: event.target.value })}
            />
            <div className="row end">
              <button type="button" className="ghost" onClick={() => setNoteEditor(null)}>
                Cancel
              </button>
              <button type="button" className="primary" disabled={busy || noteEditor.text.trim().length === 0} onClick={() => void submitNote()}>
                Save note
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
      </div>
      <div className={workspace === 'commentary' ? 'study-workspace' : 'study-workspace hidden-workspace'} hidden={workspace !== 'commentary'}>
        <StudyNotesCommentary
          bible={bible}
          commentaries={commentaries}
          canSendToSchedule={canSendToSchedule}
          onSave={onSaveCommentary}
          onDelete={onDeleteCommentary}
          onOpenInReader={openInReader}
          onSendToTeach={onSendCommentaryToTeach}
          guest={guest}
          onRequireSignIn={onRequireSignIn}
        />
      </div>
    </div>
  );
}

function BookList({
  bible,
  bookNumber,
  chapterNumber,
  filter,
  onSelect,
}: {
  bible: BibleData;
  bookNumber: number;
  chapterNumber: number;
  filter: string;
  onSelect: (bookNumber: number, chapter: number) => void;
}) {
  const needle = filter.trim().toLowerCase();
  const matches = (book: BibleData['books'][number]) => !needle || book.name.toLowerCase().includes(needle);
  const groups: { label: string; books: BibleData['books'] }[] = [
    { label: 'Old Testament', books: bible.books.filter((book) => book.testament === 'OT' && matches(book)) },
    { label: 'New Testament', books: bible.books.filter((book) => book.testament === 'NT' && matches(book)) },
  ].filter((group) => group.books.length > 0);
  const activeRef = useRef<HTMLButtonElement>(null);

  // Keep the active book visible inside the scrollable sidebar list.
  useEffect(() => {
    const button = activeRef.current;
    const list = button?.closest('.book-list');
    if (!button || !(list instanceof HTMLElement)) return;
    const top = button.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    if (top < list.scrollTop || top + button.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, top - list.clientHeight / 2 + button.offsetHeight / 2);
    }
  }, [bookNumber, filter]);

  return (
    <div className="book-list">
      {groups.map((group) => (
        <section key={group.label}>
          <h2>{group.label}</h2>
          <ul>
            {group.books.map((book) => (
              <li key={book.bookNumber}>
                <button
                  type="button"
                  ref={book.bookNumber === bookNumber ? activeRef : undefined}
                  className={book.bookNumber === bookNumber ? 'book active' : 'book'}
                  onClick={() => onSelect(book.bookNumber, book.bookNumber === bookNumber ? chapterNumber : 1)}
                  aria-current={book.bookNumber === bookNumber ? 'true' : undefined}
                >
                  <span className="book-index" aria-hidden="true">
                    {book.bookNumber}
                  </span>
                  <span>{book.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
