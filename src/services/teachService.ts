import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import type { MediaSlide, NoteSlide, Schedule, ScriptureSlide, Slide } from '../types/teach';

function toDate(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function schedulesCol(uid: string) {
  return collection(db, 'users', uid, 'schedules');
}

function parseSlide(value: unknown): Slide | null {
  if (typeof value !== 'object' || value === null) return null;
  const data = value as DocumentData;
  const id = typeof data.id === 'string' ? data.id : crypto.randomUUID();
  if (data.type === 'scripture') {
    const slide: ScriptureSlide = {
      id,
      type: 'scripture',
      bookNumber: Number(data.bookNumber),
      bookName: String(data.bookName ?? ''),
      chapter: Number(data.chapter),
      startVerse: Number(data.startVerse),
      endVerse: Number(data.endVerse),
      reference: String(data.reference ?? ''),
      text: String(data.text ?? ''),
      speakerNotes: String(data.speakerNotes ?? ''),
    };
    return slide;
  }
  if (data.type === 'media' || data.type === 'web') {
    const slide: MediaSlide = {
      id,
      type: 'media',
      title: String(data.title ?? ''),
      url: String(data.url ?? ''),
      speakerNotes: String(data.speakerNotes ?? ''),
    };
    return slide;
  }
  if (data.type === 'note') {
    const slide: NoteSlide = {
      id,
      type: 'note',
      title: String(data.title ?? ''),
      subtitle: String(data.subtitle ?? ''),
      body: String(data.body ?? ''),
      speakerNotes: String(data.speakerNotes ?? ''),
    };
    return slide;
  }
  return null;
}

export function subscribeSchedules(
  uid: string,
  onData: (schedules: Schedule[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    schedulesCol(uid),
    (snapshot) => {
      const schedules = snapshot.docs.map((item) => {
        const data = item.data();
        const slides = Array.isArray(data.slides)
          ? data.slides.map(parseSlide).filter((slide): slide is Slide => slide !== null)
          : [];
        return {
          id: item.id,
          title: String(data.title ?? 'Untitled schedule'),
          slides,
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        };
      });
      schedules.sort((a, b) => a.title.localeCompare(b.title));
      onData(schedules);
    },
    onError,
  );
}

export async function createSchedule(uid: string, title: string): Promise<string> {
  const created = await addDoc(schedulesCol(uid), {
    title,
    slides: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return created.id;
}

export async function renameSchedule(uid: string, scheduleId: string, title: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid, 'schedules', scheduleId), {
    title,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteSchedule(uid: string, scheduleId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'schedules', scheduleId));
}

export async function saveScheduleSlides(uid: string, scheduleId: string, slides: Slide[]): Promise<void> {
  await updateDoc(doc(db, 'users', uid, 'schedules', scheduleId), {
    slides,
    updatedAt: serverTimestamp(),
  });
}

export async function readTeacherUnlock(uid: string): Promise<boolean> {
  const snapshot = await getDoc(doc(db, 'users', uid));
  return snapshot.exists() && snapshot.data().teacherUnlocked === true;
}

export async function saveTeacherUnlock(uid: string): Promise<void> {
  await setDoc(
    doc(db, 'users', uid),
    {
      teacherUnlocked: true,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}
