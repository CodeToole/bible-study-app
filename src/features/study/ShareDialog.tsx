import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Link as LinkIcon, Share2, X } from 'lucide-react';
import { getPassageVerses, plainVerseText } from '../../services/bibleService';
import { formatReference } from '../../services/reference';
import { buildShareUrl } from '../../services/shareLinks';
import type { BibleData } from '../../types/bible';
import type { VerseSelection } from '../../types/study';

interface ShareDialogProps {
  bible: BibleData;
  selection: VerseSelection;
  onClose: () => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy approach.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Share a selected verse or range: copy link, copy text + reference, or the native share sheet. */
export function ShareDialog({ bible, selection, onClose }: ShareDialogProps) {
  const reference = formatReference(selection);
  const url = buildShareUrl(selection) ?? window.location.origin;
  const verses = useMemo(
    () => getPassageVerses(bible, selection.bookNumber, selection.chapter, selection.startVerse, selection.endVerse),
    [bible, selection],
  );
  const verseText = verses
    .map((verse) => (verses.length > 1 ? `${verse.verse} ${plainVerseText(verse.text)}` : plainVerseText(verse.text)))
    .join(' ');
  const textWithReference = `${verseText} — ${reference} (KJV)`;
  const [status, setStatus] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function copy(text: string, label: string) {
    const ok = await copyText(text);
    setStatus(ok ? `${label} copied.` : 'Could not copy. Select the link above and copy it manually.');
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: `${reference} (KJV)`, text: textWithReference, url });
      setStatus('Shared.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setStatus('Sharing is not available right now. Copy the link instead.');
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal share-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="panel-head">
          <h2 id="share-dialog-title">Share {reference}</h2>
          <button ref={closeRef} type="button" className="ghost" onClick={onClose} aria-label="Close share">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <blockquote className="share-preview">{verseText}</blockquote>
        <label className="share-link-field">
          <span>Link</span>
          <input type="text" readOnly value={url} onFocus={(event) => event.currentTarget.select()} aria-label="Share link" />
        </label>
        <div className="share-actions">
          <button type="button" className="primary" onClick={() => void copy(url, 'Link')}>
            <LinkIcon size={16} aria-hidden="true" />
            Copy link
          </button>
          <button type="button" className="ghost" onClick={() => void copy(`${textWithReference}\n${url}`, 'Verse text')}>
            <Copy size={16} aria-hidden="true" />
            Copy verse text
          </button>
          {canNativeShare ? (
            <button type="button" className="ghost" onClick={() => void nativeShare()}>
              <Share2 size={16} aria-hidden="true" />
              Share…
            </button>
          ) : null}
        </div>
        <p className="share-status" role="status" aria-live="polite">
          {status}
        </p>
      </div>
    </div>
  );
}
