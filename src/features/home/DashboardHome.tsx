import { useMemo } from 'react';
import { ArrowRight, BookOpen, Highlighter, NotebookPen, Play, Presentation } from 'lucide-react';
import { getBook, getChapter, getPassageVerses, plainVerseText } from '../../services/bibleService';
import { DEFAULT_LAST_READ, type LastRead } from '../../services/lastRead';
import { getVerseOfTheDay } from '../../services/verseOfTheDay';
import type { BibleData } from '../../types/bible';
import { normalizeHighlightColor, type Highlight } from '../../types/study';
import type { Schedule } from '../../types/teach';

export interface ReaderTarget {
  bookNumber: number;
  chapter: number;
  startVerse?: number;
  endVerse?: number;
}

interface DashboardHomeProps {
  bible: BibleData;
  displayName: string | null;
  highlights: Highlight[];
  schedules: Schedule[];
  teacherUnlocked: boolean;
  lastRead: LastRead | null;
  /** True when nobody is signed in; saved highlights and schedules live in the account. */
  guest?: boolean;
  onOpenReader: (target: ReaderTarget) => void;
  onOpenCommentary: () => void;
  onOpenTeach: () => void;
  onGoLive: () => void;
}

function snippet(text: string, max = 150): string {
  const clean = plainVerseText(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > 60 ? space : max).trim()}…`;
}

function timeOf(date: Date | null): number {
  return date ? date.getTime() : 0;
}

export function DashboardHome({
  bible,
  displayName,
  highlights,
  schedules,
  teacherUnlocked,
  lastRead,
  guest = false,
  onOpenReader,
  onOpenCommentary,
  onOpenTeach,
  onGoLive,
}: DashboardHomeProps) {
  const firstName = (displayName ?? '').trim().split(/\s+/)[0] || '';

  const reading = useMemo(() => {
    const candidate = lastRead ?? DEFAULT_LAST_READ;
    const book = getBook(bible, candidate.bookNumber) ?? getBook(bible, DEFAULT_LAST_READ.bookNumber) ?? bible.books[0];
    const chapter = getChapter(bible, book.bookNumber, candidate.chapter) ?? book.chapters[0];
    const first = chapter.verses[0];
    return {
      bookNumber: book.bookNumber,
      chapter: chapter.chapter,
      label: `${book.name} ${chapter.chapter}`,
      testament: book.testament === 'OT' ? 'Old Testament' : 'New Testament',
      opening: first ? snippet(first.text, 170) : '',
      saved: lastRead !== null,
    };
  }, [bible, lastRead]);

  const recentHighlights = useMemo(() => {
    return [...highlights]
      .sort((a, b) => timeOf(b.updatedAt ?? b.createdAt) - timeOf(a.updatedAt ?? a.createdAt))
      .slice(0, 3)
      .map((item) => {
        const verses = getPassageVerses(bible, item.bookNumber, item.chapter, item.startVerse, item.endVerse);
        return {
          ...item,
          color: normalizeHighlightColor(item.color),
          snippet: snippet(verses.map((verse) => verse.text).join(' '), 110),
        };
      });
  }, [bible, highlights]);

  const activeSchedule = useMemo(() => {
    if (schedules.length === 0) return null;
    return [...schedules].sort((a, b) => timeOf(b.updatedAt ?? b.createdAt) - timeOf(a.updatedAt ?? a.createdAt))[0];
  }, [schedules]);

  const verseOfTheDay = useMemo(() => getVerseOfTheDay(bible), [bible]);

  return (
    <main className="dashboard" aria-label="Home">
      <section className="dashboard-hero">
        <div>
          <p className="eyebrow gold-eyebrow">Home</p>
          <h1 className="dashboard-greeting">{guest ? 'Welcome' : 'Welcome back'}{firstName ? `, ${firstName}` : ''}</h1>
          <div className="gold-divider" aria-hidden="true" />
          <p className="dashboard-subtitle">
            {guest
              ? 'Read and listen to the King James Bible freely. Sign in to save notes and highlights.'
              : 'Pick up your reading, revisit your highlights, or prepare to teach.'}
          </p>
        </div>
        <div className="dashboard-quick" role="group" aria-label="Quick actions">
          <button
            type="button"
            className="pill-action"
            onClick={() => onOpenReader({ bookNumber: reading.bookNumber, chapter: reading.chapter })}
          >
            <BookOpen size={16} aria-hidden="true" />
            Open Reader
          </button>
          <button type="button" className="pill-action" onClick={onOpenCommentary}>
            <NotebookPen size={16} aria-hidden="true" />
            Study Notes &amp; Commentary
          </button>
        </div>
      </section>

      <div className="dashboard-grid">
        <div className="dashboard-cards">
          <article className="dash-card">
            <header className="dash-card-head">
              <span className="dash-icon" aria-hidden="true">
                <BookOpen size={20} />
              </span>
              <div>
                <h2>Continue Reading</h2>
                <p className="muted small">{reading.saved ? 'Your last chapter' : 'Start with a favorite psalm'}</p>
              </div>
            </header>
            <p className="dash-reference">{reading.label}</p>
            <p className="muted small dash-kicker">{reading.testament}</p>
            {reading.opening ? (
              <p className="dash-snippet">
                <span className="dash-verse-number">1</span> {reading.opening}
              </p>
            ) : null}
            <button
              type="button"
              className="gold-button"
              onClick={() => onOpenReader({ bookNumber: reading.bookNumber, chapter: reading.chapter })}
            >
              Continue Reading
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </article>

          <article className="dash-card">
            <header className="dash-card-head">
              <span className="dash-icon" aria-hidden="true">
                <Highlighter size={20} />
              </span>
              <div>
                <h2>My Highlights</h2>
                <p className="muted small">
                  {guest ? 'Saved to your account' : <>{highlights.length} saved highlight{highlights.length === 1 ? '' : 's'}</>}
                </p>
              </div>
            </header>
            {guest ? (
              <p className="dash-empty">Sign in to save highlights and see them here. Reading, selecting verses, and listening work without an account.</p>
            ) : recentHighlights.length === 0 ? (
              <p className="dash-empty">No highlights yet. Select verses in the Reader and choose a color to highlight them.</p>
            ) : (
              <ul className="dash-highlights">
                {recentHighlights.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="dash-highlight"
                      onClick={() =>
                        onOpenReader({
                          bookNumber: item.bookNumber,
                          chapter: item.chapter,
                          startVerse: item.startVerse,
                          endVerse: item.endVerse,
                        })
                      }
                    >
                      <span className={`dash-swatch swatch ${item.color}`} aria-hidden="true" />
                      <span className="dash-highlight-body">
                        <strong>{item.reference}</strong>
                        {item.snippet ? <span>{item.snippet}</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>

          <article className="dash-card">
            <header className="dash-card-head">
              <span className="dash-icon" aria-hidden="true">
                <Presentation size={20} />
              </span>
              <div>
                <h2>Teacher Schedule</h2>
                <p className="muted small">
                  {guest
                    ? 'Sign in required'
                    : teacherUnlocked
                    ? `${schedules.length} saved schedule${schedules.length === 1 ? '' : 's'}`
                    : 'Teach Mode is locked'}
                </p>
              </div>
            </header>
            {teacherUnlocked ? (
              activeSchedule ? (
                <>
                  <p className="dash-reference">{activeSchedule.title}</p>
                  <p className="muted small dash-kicker">
                    {activeSchedule.slides.length} slide{activeSchedule.slides.length === 1 ? '' : 's'}
                  </p>
                </>
              ) : (
                <p className="dash-empty">No schedules yet. Open Teach Mode to build your first schedule.</p>
              )
            ) : guest ? (
              <p className="dash-empty">Sign in to open Teach Mode and build presentation schedules.</p>
            ) : (
              <p className="dash-empty">Open Teach Mode and enter the teacher invite code to build presentation schedules.</p>
            )}
            <div className="dash-actions">
              <button type="button" className="gold-button" onClick={onOpenTeach}>
                Open Teach Mode
              </button>
              <button
                type="button"
                className="pill-action"
                onClick={onGoLive}
                disabled={teacherUnlocked && (!activeSchedule || activeSchedule.slides.length === 0)}
                title={
                  teacherUnlocked && (!activeSchedule || activeSchedule.slides.length === 0)
                    ? 'Add slides to a schedule before going live'
                    : undefined
                }
              >
                <Play size={16} aria-hidden="true" />
                Go Live
              </button>
            </div>
          </article>
        </div>

        <aside className="votd-panel" aria-label="Verse of the Day">
          <p className="eyebrow gold-eyebrow">Verse of the Day</p>
          {verseOfTheDay ? (
            <>
              <span className="votd-quote" aria-hidden="true">
                “
              </span>
              <blockquote className="votd-text">{verseOfTheDay.text}</blockquote>
              <p className="votd-reference">{verseOfTheDay.reference}</p>
              <p className="muted small">King James Version</p>
              <button
                type="button"
                className="gold-button"
                onClick={() =>
                  onOpenReader({
                    bookNumber: verseOfTheDay.bookNumber,
                    chapter: verseOfTheDay.chapter,
                    startVerse: verseOfTheDay.startVerse,
                    endVerse: verseOfTheDay.endVerse,
                  })
                }
              >
                Read Full Chapter
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </>
          ) : (
            <p className="dash-empty">Today’s verse could not be loaded.</p>
          )}
        </aside>
      </div>
    </main>
  );
}
