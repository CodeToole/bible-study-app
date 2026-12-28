import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import type { VerseSelection } from '../types/study';
import { formatReference } from './reference';

export interface Bookmark extends VerseSelection {
  id: string;
  reference: string;
  /** Milliseconds since epoch, or null while a server timestamp is pending. */
  createdAt: number | null;
}

const GUEST_KEY = 'bible-study-guest-bookmarks';

/** Stable id for a verse range so the same bookmark is never stored twice. */
export function bookmarkId(selection: Pick<VerseSelection, 'bookNumber' | 'chapter' | 'startVerse' | 'endVerse'>): string {
  const start = Math.min(selection.startVerse, selection.endVerse);
  const end = Math.max(selection.startVerse, selection.endVerse);
  return `${selection.bookNumber}_${selection.chapter}_${start}_${end}`;
}

function normalizeSelection(selection: VerseSelection): VerseSelection {
  return {
    bookNumber: selection.bookNumber,
    bookName: selection.bookName,
    chapter: selection.chapter,
    startVerse: Math.min(selection.startVerse, selection.endVerse),
    endVerse: Math.max(selection.startVerse, selection.endVerse),
  };
}

function isValidStored(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const int = (n: unknown, min: number, max: number) =>
    typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
  return (
    int(v.bookNumber, 1, 66) &&
    int(v.chapter, 1, 150) &&
    int(v.startVerse, 1, 176) &&
    int(v.endVerse, 1, 176) &&
    typeof v.bookName === 'string'
  );
}

function sortBookmarks(list: Bookmark[]): Bookmark[] {
  return [...list].sort((a, b) => (b.createdAt ?? Number.MAX_SAFE_INTEGER) - (a.createdAt ?? Number.MAX_SAFE_INTEGER));
}

// ---------- Guest bookmarks (localStorage only, no network) ----------

export function readGuestBookmarks(): Bookmark[] {
  try {
    const raw = localStorage.getItem(GUEST_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const list: Bookmark[] = [];
    for (const item of parsed) {
      if (!isValidStored(item)) continue;
      const selection = normalizeSelection({
        bookNumber: item.bookNumber as number,
        bookName: item.bookName as string,
        chapter: item.chapter as number,
        startVerse: item.startVerse as number,
        endVerse: item.endVerse as number,
      });
      const id = bookmarkId(selection);
      if (seen.has(id)) continue;
      seen.add(id);
      list.push({
        id,
        ...selection,
        reference: typeof item.reference === 'string' ? item.reference : formatReference(selection),
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : null,
      });
    }
    return sortBookmarks(list);
  } catch {
    return [];
  }
}

export function writeGuestBookmarks(list: Bookmark[]) {
  try {
    if (list.length === 0) localStorage.removeItem(GUEST_KEY);
    else {
      localStorage.setItem(
        GUEST_KEY,
        JSON.stringify(
          list.map(({ bookNumber, bookName, chapter, startVerse, endVerse, reference, createdAt }) => ({
            bookNumber,
            bookName,
            chapter,
            startVerse,
            endVerse,
            reference,
            createdAt,
          })),
        ),
      );
    }
  } catch {
    // Storage unavailable (private mode): bookmarks stay in memory for this visit.
  }
}

export function makeBookmark(selection: VerseSelection, createdAt = Date.now()): Bookmark {
  const normalized = normalizeSelection(selection);
  return { id: bookmarkId(normalized), ...normalized, reference: formatReference(normalized), createdAt };
}

// ---------- Signed-in bookmarks (Firestore users/{uid}/bookmarks) ----------

function bookmarksCol(uid: string) {
  return collection(db, 'users', uid, 'bookmarks');
}

function fromDoc(id: string, data: DocumentData): Bookmark {
  const selection = normalizeSelection({
    bookNumber: Number(data.bookNumber),
    bookName: String(data.bookName ?? ''),
    chapter: Number(data.chapter),
    startVerse: Number(data.startVerse),
    endVerse: Number(data.endVerse),
  });
  return {
    id,
    ...selection,
    reference: String(data.reference ?? formatReference(selection)),
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : null,
  };
}

export function subscribeBookmarks(
  uid: string,
  onData: (bookmarks: Bookmark[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    bookmarksCol(uid),
    (snapshot) => onData(sortBookmarks(snapshot.docs.map((item) => fromDoc(item.id, item.data())))),
    onError,
  );
}

function bookmarkDocData(bookmark: Bookmark) {
  return {
    bookNumber: bookmark.bookNumber,
    bookName: bookmark.bookName,
    chapter: bookmark.chapter,
    startVerse: bookmark.startVerse,
    endVerse: bookmark.endVerse,
    reference: bookmark.reference,
    createdAt: serverTimestamp(),
  };
}

export async function saveBookmark(uid: string, selection: VerseSelection): Promise<void> {
  const bookmark = makeBookmark(selection);
  await setDoc(doc(db, 'users', uid, 'bookmarks', bookmark.id), bookmarkDocData(bookmark));
}

export async function deleteBookmark(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'bookmarks', id));
}

/**
 * Copy guest bookmarks saved on this device into the signed-in account, skipping any
 * the account already has. Guest bookmarks are removed locally only after the write succeeds.
 * Returns how many were added.
 */
export async function mergeGuestBookmarks(uid: string): Promise<number> {
  const guest = readGuestBookmarks();
  if (guest.length === 0) return 0;
  const existing = await getDocs(bookmarksCol(uid));
  const existingIds = new Set(existing.docs.map((item) => item.id));
  const toAdd = guest.filter((item) => !existingIds.has(item.id));
  if (toAdd.length > 0) {
    const batch = writeBatch(db);
    for (const item of toAdd) {
      batch.set(doc(db, 'users', uid, 'bookmarks', item.id), bookmarkDocData(item));
    }
    await batch.commit();
  }
  writeGuestBookmarks([]);
  return toAdd.length;
}
