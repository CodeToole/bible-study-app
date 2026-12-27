import { plainVerseText } from '../services/bibleService';

interface VerseTextProps {
  text: string;
}

/**
 * Renders KJV text as plain reading text: numbered verses stay, and source
 * markup (¶, [supplied words], ‹red-letter›) is not shown.
 */
export function VerseText({ text }: VerseTextProps) {
  return <>{plainVerseText(text)}</>;
}
