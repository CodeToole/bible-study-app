import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { normalizeHighlightColor, type Highlight, type HighlightColor, type Note, type VerseSelection } from '../types/study';
import { formatReference } from './reference';

function toDate(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function readSelection(data: DocumentData): VerseSelection {
  return {
    bookNumber: Number(data.bookNumber),
    bookName: String(data.bookName ?? ''),
    chapter: Number(data.chapter),
    startVerse: Number(data.startVerse),
    endVerse: Number(data.endVerse),
  };
}

function highlightsCol(uid: string) {
  return collection(db, 'users', uid, 'highlights');
}

function notesCol(uid: string) {
  return collection(db, 'users', uid, 'notes');
}

export function subscribeHighlights(
  uid: string,
  onData: (highlights: Highlight[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    highlightsCol(uid),
    (snapshot) => {
      const highlights = snapshot.docs.map((item) => {
        const data = item.data();
        const selection = readSelection(data);
        return {
          id: item.id,
          ...selection,
          color: normalizeHighlightColor(data.color),
          reference: String(data.reference ?? formatReference(selection)),
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        };
      });
      onData(highlights);
    },
    onError,
  );
}

export function subscribeNotes(
  uid: string,
  onData: (notes: Note[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    notesCol(uid),
    (snapshot) => {
      const notes = snapshot.docs.map((item) => {
        const data = item.data();
        const selection = readSelection(data);
        return {
          id: item.id,
          ...selection,
          reference: String(data.reference ?? formatReference(selection)),
          text: String(data.text ?? ''),
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        };
      });
      notes.sort((a, b) => {
        if (a.bookNumber !== b.bookNumber) return a.bookNumber - b.bookNumber;
        if (a.chapter !== b.chapter) return a.chapter - b.chapter;
        return a.startVerse - b.startVerse;
      });
      onData(notes);
    },
    onError,
  );
}

export async function saveHighlight(
  uid: string,
  selection: VerseSelection,
  color: HighlightColor,
): Promise<void> {
  await addDoc(highlightsCol(uid), {
    book: selection.bookName,
    bookNumber: selection.bookNumber,
    bookName: selection.bookName,
    chapter: selection.chapter,
    startVerse: selection.startVerse,
    endVerse: selection.endVerse,
    reference: formatReference(selection),
    color,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteHighlight(uid: string, highlightId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'highlights', highlightId));
}

export async function saveNote(uid: string, selection: VerseSelection, text: string): Promise<void> {
  await addDoc(notesCol(uid), {
    book: selection.bookName,
    bookNumber: selection.bookNumber,
    bookName: selection.bookName,
    chapter: selection.chapter,
    startVerse: selection.startVerse,
    endVerse: selection.endVerse,
    reference: formatReference(selection),
    text,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateNote(uid: string, noteId: string, text: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid, 'notes', noteId), {
    text,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteNote(uid: string, noteId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
}

export function rangesOverlap(
  a: Pick<VerseSelection, 'bookNumber' | 'chapter' | 'startVerse' | 'endVerse'>,
  b: Pick<VerseSelection, 'bookNumber' | 'chapter' | 'startVerse' | 'endVerse'>,
): boolean {
  return (
    a.bookNumber === b.bookNumber &&
    a.chapter === b.chapter &&
    a.startVerse <= b.endVerse &&
    b.startVerse <= a.endVerse
  );
}
