export const HIGHLIGHT_COLORS = [
  'yellow',
  'amber',
  'orange',
  'coral',
  'pink',
  'rose',
  'purple',
  'indigo',
  'blue',
  'teal',
  'green',
  'lime',
  // Added colors (24 total). Existing ids above are unchanged so saved highlights keep rendering.
  'red',
  'peach',
  'gold',
  'olive',
  'mint',
  'aqua',
  'cyan',
  'sky',
  'violet',
  'magenta',
  'fuchsia',
  'slate',
] as const;

export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

/** Map any stored color string to a known highlight color (older or unknown values fall back to yellow). */
export function normalizeHighlightColor(value: unknown): HighlightColor {
  return typeof value === 'string' && (HIGHLIGHT_COLORS as readonly string[]).includes(value)
    ? (value as HighlightColor)
    : 'yellow';
}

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
