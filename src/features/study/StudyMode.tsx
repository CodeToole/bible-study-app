import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, StickyNote, X } from 'lucide-react';
import { VerseText } from '../../components/VerseText';
import { adjacentChapter, getBook, getChapter, searchBible } from '../../services/bibleService';
import { formatReference } from '../../services/reference';
import type { BibleData } from '../../types/bible';
import type { Highlight, HighlightColor, Note, VerseSelection } from '../../types/study';
import { useVerseSelection } from './useVerseSelection';

const COLORS: { id: HighlightColor; label: string }[] = [
  { id: 'yellow', label: 'Yellow' },
  { id: 'green', label: 'Green' },
  { id: 'blue', label: 'Blue' },
  { id: 'pink', label: 'Pink' },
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
}: StudyModeProps) {
  const [bookNumber, setBookNumber] = useState(1);
  const [chapterNumber, setChapterNumber] = useState(1);
  const [query, setQuery] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesScope, setNotesScope] = useState<'chapter' | 'all'>('chapter');
  const [noteEditor, setNoteEditor] = useState<{ selection: VerseSelection; text: string; id?: string } | null>(null);
  const [busy, setBusy] = useState(false);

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

  const visibleNotes = notes.filter((note) =>
    notesScope === 'all'
      ? true
      : note.bookNumber === book.bookNumber && note.chapter === chapter.chapter,
  );

  function goTo(nextBook: number, nextChapter: number) {
    setBookNumber(nextBook);
    setChapterNumber(nextChapter);
    setQuery('');
  }

  function move(direction: -1 | 1) {
    const next = adjacentChapter(bible, book.bookNumber, chapter.chapter, direction);
    if (next) goTo(next.bookNumber, next.chapter);
  }

  function highlightForVerse(verse: number): Highlight | undefined {
    return chapterHighlights.find((item) => verse >= item.startVerse && verse <= item.endVerse);
  }

  async function applyHighlight(color: HighlightColor) {
    if (!selected) return;
    setBusy(true);
    try {
      await onHighlight(selected, color);
    } finally {
      setBusy(false);
    }
  }

  async function clearHighlight() {
    if (!selected) return;
    setBusy(true);
    try {
      await onClearHighlight(selected);
    } finally {
      setBusy(false);
    }
  }

  async function submitNote() {
    if (!noteEditor || noteEditor.text.trim().length === 0) return;
    setBusy(true);
    try {
      await onSaveNote(noteEditor.selection, noteEditor.text.trim(), noteEditor.id);
      setNoteEditor(null);
      setNotesOpen(true);
    } finally {
      setBusy(false);
    }
  }

  const previous = adjacentChapter(bible, book.bookNumber, chapter.chapter, -1);
  const next = adjacentChapter(bible, book.bookNumber, chapter.chapter, 1);

  return (
    <div className={notesOpen ? 'study layout-notes' : 'study'}>
      <aside className="study-nav" aria-label="Books and search">
        <label className="search-field">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder="Search the KJV"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {query.trim().length >= 2 ? (
          <div className="search-results">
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
                      <VerseText text={hit.text} hideParagraphMark />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <BookList
            bible={bible}
            bookNumber={book.bookNumber}
            chapterNumber={chapter.chapter}
            onSelect={goTo}
          />
        )}
      </aside>

      <section className="reader" aria-label="Bible text">
        <div className="reader-toolbar">
          <div>
            <p className="eyebrow">{book.testament === 'OT' ? 'Old Testament' : 'New Testament'}</p>
            <h1>
              {book.name} {chapter.chapter}
            </h1>
          </div>
          <div className="reader-actions">
            <label>
              Chapter
              <select
                value={chapter.chapter}
                onChange={(event) => setChapterNumber(Number(event.target.value))}
              >
                {book.chapters.map((item) => (
                  <option key={item.chapter} value={item.chapter}>
                    {item.chapter}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="ghost" onClick={() => move(-1)} disabled={!previous}>
              <ChevronLeft size={18} aria-hidden="true" />
              Previous
            </button>
            <button type="button" className="ghost" onClick={() => move(1)} disabled={!next}>
              Next
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <button type="button" className="ghost" onClick={() => setNotesOpen((open) => !open)}>
              <StickyNote size={16} aria-hidden="true" />
              Notes
            </button>
          </div>
        </div>

        <p className="hint">Click a verse, drag across verses, or Shift+click to select a range.</p>

        <ol className={selection.dragging ? 'verses dragging' : 'verses'}>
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
              highlight ? `hl-${highlight.color}` : '',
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
                  <span className="verse-number">{verse.verse}</span>
                  <span className="verse-text">
                    <VerseText text={verse.text} />
                  </span>
                </div>
              </li>
            );
          })}
        </ol>

        {selected ? (
          <div className="selection-toolbar" role="toolbar" aria-label="Selection actions">
            <strong>{formatReference(selected)}</strong>
            <div className="swatches">
              {COLORS.map((color) => (
                <button
                  key={color.id}
                  type="button"
                  className={`swatch ${color.id}`}
                  aria-label={`Highlight ${color.label}`}
                  disabled={busy}
                  onClick={() => void applyHighlight(color.id)}
                />
              ))}
              <button type="button" className="ghost" disabled={busy} onClick={() => void clearHighlight()}>
                Clear highlight
              </button>
            </div>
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
          {visibleNotes.length === 0 ? <p className="muted">No notes yet.</p> : null}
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
  );
}

function BookList({
  bible,
  bookNumber,
  chapterNumber,
  onSelect,
}: {
  bible: BibleData;
  bookNumber: number;
  chapterNumber: number;
  onSelect: (bookNumber: number, chapter: number) => void;
}) {
  const groups: { label: string; books: BibleData['books'] }[] = [
    { label: 'Old Testament', books: bible.books.filter((book) => book.testament === 'OT') },
    { label: 'New Testament', books: bible.books.filter((book) => book.testament === 'NT') },
  ];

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
                  className={book.bookNumber === bookNumber ? 'book active' : 'book'}
                  onClick={() => onSelect(book.bookNumber, book.bookNumber === bookNumber ? chapterNumber : 1)}
                >
                  {book.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
