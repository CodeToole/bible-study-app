import { useEffect, useState } from 'react';
import { Banner } from './components/Banner';
import { Header, type AppMode } from './components/Header';
import { SignInScreen } from './components/SignInScreen';
import { TEACHER_INVITE_CODE } from './config/firebase';
import { StudyMode, type StudyOpenRequest } from './features/study/StudyMode';
import { DashboardHome, type ReaderTarget } from './features/home/DashboardHome';
import { readLastRead, type LastRead } from './services/lastRead';
import { TeachMode } from './features/teach/TeachMode';
import { TeacherGate } from './features/teach/TeacherGate';
import { useAuth } from './hooks/AuthContext';
import { useTheme } from './hooks/useTheme';
import { useBible } from './hooks/useBible';
import { describeFirestoreError } from './services/firestoreErrors';
import { deleteCommentary, saveCommentary, subscribeCommentaries } from './services/commentaryService';
import type { Commentary, TeachImportRequest } from './types/commentary';
import type { ParsedScriptureRef } from './services/scriptureParser';
import {
  deleteHighlight,
  deleteNote,
  rangesOverlap,
  saveHighlight,
  saveNote,
  subscribeHighlights,
  subscribeNotes,
  updateNote,
} from './services/studyService';
import {
  createSchedule,
  deleteSchedule,
  readTeacherUnlock,
  renameSchedule,
  saveScheduleSlides,
  saveTeacherUnlock,
  subscribeSchedules,
} from './services/teachService';
import type { Highlight, HighlightColor, Note, VerseSelection } from './types/study';
import type { Schedule, Slide } from './types/teach';

function sessionKey(uid: string) {
  return `bible-study-teacher-unlocked:${uid}`;
}

