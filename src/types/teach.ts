export interface ScriptureSlide {
  id: string;
  type: 'scripture';
  bookNumber: number;
  bookName: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  reference: string;
  /** Exact KJV text copied from public/data/kjv.json when the slide was added. */
  text: string;
  speakerNotes: string;
}

export interface NoteSlide {
  id: string;
  type: 'note';
  title: string;
  subtitle: string;
  body: string;
  speakerNotes: string;
}

/** A website or YouTube video queued in a schedule and shown on the Go Live stage. */
export interface MediaSlide {
  id: string;
  type: 'media';
  title: string;
  url: string;
  speakerNotes: string;
}

export type Slide = ScriptureSlide | NoteSlide | MediaSlide;

export interface Schedule {
  id: string;
  title: string;
  slides: Slide[];
  createdAt: Date | null;
  updatedAt: Date | null;
}
