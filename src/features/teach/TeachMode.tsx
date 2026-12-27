import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, LayoutGrid, MonitorUp, Plus, Presentation, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import { getBook, getChapter, getPassageVerses, plainVerseText } from '../../services/bibleService';
import { formatReference, normalizeRange } from '../../services/reference';
import type { BibleData } from '../../types/bible';
import type { VerseSelection } from '../../types/study';
import type { Commentary, TeachImportRequest } from '../../types/commentary';
import { parseScriptures } from '../../services/scriptureParser';
import { resolveMediaUrl } from '../../services/mediaUrl';
import type { MediaSlide, NoteSlide, Schedule, ScriptureSlide, Slide } from '../../types/teach';
import { PresentationMode, SlideStage } from './PresentationMode';
import { createOperatorSync, openAudienceWindow } from '../../services/liveOutputSync';
import { readTeachView, saveTeachView, type TeachView } from '../../services/teachViewPreference';
import { buildTemplateSlides, QUICK_TEMPLATES, type QuickTemplateId } from '../../services/teachTemplates';
import { SimpleTeachView } from './SimpleTeachView';

interface TeachModeProps {
  bible: BibleData;
  schedules: Schedule[];
  pendingSelection: VerseSelection | null;
  schedulesLoaded: boolean;
  onPendingConsumed: () => void;
  onCreate: (title: string) => Promise<string>;
  onRename: (scheduleId: string, title: string) => Promise<void>;
  onDelete: (scheduleId: string) => Promise<void>;
  onSaveSlides: (scheduleId: string, slides: Slide[]) => Promise<void>;
  commentaries: Commentary[];
  pendingTeachImport: TeachImportRequest | null;
  onTeachImportConsumed: () => void;
  /** Incremented by the Home dashboard's "Go Live" button to start presenting the active schedule. */
  goLiveRequest?: number;
  /**
   * Incremented when Study Mode sends a passage or Study Note, or Home asks to Go Live.
   * Teach Mode then opens in Full Console for this visit without changing the saved preference.
   */
  fullConsoleRequest?: number;
}

type Editor =
  | { kind: 'scripture'; slide?: ScriptureSlide }
  | { kind: 'note'; slide?: NoteSlide }
  | { kind: 'media'; slide?: MediaSlide }
  | null;

