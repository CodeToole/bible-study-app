import { useEffect, useRef, useState } from 'react';
import { Banner } from './components/Banner';
import { Header, type AppMode } from './components/Header';
import { SignInModal, type SignInReason } from './components/SignInModal';
import { TEACHER_INVITE_CODE } from './config/firebase';
import { StudyMode, type StudyOpenRequest } from './features/study/StudyMode';
import { DashboardHome, type ReaderTarget } from './features/home/DashboardHome';
import { readLastRead, type LastRead } from './services/lastRead';
import { parseShareLink } from './services/shareLinks';
import {
  deleteBookmark,
  makeBookmark,
  mergeGuestBookmarks,
  readGuestBookmarks,
  saveBookmark,
  subscribeBookmarks,
  writeGuestBookmarks,
  type Bookmark,
} from './services/bookmarkService';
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
  // null until the first navigation: guests land in Study Mode, signed-in users on the Home dashboard.
  const [chosenMode, setChosenMode] = useState<AppMode | null>(null);
  const [signInPrompt, setSignInPrompt] = useState<SignInReason | null>(null);
  const [guestBannerDismissed, setGuestBannerDismissed] = useState(false);
  const teachAfterSignInRef = useRef(false);
  const wasSignedInRef = useRef(false);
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
  const [guestBookmarks, setGuestBookmarks] = useState<Bookmark[]>(() => readGuestBookmarks());
  const [accountBookmarks, setAccountBookmarks] = useState<Bookmark[]>([]);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  const shareLinkHandledRef = useRef(false);
  const [fullConsoleRequest, setFullConsoleRequest] = useState(0);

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
    setChosenMode('study');
  }

  useEffect(() => {
    if (!user) {
      setHighlights([]);
      setNotes([]);
      setAccountBookmarks([]);
      setGuestBookmarks(readGuestBookmarks());
      setSchedules([]);
      // After signing out, guest bookmarks come from this device again.
      // (Merged guest bookmarks were cleared locally when they were copied to the account.)
      setSchedulesLoaded(false);
      setCommentaries([]);
      setPendingTeachImport(null);
      setTeacherUnlocked(false);
      setFirestoreError(null);
      return;
    }

    const uid = user?.uid ?? '';
    const onError = (error: unknown) => setFirestoreError(describeFirestoreError(error));
    const unsubHighlights = subscribeHighlights(uid, setHighlights, onError);
    const unsubNotes = subscribeNotes(uid, setNotes, onError);
    const unsubBookmarks = subscribeBookmarks(uid, setAccountBookmarks, onError);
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
      unsubBookmarks();
      unsubCommentaries();
      unsubSchedules();
    };
  }, [user]);

  const isGuest = !user;
  const mode: AppMode = chosenMode ?? (user ? 'home' : 'study');

  // When a guest signs in, copy bookmarks saved on this device into their account (without duplicates).
  useEffect(() => {
    if (!user) return;
    if (readGuestBookmarks().length === 0) return;
    let cancelled = false;
    mergeGuestBookmarks(user.uid)
      .then(() => {
        if (!cancelled) setGuestBookmarks([]);
      })
      .catch((error: unknown) => {
        // Keep the guest bookmarks on this device so nothing is lost; they merge on a later sign-in.
        if (!cancelled) setFirestoreError(describeFirestoreError(error));
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Shared verse links (/bible/PRO.27.17) open Study Mode directly, even for signed-in users who normally land on Home.
  useEffect(() => {
    if (shareLinkHandledRef.current || !bible.data) return;
    shareLinkHandledRef.current = true;
    const result = parseShareLink(window.location.pathname, bible.data);
    if (result.kind === 'none') return;
    setChosenMode('study');
    if (result.kind === 'invalid') {
      setLinkNotice(result.message);
      return;
    }
    setStudyRequest({
      token: Date.now(),
      bookNumber: result.bookNumber,
      chapter: result.chapter,
      startVerse: result.startVerse,
      endVerse: result.endVerse,
      workspace: 'reader',
    });
  }, [bible.data]);

  // Refresh the saved reading position whenever the user comes back to Home.
  useEffect(() => {
    if (mode === 'home') setLastRead(readLastRead());
  }, [mode]);

  // A Full Console request only applies to the Teach Mode visit that triggered it.
  useEffect(() => {
    if (mode !== 'teach') setFullConsoleRequest(0);
  }, [mode]);


  function requireSignIn(reason: SignInReason) {
    teachAfterSignInRef.current = reason === 'teach';
    setSignInPrompt(reason);
  }

  function changeMode(next: AppMode) {
    if (next === 'teach' && !user) {
      requireSignIn('teach');
      return;
    }
    setChosenMode(next);
  }

  // After a guest signs in, close the prompt and continue into Teach Mode if that is what they asked for.
  // After signing out of Teach Mode, return to Study Mode.
  useEffect(() => {
    if (loading) return;
    if (user) {
      wasSignedInRef.current = true;
      setSignInPrompt(null);
      if (teachAfterSignInRef.current) {
        teachAfterSignInRef.current = false;
        setChosenMode('teach');
      }
      return;
    }
    if (wasSignedInRef.current) {
      wasSignedInRef.current = false;
      teachAfterSignInRef.current = false;
      setChosenMode((current) => (current === 'teach' ? 'study' : current));
    }
  }, [user, loading]);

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

  if (bible.loading) {
    return (
      <div className="app-shell">
        <Header mode={mode} onModeChange={changeMode} onSignIn={() => requireSignIn('general')} {...headerTheme} />
        <main className="centered">Loading the King James Version…</main>
      </div>
    );
  }

  if (bible.error || !bible.data) {
    return (
      <div className="app-shell">
        <Header mode={mode} onModeChange={changeMode} onSignIn={() => requireSignIn('general')} {...headerTheme} />
        <main className="centered">
          <Banner message={bible.error ?? 'Could not load the KJV text.'} />
        </main>
      </div>
    );
  }

  const bibleData = bible.data;
  const uid = user?.uid ?? '';

  return (
    <div className="app-shell">
      <Header mode={mode} onModeChange={changeMode} onSignIn={() => requireSignIn('general')} {...headerTheme} />
      {firestoreError ? <Banner message={firestoreError} onDismiss={() => setFirestoreError(null)} /> : null}
      {isGuest && !guestBannerDismissed && mode !== 'teach' ? (
        <div className="guest-banner" role="note">
          <p>
            <strong>Reading as a guest.</strong> Sign in to save notes &amp; highlights. Everything else — reading, search,
            selecting verses, listening, and Study Notes &amp; Commentary — works without an account.
          </p>
          <div className="guest-banner-actions">
            <button type="button" className="guest-banner-signin" onClick={() => requireSignIn('general')}>
              Sign in to save notes &amp; highlights
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => setGuestBannerDismissed(true)}
              aria-label="Dismiss sign-in reminder"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}
      {mode === 'home' ? (
        <DashboardHome
          bible={bibleData}
          displayName={user?.displayName ?? null}
          guest={isGuest}
          highlights={highlights}
          schedules={schedules}
          teacherUnlocked={teacherUnlocked}
          lastRead={lastRead}
          onOpenReader={(target) => openStudy(target, 'reader')}
          onOpenCommentary={() => openStudy(null, 'commentary')}
          onOpenTeach={() => changeMode('teach')}
          onGoLive={() => {
            if (!user) {
              requireSignIn('teach');
              return;
            }
            setGoLiveRequest((value) => value + 1);
            setFullConsoleRequest((value) => value + 1);
            setChosenMode('teach');
          }}
        />
      ) : null}
      <div className="mode-pane" hidden={mode !== 'study'}>
        <StudyMode
          active={mode === 'study'}
          guest={isGuest}
          onRequireSignIn={(reason) => requireSignIn(reason)}
          bookmarks={isGuest ? guestBookmarks : accountBookmarks}
          linkNotice={linkNotice}
          onDismissLinkNotice={() => setLinkNotice(null)}
          onToggleBookmark={async (selection) => {
            const bookmark = makeBookmark(selection);
            if (!user) {
              setGuestBookmarks((current) => {
                const exists = current.some((item) => item.id === bookmark.id);
                const next = exists ? current.filter((item) => item.id !== bookmark.id) : [bookmark, ...current];
                writeGuestBookmarks(next);
                return next;
              });
              return;
            }
            await run(async () => {
              if (accountBookmarks.some((item) => item.id === bookmark.id)) await deleteBookmark(uid, bookmark.id);
              else await saveBookmark(uid, selection);
            });
          }}
          onDeleteBookmark={async (bookmarkId) => {
            if (!user) {
              setGuestBookmarks((current) => {
                const next = current.filter((item) => item.id !== bookmarkId);
                writeGuestBookmarks(next);
                return next;
              });
              return;
            }
            await run(() => deleteBookmark(uid, bookmarkId));
          }}
          openRequest={studyRequest}
          onOpenRequestConsumed={() => setStudyRequest(null)}
          bible={bibleData}
          highlights={highlights}
          notes={notes}
          canSendToSchedule={teacherUnlocked || isGuest}
          onHighlight={async (selection, color: HighlightColor) => {
            if (!user) {
              requireSignIn('highlight');
              return;
            }
            await run(async () => {
              const overlapping = highlights.filter((item) => rangesOverlap(item, selection));
              for (const item of overlapping) {
                await deleteHighlight(uid, item.id);
              }
              await saveHighlight(uid, selection, color);
            });
          }}
          onClearHighlight={async (selection) => {
            if (!user) {
              requireSignIn('highlight');
              return;
            }
            await run(async () => {
              const overlapping = highlights.filter((item) => rangesOverlap(item, selection));
              for (const item of overlapping) {
                await deleteHighlight(uid, item.id);
              }
            });
          }}
          onSaveNote={async (selection, text, noteId) => {
            if (!user) {
              requireSignIn('note');
              return;
            }
            await run(async () => {
              if (noteId) await updateNote(uid, noteId, text);
              else await saveNote(uid, selection, text);
            });
          }}
          onDeleteNote={async (noteId) => {
            if (!user) return;
            await run(() => deleteNote(uid, noteId));
          }}
          onSendToSchedule={(selection) => {
            if (!user) {
              requireSignIn('teach');
              return;
            }
            setPendingSelection(selection);
            setFullConsoleRequest((value) => value + 1);
            setChosenMode('teach');
          }}
          commentaries={commentaries}
          onSaveCommentary={async (draft) => {
            if (!user) {
              requireSignIn('commentary');
              throw new Error('Sign in to save study notes.');
            }
            let id = '';
            await run(async () => {
              id = await saveCommentary(uid, draft);
            });
            return id;
          }}
          onDeleteCommentary={async (commentaryId) => {
            if (!user) return;
            await run(() => deleteCommentary(uid, commentaryId));
          }}
          onSendCommentaryToTeach={(note: { title: string; commentary: string; passages: ParsedScriptureRef[] }) => {
            if (!user) {
              requireSignIn('teach');
              return;
            }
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
            setChosenMode('teach');
          }}
        />
      </div>
      {mode !== 'teach' || isGuest ? null : teacherUnlocked ? (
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
      {isGuest && signInPrompt ? (
        <SignInModal
          reason={signInPrompt}
          onClose={() => {
            teachAfterSignInRef.current = false;
            setSignInPrompt(null);
          }}
        />
      ) : null}
    </div>
  );
}
