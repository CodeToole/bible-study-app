export interface Commentary {
  id: string;
  title: string;
  content: string;
  parsedReferences: string[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CommentaryDraft {
  id?: string;
  title: string;
  content: string;
  parsedReferences: string[];
}

/** A saved Study Note converted into slides for the active Teach Mode schedule. */
export interface TeachImportRequest {
  token: string;
  title: string;
  commentary: string;
  passages: {
    bookNumber: number;
    bookName: string;
    chapter: number;
    startVerse: number;
    endVerse: number;
    reference: string;
    text: string;
  }[];
}
