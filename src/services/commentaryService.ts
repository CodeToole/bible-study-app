import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import type { Commentary, CommentaryDraft } from '../types/commentary';

function toDate(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function commentariesCol(uid: string) {
  return collection(db, 'users', uid, 'commentaries');
}

export function subscribeCommentaries(
  uid: string,
  onData: (commentaries: Commentary[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    commentariesCol(uid),
    (snapshot) => {
      const commentaries = snapshot.docs.map((item) => {
        const data = item.data();
        const refs = Array.isArray(data.parsedReferences)
          ? data.parsedReferences.filter((value: unknown): value is string => typeof value === 'string')
          : [];
        return {
          id: item.id,
          title: String(data.title ?? 'Untitled Note'),
          content: String(data.content ?? ''),
          parsedReferences: refs,
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        };
      });
      commentaries.sort((a, b) => {
        const aTime = (a.updatedAt ?? a.createdAt)?.getTime() ?? 0;
        const bTime = (b.updatedAt ?? b.createdAt)?.getTime() ?? 0;
        return bTime - aTime;
      });
      onData(commentaries);
    },
    onError,
  );
}

export async function saveCommentary(uid: string, draft: CommentaryDraft): Promise<string> {
  const payload = {
    title: draft.title.trim() || 'Untitled Note',
    content: draft.content,
    parsedReferences: draft.parsedReferences,
    updatedAt: serverTimestamp(),
  };
  if (draft.id) {
    await updateDoc(doc(db, 'users', uid, 'commentaries', draft.id), payload);
    return draft.id;
  }
  const created = await addDoc(commentariesCol(uid), {
    ...payload,
    createdAt: serverTimestamp(),
  });
  return created.id;
}

export async function deleteCommentary(uid: string, commentaryId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'commentaries', commentaryId));
}
