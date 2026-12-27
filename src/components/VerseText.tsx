import { Fragment, type ReactNode } from 'react';

interface VerseTextProps {
  text: string;
  /** Hide the leading paragraph mark and use spacing instead. The stored text is unchanged. */
  hideParagraphMark?: boolean;
}

/**
 * Renders KJV source text.
 * ¶ marks a paragraph, [words] are supplied words shown in italics,
 * and ‹...› marks the words of Christ, shown in red.
 */
export function VerseText({ text, hideParagraphMark = false }: VerseTextProps) {
  const nodes: ReactNode[] = [];
  let index = 0;
  let key = 0;
  const source = hideParagraphMark ? text.replace(/^¶\s*/, '') : text;

  while (index < source.length) {
    const char = source[index];
    if (char === '¶') {
      nodes.push(
        <span key={key++} className="pilcrow" aria-hidden="true">
          ¶{' '}
        </span>,
      );
      index += 1;
      if (source[index] === ' ') index += 1;
      continue;
    }
    if (char === '‹') {
      const end = source.indexOf('›', index + 1);
      const content = end === -1 ? source.slice(index + 1) : source.slice(index + 1, end);
      nodes.push(
        <span key={key++} className="words-of-christ">
          {renderItalics(content)}
        </span>,
      );
      index = end === -1 ? source.length : end + 1;
      continue;
    }
    if (char === '[') {
      const end = source.indexOf(']', index + 1);
      if (end !== -1) {
        nodes.push(<em key={key++}>[{source.slice(index + 1, end)}]</em>);
        index = end + 1;
        continue;
      }
    }
    let next = index + 1;
    while (next < source.length && !'¶‹['.includes(source[next])) next += 1;
    nodes.push(<Fragment key={key++}>{source.slice(index, next)}</Fragment>);
    index = next;
  }

  return <>{nodes}</>;
}

function renderItalics(content: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /\[([^\]]*)\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(content)) !== null) {
    if (match.index > last) parts.push(<Fragment key={key++}>{content.slice(last, match.index)}</Fragment>);
    parts.push(<em key={key++}>[{match[1]}]</em>);
    last = match.index + match[0].length;
  }
  if (last < content.length) parts.push(<Fragment key={key++}>{content.slice(last)}</Fragment>);
  return parts;
}
