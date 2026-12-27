import { plainVerseText, verseSegments, type VerseSegment } from '../services/bibleService';

interface VerseTextProps {
  text: string;
  /**
   * Study Mode only: render Jesus' spoken words (marked ‹ › in the KJV source)
   * in classic red-letter style. Off by default so Teach Mode / audience output stay plain.
   */
  redLetter?: boolean;
  /** Verse 1 styling: gold drop cap on the first letter. */
  dropCap?: boolean;
}

/**
 * Renders KJV text as plain reading text: numbered verses stay, and source
 * markup (¶, [supplied words], ‹red-letter›) is not shown.
 */
export function VerseText({ text, redLetter = false, dropCap = false }: VerseTextProps) {
  const segments: VerseSegment[] = redLetter
    ? verseSegments(text)
    : [{ text: plainVerseText(text), red: false }];

  if (dropCap) {
    const plain = segments.map((segment) => segment.text).join('');
    const match = plain.match(/^([^A-Za-z]*)([A-Za-z])/);
    if (match) {
      const lead = match[1];
      const letter = match[2];
      const cut = lead.length + letter.length;
      return (
        <>
          {lead}
          <span className="drop-cap">{letter}</span>
          {renderSegments(sliceSegments(segments, cut))}
        </>
      );
    }
  }

  return <>{renderSegments(segments)}</>;
}

function renderSegments(segments: VerseSegment[]) {
  return segments.map((segment, index) =>
    segment.red ? (
      <span key={index} className="red-letter">
        {segment.text}
      </span>
    ) : (
      segment.text
    ),
  );
}

/** Drop the first `count` characters across segments, keeping red-letter state. */
function sliceSegments(segments: VerseSegment[], count: number): VerseSegment[] {
  const result: VerseSegment[] = [];
  let remaining = count;
  for (const segment of segments) {
    if (remaining >= segment.text.length) {
      remaining -= segment.text.length;
      continue;
    }
    result.push({ text: segment.text.slice(remaining), red: segment.red });
    remaining = 0;
  }
  return result;
}
