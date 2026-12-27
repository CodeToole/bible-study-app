export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export interface VerseSelection {
  bookNumber: number;
  bookName: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
}

export interface Highlight extends VerseSelection {
  id: string;
  color: HighlightColor;
  reference: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Note extends VerseSelection {
  id: string;
  reference: string;
  text: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface NoteDraft {
  id?: string;
  selection: VerseSelection;
  text: string;
}