export default function App() {
  const { user, loading } = useAuth();
  const theme = useTheme();
  const headerTheme = {
    themePreference: theme.preference,
    resolvedTheme: theme.resolved,
    onToggleTheme: theme.toggle,
    onUseSystemTheme: () => theme.setPreference('system'),
  };
  const bible = useBible();
  const [mode, setMode] = useState<AppMode>('home');
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [teacherUnlocked, setTeacherUnlocked] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<VerseSelection | null>(null);
  const [schedulesLoaded, setSchedulesLoaded] = useState(false);
  const [commentaries, setCommentaries] = useState<Commentary[]>([]);
  const [pendingTeachImport, setPendingTeachImport] = useState<TeachImportRequest | null>(null);
  const [studyRequest, setStudyRequest] = useState<StudyOpenRequest | null>(null);
  const [lastRead, setLastRead] = useState<LastRead | null>(() => readLastRead());
  const [goLiveRequest, setGoLiveRequest] = useState(0);
  const [fullConsoleRequest, setFullConsoleRequest] = useState(0);

  // Refresh the saved reading position whenever the user comes back to Home.
  useEffect(() => {
    if (mode === 'home') setLastRead(readLastRead());
  }, [mode]);

  // A Full Console request only applies to the Teach Mode visit that triggered it.
  useEffect(() => {
    if (mode !== 'teach') setFullConsoleRequest(0);
  }, [mode]);

  function openStudy(target: ReaderTarget | null, workspace: 'reader' | 'commentary') {
    if (target) {
      setStudyRequest({
        token: Date.now(),
        bookNumber: target.bookNumber,
        chapter: target.chapter,
        startVerse: target.startVerse,
        endVerse: target.endVerse,
        workspace,
      });
    } else if (workspace === 'commentary') {
      setStudyRequest({ token: Date.now(), bookNumber: 1, chapter: 1, workspace });
    }
    setMode('study');
  }

  useEffect(() => {
    if (!user) {
      setHighlights([]);
      setNotes([]);
      setSchedules([]);
      setSchedulesLoaded(false);
      setCommentaries([]);
      setPendingTeachImport(null);
      setTeacherUnlocked(false);
      setFirestoreError(null);
      return;
    }

    const uid = user.uid;
    const onError = (error: unknown) => setFirestoreError(describeFirestoreError(error));
    const unsubHighlights = subscribeHighlights(uid, setHighlights, onError);
    const unsubNotes = subscribeNotes(uid, setNotes, onError);
    const unsubCommentaries = subscribeCommentaries(uid, setCommentaries, onError);
    const unsubSchedules = subscribeSchedules(
      uid,
      (next) => {
        setSchedules(next);
        setSchedulesLoaded(true);
      },
      onError,
    );

    let cancelled = false;
    const sessionUnlocked = sessionStorage.getItem(sessionKey(uid)) === 'true';
    if (sessionUnlocked) setTeacherUnlocked(true);

    void user
      .getIdTokenResult()
      .then((token) => {
        if (!cancelled && token.claims.teacher === true) setTeacherUnlocked(true);
      })
      .catch(() => undefined);

    void readTeacherUnlock(uid)
      .then((unlocked) => {
        if (!cancelled && unlocked) setTeacherUnlocked(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) setFirestoreError(describeFirestoreError(error));
      });

    return () => {
      cancelled = true;
      unsubHighlights();
      unsubNotes();
      unsubCommentaries();
      unsubSchedules();
    };
  }, [user]);

  async function unlockTeacher(code: string): Promise<string | null> {
    if (!user) return 'Sign in first.';
    if (code.trim() !== TEACHER_INVITE_CODE) return 'That invite code is not correct.';
    sessionStorage.setItem(sessionKey(user.uid), 'true');
    setTeacherUnlocked(true);
    try {
      await saveTeacherUnlock(user.uid);
    } catch (error) {
      setFirestoreError(describeFirestoreError(error));
    }
    return null;
  }

  async function run(action: () => Promise<void>) {
    try {
      await action();
      setFirestoreError(null);
    } catch (error) {
      setFirestoreError(describeFirestoreError(error));
      throw error;
    }
  }

  if (loading) {
    return <main className="centered">Loading…</main>;
  }

  if (!user) {
    return <SignInScreen theme={theme} />;
  }

  if (bible.loading) {
    return (
      <div className="app-shell">
        <Header mode={mode} onModeChange={setMode} {...headerTheme} />
        <main className="centered">Loading the King James Version…</main>
      </div>
    );
  }

  if (bible.error || !bible.data) {
    return (
      <div className="app-shell">
        <Header mode={mode} onModeChange={setMode} {...headerTheme} />
        <main className="centered">
          <Banner message={bible.error ?? 'Could not load the KJV text.'} />
        </main>
      </div>
    );
  }

  const bibleData = bible.data;
  const uid = user.uid;

  return (
    <div className="app-shell">
      <Header mode={mode} onModeChange={setMode} {...headerTheme} />
      {firestoreError ? <Banner message={firestoreError} onDismiss={() => setFirestoreError(null)} /> : null}
      {mode === 'home' ? (
        <DashboardHome
          bible={bibleData}
          displayName={user.displayName}
          highlights={highlights}
          schedules={schedules}
          teacherUnlocked={teacherUnlocked}
          lastRead={lastRead}
          onOpenReader={(target) => openStudy(target, 'reader')}
          onOpenCommentary={() => openStudy(null, 'commentary')}
          onOpenTeach={() => setMode('teach')}
          onGoLive={() => {
            setGoLiveRequest((value) => value + 1);
            setFullConsoleRequest((value) => value + 1);
            setMode('teach');
          }}
        />
      ) : null}
      <div className="mode-pane" hidden={mode !== 'study'}>
        <StudyMode
          active={mode === 'study'}
          openRequest={studyRequest}
          onOpenRequestConsumed={() => setStudyRequest(null)}
          bible={bibleData}
          highlights={highlights}
          notes={notes}
          canSendToSchedule={teacherUnlocked}
          onHighlight={async (selection, color: HighlightColor) => {
            await run(async () => {
              const overlapping = highlights.filter((item) => rangesOverlap(item, selection));
              for (const item of overlapping) {
                await deleteHighlight(uid, item.id);
              }
              await saveHighlight(uid, selection, color);
            });
          }}
          onClearHighlight={async (selection) => {
            await run(async () => {
              const overlapping = highlights.filter((item) => rangesOverlap(item, selection));
              for (const item of overlapping) {
                await deleteHighlight(uid, item.id);
              }
            });
          }}
          onSaveNote={async (selection, text, noteId) => {
            await run(async () => {
              if (noteId) await updateNote(uid, noteId, text);
              else await saveNote(uid, selection, text);
            });
          }}
          onDeleteNote={async (noteId) => {
            await run(() => deleteNote(uid, noteId));
          }}
          onSendToSchedule={(selection) => {
            setPendingSelection(selection);
            setFullConsoleRequest((value) => value + 1);
            setMode('teach');
          }}
          commentaries={commentaries}
          onSaveCommentary={async (draft) => {
            let id = '';
            await run(async () => {
              id = await saveCommentary(uid, draft);
            });
            return id;
          }}
          onDeleteCommentary={async (commentaryId) => {
            await run(() => deleteCommentary(uid, commentaryId));
          }}
          onSendCommentaryToTeach={(note: { title: string; commentary: string; passages: ParsedScriptureRef[] }) => {
            setPendingTeachImport({
              token: crypto.randomUUID(),
              title: note.title,
              commentary: note.commentary,
              passages: note.passages.map((passage) => ({
                bookNumber: passage.bookNumber,
                bookName: passage.bookName,
                chapter: passage.chapter,
                startVerse: passage.startVerse,
                endVerse: passage.endVerse,
                reference: passage.referenceLabel,
                text: passage.verses.map((verse) => `${verse.verse} ${verse.text}`).join(' '),
              })),
            });
            setFullConsoleRequest((value) => value + 1);
            setMode('teach');
          }}
        />
      </div>
      {mode !== 'teach' ? null : teacherUnlocked ? (
        <TeachMode
          bible={bibleData}
          schedules={schedules}
          pendingSelection={pendingSelection}
          commentaries={commentaries}
          pendingTeachImport={pendingTeachImport}
          onTeachImportConsumed={() => setPendingTeachImport(null)}
          schedulesLoaded={schedulesLoaded}
          onPendingConsumed={() => setPendingSelection(null)}
          onCreate={async (title) => {
            let id = '';
            await run(async () => {
              id = await createSchedule(uid, title);
            });
            return id;
          }}
          onRename={async (scheduleId, title) => {
            await run(() => renameSchedule(uid, scheduleId, title));
          }}
          onDelete={async (scheduleId) => {
            await run(() => deleteSchedule(uid, scheduleId));
          }}
          onSaveSlides={async (scheduleId, slides: Slide[]) => {
            await run(() => saveScheduleSlides(uid, scheduleId, slides));
          }}
          goLiveRequest={goLiveRequest}
          fullConsoleRequest={fullConsoleRequest}
        />
      ) : (
        <TeacherGate onUnlock={unlockTeacher} />
      )}
    </div>
  );
}