export function TeachMode({
  bible,
  schedules,
  pendingSelection,
  schedulesLoaded,
  onPendingConsumed,
  onCreate,
  onRename,
  onDelete,
  onSaveSlides,
  commentaries,
  pendingTeachImport,
  onTeachImportConsumed,
  goLiveRequest = 0,
  fullConsoleRequest = 0,
}: TeachModeProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [presenting, setPresenting] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [audienceConnected, setAudienceConnected] = useState(false);
  const [audienceMessage, setAudienceMessage] = useState<string | null>(null);
  const [importId, setImportId] = useState('');
  const consumedImportRef = useRef<string | null>(null);
  const [savedView, setSavedView] = useState<TeachView>(() => readTeachView());
  // Session-only override: show Full Console without overwriting the saved Simple/Full preference.
  const [sessionFull, setSessionFull] = useState(() => fullConsoleRequest > 0 || Boolean(pendingSelection) || Boolean(pendingTeachImport));
  const view: TeachView = sessionFull ? 'full' : savedView;
  const handledFullRef = useRef(fullConsoleRequest);

  function chooseView(next: TeachView) {
    setSavedView(next);
    saveTeachView(next);
    setSessionFull(false);
    if (next === 'simple') setPresenting(false);
  }

  useEffect(() => {
    if (!fullConsoleRequest || handledFullRef.current === fullConsoleRequest) return;
    handledFullRef.current = fullConsoleRequest;
    setSessionFull(true);
  }, [fullConsoleRequest]);

  // Track whether the second-monitor Audience window is open, and answer its state requests.
  useEffect(() => {
    const sync = createOperatorSync((connected) => setAudienceConnected(connected));
    return () => sync.close();
  }, []);

  function openSecondMonitor() {
    setAudienceMessage(
      openAudienceWindow()
        ? null
        : 'The browser blocked the Audience window. Allow pop-ups for this site and try again.',
    );
  }

  const active = schedules.find((schedule) => schedule.id === activeId) ?? schedules[0] ?? null;

  const handledGoLiveRef = useRef(0);
  useEffect(() => {
    if (!goLiveRequest || handledGoLiveRef.current === goLiveRequest || !schedulesLoaded) return;
    handledGoLiveRef.current = goLiveRequest;
    if (active && active.slides.length > 0) setPresenting(true);
  }, [goLiveRequest, schedulesLoaded, active]);

  useEffect(() => {
    if (active && active.id !== activeId) setActiveId(active.id);
    if (!active) setActiveId(null);
  }, [active, activeId]);

  useEffect(() => {
    setRenameValue(active?.title ?? '');
  }, [active?.id, active?.title]);

  const selectedSlide = useMemo(() => {
    if (!active) return null;
    return active.slides.find((slide) => slide.id === selectedSlideId) ?? active.slides[0] ?? null;
  }, [active, selectedSlideId]);

  async function persist(slides: Slide[]) {
    if (!active) return;
    await onSaveSlides(active.id, slides);
  }

  function scriptureFromSelection(selection: VerseSelection): ScriptureSlide | null {
    const range = normalizeRange(selection.startVerse, selection.endVerse);
    const verses = getPassageVerses(bible, selection.bookNumber, selection.chapter, range.startVerse, range.endVerse);
    if (verses.length === 0) return null;
    return {
      id: crypto.randomUUID(),
      type: 'scripture',
      bookNumber: selection.bookNumber,
      bookName: selection.bookName,
      chapter: selection.chapter,
      startVerse: range.startVerse,
      endVerse: range.endVerse,
      reference: formatReference({ ...selection, ...range }),
      text: verses.map((verse) => `${verse.verse} ${verse.text}`).join(' '),
      speakerNotes: '',
    };
  }

  useEffect(() => {
    if (!pendingSelection || !schedulesLoaded) return;
    setSessionFull(true);
    if (!active) {
      setMessage('Create a schedule first, then send the Study Mode selection again.');
      onPendingConsumed();
      return;
    }
    const slide = scriptureFromSelection(pendingSelection);
    if (slide) {
      void persist([...active.slides, slide]).then(() => setSelectedSlideId(slide.id));
      setMessage(`Added ${slide.reference} to ${active.title}.`);
    }
    onPendingConsumed();
    // pendingSelection is the trigger; persist uses the active schedule at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSelection, schedulesLoaded]);


  function slidesFromStudyNote(note: { title: string; commentary: string; passages: TeachImportRequest['passages'] }): Slide[] {
    const slides: Slide[] = [];
    const commentary = note.commentary.trim();
    if (commentary) {
      slides.push({
        id: crypto.randomUUID(),
        type: 'note',
        title: note.title.trim() || 'Study Notes & Commentary',
        subtitle: 'Study Notes & Commentary',
        body: commentary,
        speakerNotes: commentary,
      });
    }
    for (const passage of note.passages) {
      slides.push({
        id: crypto.randomUUID(),
        type: 'scripture',
        bookNumber: passage.bookNumber,
        bookName: passage.bookName,
        chapter: passage.chapter,
        startVerse: passage.startVerse,
        endVerse: passage.endVerse,
        reference: passage.reference,
        text: passage.text,
        speakerNotes: commentary,
      });
    }
    return slides;
  }

  async function appendStudyNote(note: { title: string; commentary: string; passages: TeachImportRequest['passages'] }) {
    const slides = slidesFromStudyNote(note);
    if (slides.length === 0) {
      setMessage('That study note has no commentary or parsed scriptures to add.');
      return;
    }
    let schedule = active;
    if (!schedule) {
      const id = await onCreate(note.title.trim() || 'Study Notes & Commentary');
      setActiveId(id);
      await onSaveSlides(id, slides);
      setSelectedSlideId(slides[0]?.id ?? null);
      setMessage(`Added ${slides.length} slide${slides.length === 1 ? '' : 's'} from “${note.title.trim() || 'Study Notes & Commentary'}”.`);
      return;
    }
    await onSaveSlides(schedule.id, [...schedule.slides, ...slides]);
    setSelectedSlideId(slides[slides.length - 1]?.id ?? null);
    setMessage(`Added ${slides.length} slide${slides.length === 1 ? '' : 's'} from “${note.title.trim() || 'Study Notes & Commentary'}” to ${schedule.title}.`);
  }


  useEffect(() => {
    if (!pendingTeachImport || !schedulesLoaded) return;
    if (consumedImportRef.current === pendingTeachImport.token) return;
    setSessionFull(true);
    consumedImportRef.current = pendingTeachImport.token;
    void appendStudyNote(pendingTeachImport);
    onTeachImportConsumed();
    // pendingTeachImport is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingTeachImport, schedulesLoaded]);

  async function create() {
    const title = newTitle.trim() || 'Untitled schedule';
    const id = await onCreate(title);
    setActiveId(id);
    setNewTitle('');
  }

  async function moveSlide(slideId: string, direction: -1 | 1) {
    if (!active) return;
    const index = active.slides.findIndex((slide) => slide.id === slideId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= active.slides.length) return;
    const slides = [...active.slides];
    const [item] = slides.splice(index, 1);
    slides.splice(target, 0, item);
    await persist(slides);
  }

  async function removeSlide(slideId: string) {
    if (!active) return;
    await persist(active.slides.filter((slide) => slide.id !== slideId));
    if (selectedSlideId === slideId) setSelectedSlideId(null);
  }

  async function saveEditorSlide(slide: Slide) {
    if (!active) return;
    const exists = active.slides.some((item) => item.id === slide.id);
    const slides = exists
      ? active.slides.map((item) => (item.id === slide.id ? slide : item))
      : [...active.slides, slide];
    await persist(slides);
    setSelectedSlideId(slide.id);
    setEditor(null);
  }

  const presentIndex = active && selectedSlide ? Math.max(0, active.slides.findIndex((slide) => slide.id === selectedSlide.id)) : 0;

  async function applyTemplate(id: QuickTemplateId) {
    const template = QUICK_TEMPLATES.find((item) => item.id === id);
    if (!template) return;
    const slides = buildTemplateSlides(id, bible);
    if (slides.length === 0) {
      setMessage('That template could not load its scripture from the KJV text.');
      return;
    }
    const scheduleId = await onCreate(template.scheduleTitle);
    if (!scheduleId) {
      setMessage('The schedule could not be created. Please try again.');
      return;
    }
    await onSaveSlides(scheduleId, slides);
    setActiveId(scheduleId);
    setSelectedSlideId(slides[0]?.id ?? null);
    setMessage(`Created “${template.scheduleTitle}” from the ${template.name} template.`);
  }

  const viewToggle = (
    <div className="teach-view-bar">
      <p className="teach-view-label">
        <span className="gold-eyebrow">Teach Mode</span>
        <span className="muted">{view === 'simple' ? 'Simple' : 'Full Console'}</span>
      </p>
      <button
        type="button"
        className="ghost teach-view-toggle"
        onClick={() => chooseView(view === 'simple' ? 'full' : 'simple')}
        aria-pressed={view === 'full'}
        title={view === 'simple' ? 'Show the full EasyWorship-style console' : 'Return to the Simple view'}
      >
        {view === 'simple' ? <SlidersHorizontal size={16} aria-hidden="true" /> : <LayoutGrid size={16} aria-hidden="true" />}
        {view === 'simple' ? 'Full Console' : 'Simple View'}
      </button>
    </div>
  );

  if (view === 'simple') {
    return (
      <div className="teach-shell">
        {viewToggle}
        <SimpleTeachView bible={bible} />
      </div>
    );
  }

  return (
    <div className="teach-shell">
      {viewToggle}
    <div className="teach">
      <aside className="schedule-list">
        <h2>Schedules</h2>
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <input
            value={newTitle}
            placeholder="New schedule name"
            onChange={(event) => setNewTitle(event.target.value)}
          />
          <button type="submit" className="primary">
            <Plus size={16} aria-hidden="true" />
            Create
          </button>
        </form>
        <div className="quick-templates" aria-label="Quick Templates">
          <h3>
            <Sparkles size={14} aria-hidden="true" />
            Quick Templates
          </h3>
          <div className="quick-template-list">
            {QUICK_TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                className="quick-template"
                onClick={() => void applyTemplate(template.id)}
              >
                <strong>{template.name}</strong>
                <span>{template.description}</span>
              </button>
            ))}
          </div>
        </div>
        {schedules.length === 0 ? <p className="muted">No schedules yet.</p> : null}
        <ul>
          {schedules.map((schedule) => (
            <li key={schedule.id}>
              <button
                type="button"
                className={active?.id === schedule.id ? 'book active' : 'book'}
                onClick={() => {
                  setActiveId(schedule.id);
                  setSelectedSlideId(null);
                }}
              >
                {schedule.title}
                <span className="muted"> · {schedule.slides.length}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="schedule-editor">
        {!active ? (
          <>
          <p className="muted">Create a schedule to start building slides.</p>
          {commentaries.length > 0 ? (
            <div className="reader-actions">
              <select
                aria-label="Import Study Notes and Commentary"
                value={importId}
                onChange={(event) => setImportId(event.target.value)}
              >
                <option value="">Import Study Notes & Commentary</option>
                {commentaries.map((note) => (
                  <option key={note.id} value={note.id}>
                    {note.title || 'Untitled Note'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="ghost"
                disabled={!importId}
                onClick={() => {
                  const note = commentaries.find((item) => item.id === importId);
                  if (!note) return;
                  const passages = parseScriptures(note.content, bible).map((passage) => ({
                    bookNumber: passage.bookNumber,
                    bookName: passage.bookName,
                    chapter: passage.chapter,
                    startVerse: passage.startVerse,
                    endVerse: passage.endVerse,
                    reference: passage.referenceLabel,
                    text: passage.verses.map((verse) => `${verse.verse} ${verse.text}`).join(' '),
                  }));
                  void appendStudyNote({ title: note.title, commentary: note.content, passages });
                  setImportId('');
                }}
              >
                Add to schedule
              </button>
            </div>
          ) : null}
          </>
        ) : (
          <>
            <div className="reader-toolbar">
              <form
                className="inline-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const title = renameValue.trim();
                  if (title) void onRename(active.id, title);
                }}
              >
                <input
                  aria-label="Schedule name"
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                />
                <button type="submit" className="ghost">
                  Rename
                </button>
              </form>
              <div className="reader-actions">
                <button type="button" className="ghost" onClick={() => setEditor({ kind: 'scripture' })}>
                  Add scripture
                </button>
                <button type="button" className="ghost" onClick={() => setEditor({ kind: 'note' })}>
                  Add teaching note
                </button>
                <button type="button" className="ghost" onClick={() => setEditor({ kind: 'media' })}>
                  Add website / YouTube
                </button>
                <label className="import-commentary">
                  <span className="sr-only">Import Study Notes & Commentary</span>
                  <select
                    aria-label="Import Study Notes and Commentary"
                    value={importId}
                    onChange={(event) => setImportId(event.target.value)}
                  >
                    <option value="">Import Study Notes & Commentary</option>
                    {commentaries.map((note) => (
                      <option key={note.id} value={note.id}>
                        {note.title || 'Untitled Note'}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="ghost"
                  disabled={!importId}
                  onClick={() => {
                    const note = commentaries.find((item) => item.id === importId);
                    if (!note) return;
                    const passages = parseScriptures(note.content, bible).map((passage) => ({
                      bookNumber: passage.bookNumber,
                      bookName: passage.bookName,
                      chapter: passage.chapter,
                      startVerse: passage.startVerse,
                      endVerse: passage.endVerse,
                      reference: passage.referenceLabel,
                      text: passage.verses.map((verse) => `${verse.verse} ${verse.text}`).join(' '),
                    }));
                    void appendStudyNote({ title: note.title, commentary: note.content, passages });
                    setImportId('');
                  }}
                >
                  Add to schedule
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => setPresenting(true)}
                >
                  <Presentation size={16} aria-hidden="true" />
                  Go Live
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={openSecondMonitor}
                  title={audienceConnected ? 'Audience window connected. Click to focus it.' : 'Open the Audience window for a second monitor'}
                >
                  <MonitorUp size={16} aria-hidden="true" />
                  {audienceConnected ? 'Focus Second Monitor' : 'Open Second Monitor'}
                </button>
                <span className={audienceConnected ? 'audience-badge light-surface connected' : 'audience-badge light-surface'} role="status">
                  <span className="audience-dot" aria-hidden="true" />
                  {audienceConnected ? 'Audience connected' : 'Audience not connected'}
                </span>
                <button
                  type="button"
                  className="ghost danger"
                  onClick={() => {
                    if (window.confirm(`Delete schedule “${active.title}”?`)) void onDelete(active.id);
                  }}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Delete
                </button>
              </div>
            </div>
            {message ? <p className="muted">{message}</p> : null}
            {audienceMessage ? <p className="muted" role="alert">{audienceMessage}</p> : null}
            <ol className="slide-list">
              {active.slides.map((slide, index) => (
                <li key={slide.id}>
                  <button
                    type="button"
                    className={selectedSlide?.id === slide.id ? 'slide-item active' : 'slide-item'}
                    onClick={() => setSelectedSlideId(slide.id)}
                  >
                    <span className="slide-index">{index + 1}</span>
                    <span>
                      <strong>
                        {slide.type === 'scripture'
                          ? slide.reference
                          : slide.type === 'media'
                            ? slide.title || (resolveMediaUrl(slide.url)?.kind === 'youtube' ? 'YouTube video' : 'Website')
                            : slide.title || 'Teaching note'}
                      </strong>
                      <span className="muted">
                        {slide.type === 'scripture'
                          ? 'Scripture'
                          : slide.type === 'media'
                            ? `${resolveMediaUrl(slide.url)?.kind === 'youtube' ? 'YouTube' : 'Website'} · ${slide.url}`
                            : slide.subtitle || 'Historical / teaching note'}
                      </span>
                    </span>
                  </button>
                  <div className="slide-controls">
                    <button type="button" className="ghost" aria-label="Move up" onClick={() => void moveSlide(slide.id, -1)}>
                      <ArrowUp size={16} />
                    </button>
                    <button type="button" className="ghost" aria-label="Move down" onClick={() => void moveSlide(slide.id, 1)}>
                      <ArrowDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      onClick={() =>
                        setEditor(
                          slide.type === 'scripture'
                            ? { kind: 'scripture', slide }
                            : slide.type === 'media'
                              ? { kind: 'media', slide }
                              : { kind: 'note', slide },
                        )
                      }
                    >
                      Edit
                    </button>
                    <button type="button" className="ghost danger" onClick={() => void removeSlide(slide.id)}>
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <aside className="stage-preview" aria-label="Stage preview">
        <h2>Stage preview</h2>
        {selectedSlide ? <SlideStage slide={selectedSlide} compact /> : <p className="muted">Select a slide to preview it.</p>}
        {selectedSlide?.speakerNotes ? (
          <div className="speaker-preview">
            <h3>Speaker notes</h3>
            <p>{selectedSlide.speakerNotes}</p>
          </div>
        ) : null}
      </aside>

      {editor?.kind === 'scripture' ? (
        <ScriptureEditor
          bible={bible}
          slide={editor.slide}
          onCancel={() => setEditor(null)}
          onSave={(slide) => void saveEditorSlide(slide)}
        />
      ) : null}
      {editor?.kind === 'media' ? (
        <MediaSlideEditor slide={editor.slide} onCancel={() => setEditor(null)} onSave={(slide) => void saveEditorSlide(slide)} />
      ) : null}
      {editor?.kind === 'note' ? (
        <NoteSlideEditor slide={editor.slide} onCancel={() => setEditor(null)} onSave={(slide) => void saveEditorSlide(slide)} />
      ) : null}

      {presenting && active ? (
        <PresentationMode
          title={active.title}
          slides={active.slides}
          startIndex={presentIndex}
          onExit={() => setPresenting(false)}
        />
      ) : null}
    </div>
    </div>
  );
}

function ScriptureEditor({
  bible,
  slide,
  onCancel,
  onSave,
}: {
  bible: BibleData;
  slide?: ScriptureSlide;
  onCancel: () => void;
  onSave: (slide: ScriptureSlide) => void;
}) {
  const [bookNumber, setBookNumber] = useState(slide?.bookNumber ?? 1);
  const book = getBook(bible, bookNumber) ?? bible.books[0];
  const [chapterNumber, setChapterNumber] = useState(slide?.chapter ?? 1);
  const chapter = getChapter(bible, book.bookNumber, chapterNumber) ?? book.chapters[0];
  const [startVerse, setStartVerse] = useState(slide?.startVerse ?? 1);
  const [endVerse, setEndVerse] = useState(slide?.endVerse ?? 1);
  const [speakerNotes, setSpeakerNotes] = useState(slide?.speakerNotes ?? '');

  const verses = chapter.verses;
  const range = normalizeRange(startVerse, endVerse);
  const passage = getPassageVerses(bible, book.bookNumber, chapter.chapter, range.startVerse, range.endVerse);
  const reference = formatReference({
    bookName: book.name,
    chapter: chapter.chapter,
    startVerse: range.startVerse,
    endVerse: range.endVerse,
  });

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-labelledby="scripture-editor-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="scripture-editor-title">{slide ? 'Edit scripture slide' : 'Add scripture slide'}</h2>
        <div className="form-grid">
          <label>
            Book
            <select
              value={book.bookNumber}
              onChange={(event) => {
                setBookNumber(Number(event.target.value));
                setChapterNumber(1);
                setStartVerse(1);
                setEndVerse(1);
              }}
            >
              {bible.books.map((item) => (
                <option key={item.bookNumber} value={item.bookNumber}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Chapter
            <select
              value={chapter.chapter}
              onChange={(event) => {
                setChapterNumber(Number(event.target.value));
                setStartVerse(1);
                setEndVerse(1);
              }}
            >
              {book.chapters.map((item) => (
                <option key={item.chapter} value={item.chapter}>
                  {item.chapter}
                </option>
              ))}
            </select>
          </label>
          <label>
            Start verse
            <select value={startVerse} onChange={(event) => setStartVerse(Number(event.target.value))}>
              {verses.map((verse) => (
                <option key={verse.verse} value={verse.verse}>
                  {verse.verse}
                </option>
              ))}
            </select>
          </label>
          <label>
            End verse
            <select value={endVerse} onChange={(event) => setEndVerse(Number(event.target.value))}>
              {verses.map((verse) => (
                <option key={verse.verse} value={verse.verse}>
                  {verse.verse}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="preview-ref">{reference}</p>
        <blockquote className="passage-preview">
          {passage.map((verse) => (
            <span key={verse.verse}>
              <sup>{verse.verse}</sup> {plainVerseText(verse.text)}{' '}
            </span>
          ))}
        </blockquote>
        <label>
          Speaker notes
          <textarea rows={3} value={speakerNotes} onChange={(event) => setSpeakerNotes(event.target.value)} />
        </label>
        <div className="row end">
          <button type="button" className="ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={passage.length === 0}
            onClick={() =>
              onSave({
                id: slide?.id ?? crypto.randomUUID(),
                type: 'scripture',
                bookNumber: book.bookNumber,
                bookName: book.name,
                chapter: chapter.chapter,
                startVerse: range.startVerse,
                endVerse: range.endVerse,
                reference,
                text: passage.map((verse) => `${verse.verse} ${verse.text}`).join(' '),
                speakerNotes,
              })
            }
          >
            Save slide
          </button>
        </div>
      </div>
    </div>
  );
}

function NoteSlideEditor({
  slide,
  onCancel,
  onSave,
}: {
  slide?: NoteSlide;
  onCancel: () => void;
  onSave: (slide: NoteSlide) => void;
}) {
  const [title, setTitle] = useState(slide?.title ?? '');
  const [subtitle, setSubtitle] = useState(slide?.subtitle ?? '');
  const [body, setBody] = useState(slide?.body ?? '');
  const [speakerNotes, setSpeakerNotes] = useState(slide?.speakerNotes ?? '');

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="note-slide-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="note-slide-title">{slide ? 'Edit teaching note' : 'Add teaching note'}</h2>
        <label>
          Title
          <input value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>
          Subtitle or source
          <input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} />
        </label>
        <label>
          Body
          <textarea rows={6} value={body} onChange={(event) => setBody(event.target.value)} />
        </label>
        <label>
          Speaker notes
          <textarea rows={3} value={speakerNotes} onChange={(event) => setSpeakerNotes(event.target.value)} />
        </label>
        <div className="row end">
          <button type="button" className="ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={title.trim().length === 0 && body.trim().length === 0}
            onClick={() =>
              onSave({
                id: slide?.id ?? crypto.randomUUID(),
                type: 'note',
                title: title.trim(),
                subtitle: subtitle.trim(),
                body: body.trim(),
                speakerNotes: speakerNotes.trim(),
              })
            }
          >
            Save slide
          </button>
        </div>
      </div>
    </div>
  );
}

function MediaSlideEditor({
  slide,
  onCancel,
  onSave,
}: {
  slide?: MediaSlide;
  onCancel: () => void;
  onSave: (slide: MediaSlide) => void;
}) {
  const [title, setTitle] = useState(slide?.title ?? '');
  const [url, setUrl] = useState(slide?.url ?? '');
  const [speakerNotes, setSpeakerNotes] = useState(slide?.speakerNotes ?? '');
  const resolved = resolveMediaUrl(url);
  const invalid = url.trim().length > 0 && !resolved;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="media-slide-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="media-slide-title">{slide ? 'Edit website / YouTube slide' : 'Add website / YouTube slide'}</h2>
        <label>
          Title (optional)
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Opening video" />
        </label>
        <label>
          Website or YouTube URL
          <input
            value={url}
            inputMode="url"
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
          />
        </label>
        {resolved ? (
          <p className="muted small">
            {resolved.kind === 'youtube' ? 'YouTube video' : 'Website'} · shows on stage as {resolved.embedUrl}
          </p>
        ) : null}
        {invalid ? <p className="form-error small">Enter a valid web address, starting with https://.</p> : null}
        <label>
          Speaker notes
          <textarea rows={3} value={speakerNotes} onChange={(event) => setSpeakerNotes(event.target.value)} />
        </label>
        <div className="row end">
          <button type="button" className="ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={!resolved}
            onClick={() =>
              resolved &&
              onSave({
                id: slide?.id ?? crypto.randomUUID(),
                type: 'media',
                title: title.trim(),
                url: resolved.url,
                speakerNotes: speakerNotes.trim(),
              })
            }
          >
            Save slide
          </button>
        </div>
      </div>
    </div>
  );
}
