import { useEffect, useState } from 'react';
import { Banner } from './components/Banner';
import { Header, type AppMode } from './components/Header';
import { SignInScreen } from './components/SignInScreen';
import { TEACHER_INVITE_CODE } from './config/firebase';
import { StudyMode } from './features/study/StudyMode';
import { TeachMode } from './features/teach/TeachMode';
import { TeacherGate } from './features/teach/TeacherGate';
import { useAuth } from './hooks/AuthContext';
import { useTheme } from './hooks/useTheme';
import { useBible } from './hooks/useBible';
import { describeFirestoreError } from './services/firestoreErrors';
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
  const [mode, setMode] = useState<AppMode>('study');
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [teacherUnlocked, setTeacherUnlocked] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<VerseSelection | null>(null);
  const [schedulesLoaded, setSchedulesLoaded] = useState(false);

  useEffect(() => {
    if (!user) {
      setHighlights([]);
      setNotes([]);
      setSchedules([]);
      setSchedulesLoaded(false);
      setTeacherUnlocked(false);
      setFirestoreError(null);
      return;
    }

    const uid = user.uid;
    const onError = (error: unknown) => setFirestoreError(describeFirestoreError(error));
    const unsubHighlights = subscribeHighlights(uid, setHighlights, onError);
    const unsubNotes = subscribeNotes(uid, setNotes, onError);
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
      {mode === 'study' ? (
        <StudyMode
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
            setMode('teach');
          }}
        />
      ) : teacherUnlocked ? (
        <TeachMode
          bible={bibleData}
          schedules={schedules}
          pendingSelection={pendingSelection}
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
        />
      ) : (
        <TeacherGate onUnlock={unlockTeacher} />
      )}
    </div>
  );
}
