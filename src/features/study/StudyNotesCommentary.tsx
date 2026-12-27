import { useMemo, useState } from 'react';
import { Copy, FileDown, Presentation, Share2 } from 'lucide-react';
import { formatStudyExport, parseScriptures, type ParsedScriptureRef } from '../../services/scriptureParser';
import type { BibleData } from '../../types/bible';
import type { Commentary } from '../../types/commentary';
import { StudyPodium } from './StudyPodium';

interface StudyNotesCommentaryProps {
  bible: BibleData;
  commentaries: Commentary[];
  canSendToSchedule: boolean;
  onSave: (draft: { id?: string; title: string; content: string; parsedReferences: string[] }) => Promise<string>;
  onDelete: (commentaryId: string) => Promise<void>;
  onOpenInReader: (passage: ParsedScriptureRef) => void;
  onSendToTeach: (note: { title: string; commentary: string; passages: ParsedScriptureRef[] }) => void;
  /** Guest (signed out): composing, parsing, copy/share/PDF/Podium stay local; saving and Teach Mode ask for sign-in. */
  guest?: boolean;
  onRequireSignIn?: (reason: 'commentary' | 'saved-notes') => void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printStudyNote(title: string, commentary: string, passages: ParsedScriptureRef[]) {
  const heading = title.trim() || 'Bible Study Notes';
  const commentaryHtml = commentary.trim()
    ? `<h2>Study Commentary &amp; Notes</h2><p class="commentary">${escapeHtml(commentary.trim()).replace(/\n/g, '<br />')}</p>`
    : '';
  const passagesHtml = passages
    .map((passage) => {
      const verses = passage.verses
        .map((verse) => `<p><strong>${verse.verse}</strong> ${escapeHtml(verse.plainText)}</p>`)
        .join('');
      return `<section><h2>${escapeHtml(passage.referenceLabel)}</h2>${verses}</section>`;
    })
    .join('');
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(heading)}</title>
  <style>
    body { font-family: Georgia, "Times New Roman", serif; color: #1f1a14; margin: 36px; line-height: 1.5; }
    h1 { font-size: 26px; margin: 0 0 8px; }
    h2 { font-size: 18px; margin: 22px 0 8px; }
    p { margin: 0 0 8px; }
    .meta { color: #6d6256; margin-bottom: 18px; }
    .commentary { white-space: normal; }
    @media print { body { margin: 18mm; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(heading)}</h1>
  <p class="meta">King James Version</p>
  ${commentaryHtml}
  ${passagesHtml}
</body>
</html>`;

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  const win = frame.contentWindow;
  window.setTimeout(() => {
    win?.focus();
    win?.print();
    window.setTimeout(() => frame.remove(), 1000);
  }, 250);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

export function StudyNotesCommentary({
  bible,
  commentaries,
  canSendToSchedule,
  onSave,
  onDelete,
  onOpenInReader,
  onSendToTeach,
  guest = false,
  onRequireSignIn,
}: StudyNotesCommentaryProps) {
  const [tab, setTab] = useState<'compose' | 'saved'>('compose');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [editingTitle, setEditingTitle] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedScriptureRef[]>([]);
  const [hasParsed, setHasParsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [podiumOpen, setPodiumOpen] = useState(false);

  const activeTitle = useMemo(() => {
    const trimmed = title.trim();
    if (trimmed) return trimmed;
    if (parsed.length > 0) return `Lesson: ${parsed.map((item) => item.referenceLabel).join(', ')}`;
    return 'Bible Study Notes';
  }, [title, parsed]);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? null : current)), 2600);
  }

  function parseNow(source = content) {
    const next = parseScriptures(source, bible);
    setParsed(next);
    setHasParsed(true);
    if (next.length === 0) {
      showToast('No scripture citations detected in text. Try e.g. "EXODUS 20:1-17" or "1 KINGS 8:27-30".');
    }
    return next;
  }

  function exportText() {
    return formatStudyExport(activeTitle, content, parsed);
  }

  async function save() {
    if (guest) {
      onRequireSignIn?.('commentary');
      return;
    }
    setBusy(true);
    try {
      const refs = (hasParsed ? parsed : parseScriptures(content, bible)).map((item) => item.referenceLabel);
      const id = await onSave({
        id: editingId,
        title: title.trim() || activeTitle,
        content,
        parsedReferences: refs,
      });
      setEditingId(id);
      setEditingTitle(title.trim() || activeTitle);
      showToast(editingId ? 'Study note updated.' : 'Study note saved.');
    } catch {
      showToast('Unable to save note. Your draft has been preserved.');
    } finally {
      setBusy(false);
    }
  }

  function startNew() {
    setEditingId(undefined);
    setEditingTitle(null);
    setTitle('');
    setContent('');
    setParsed([]);
    setHasParsed(false);
    setTab('compose');
  }

  function loadNote(note: Commentary) {
    setEditingId(note.id);
    setEditingTitle(note.title);
    setTitle(note.title);
    setContent(note.content);
    const next = parseScriptures(note.content, bible);
    setParsed(next);
    setHasParsed(true);
    setTab('compose');
  }

  async function share() {
    const text = exportText();
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: activeTitle, text });
        showToast('Shared.');
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    const ok = await copyText(text);
    showToast(ok ? 'Sharing is not available here, so the study note was copied to the clipboard.' : 'Could not share or copy this study note.');
  }

  async function copy() {
    const ok = await copyText(exportText());
    showToast(ok ? 'Lesson copied to clipboard!' : 'Could not copy this study note.');
  }

  function launchPodium() {
    const next = hasParsed ? parsed : parseNow();
    if (next.length === 0 && !content.trim() && !title.trim()) {
      showToast('Please parse at least one scripture reference first to launch Podium Mode.');
      return;
    }
    if (!hasParsed) setParsed(next);
    setPodiumOpen(true);
  }

  function sendToTeach() {
    const next = hasParsed ? parsed : parseNow();
    onSendToTeach({ title: activeTitle, commentary: content, passages: next });
  }

  return (
    <section className="commentary-workspace" aria-label="Study Notes & Commentary">
      <div className="commentary-head">
        <h1>Study Notes & Commentary</h1>
        <div className="scope-toggle" role="tablist" aria-label="Study notes tabs">
          <button type="button" role="tab" aria-selected={tab === 'compose'} className={tab === 'compose' ? 'tab active' : 'tab'} onClick={() => setTab('compose')}>
            Compose & Parse
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'saved'}
            className={tab === 'saved' ? 'tab active' : 'tab'}
            onClick={() => {
              if (guest) {
                onRequireSignIn?.('saved-notes');
                return;
              }
              setTab('saved');
            }}
          >
            Saved Notes ({commentaries.length})
          </button>
        </div>
      </div>

      {tab === 'compose' ? (
        <div className="commentary-compose">
          <div className="commentary-composer-label">
            <span>LESSON COMPOSER</span>
            <button type="button" className="ghost" onClick={startNew}>New note</button>
          </div>
          {editingId ? <p className="editing-banner">Editing: {editingTitle ?? 'Untitled Note'}</p> : null}
          <label className="commentary-field">
            <span className="sr-only">Note title</span>
            <input
              value={title}
              placeholder="Note Title (e.g. Solomon's Prayer or Ten Commandments)..."
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="commentary-field">
            <span className="sr-only">Commentary</span>
            <textarea
              rows={8}
              value={content}
              placeholder={'Type your study notes or commentary here...\nInclude citations like:\n- EXODUS 20:1-17\n- 1 KINGS 8:27-30\n- John 3:16\n- 1 John 1:9'}
              onChange={(event) => setContent(event.target.value)}
            />
          </label>
          <div className="commentary-actions">
            <button type="button" className="gold-outline" onClick={() => parseNow()}>
              Parse Scriptures
            </button>
            <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
              {editingId ? 'Save changes' : 'Save Note'}
            </button>
          </div>

          <div className="parsed-head">
            <h2>Parsed Scripture Previews ({parsed.length})</h2>
            <div className="parsed-actions" role="toolbar" aria-label="Study note actions">
              <button type="button" className="gold-outline" onClick={launchPodium}>PODIUM MODE</button>
              <button type="button" className="gold-outline" onClick={() => printStudyNote(activeTitle, content, parsed)}>
                <FileDown size={16} aria-hidden="true" />
                PDF
              </button>
              <button type="button" className="gold-outline" onClick={() => void share()}>
                <Share2 size={16} aria-hidden="true" />
                Share All
              </button>
              <button type="button" className="gold-outline" onClick={() => void copy()}>
                <Copy size={16} aria-hidden="true" />
                Copy
              </button>
              <button type="button" className="gold-outline" onClick={sendToTeach}>
                <Presentation size={16} aria-hidden="true" />
                {canSendToSchedule ? 'Send to Teach Mode' : 'Send to Teach Mode'}
              </button>
            </div>
          </div>

          {!hasParsed ? (
            <p className="parsed-empty">Parse scripture references in your notes to preview the clean KJV text here.</p>
          ) : parsed.length === 0 ? (
            <p className="parsed-empty">No valid Scripture citations were found. Check spelling or try standard references like "Exodus 20:1-17" or "1 Kings 8:27-30".</p>
          ) : (
            <div className="parsed-list">
              {parsed.map((passage, index) => (
                <article key={`${passage.referenceLabel}-${index}`} className="parsed-card">
                  <header>
                    <h3>{passage.referenceLabel}</h3>
                    <span className="muted">{passage.verses.length} verse{passage.verses.length === 1 ? '' : 's'}</span>
                    <button type="button" className="ghost" onClick={() => onOpenInReader(passage)}>
                      Open in Reader
                    </button>
                  </header>
                  <ol>
                    {passage.verses.map((verse) => (
                      <li key={verse.verse}>
                        <span className="verse-number">{verse.verse}</span>
                        <span>{verse.plainText}</span>
                      </li>
                    ))}
                  </ol>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="saved-commentaries">
          {commentaries.length === 0 ? (
            <p className="muted">No Saved Study Notes Yet. Compose notes and parse scriptures in the first tab to save them here.</p>
          ) : (
            <ul>
              {commentaries.map((note) => (
                <li key={note.id}>
                  <div>
                    <strong>{note.title || 'Untitled Note'}</strong>
                    {note.parsedReferences.length > 0 ? <p className="muted">{note.parsedReferences.join(' · ')}</p> : null}
                    <p className="saved-snippet">{note.content.trim() || 'No commentary text.'}</p>
                  </div>
                  <div className="row">
                    <button type="button" className="ghost" onClick={() => loadNote(note)}>Edit</button>
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => {
                        loadNote(note);
                        setPodiumOpen(true);
                      }}
                    >
                      PODIUM MODE
                    </button>
                    <button
                      type="button"
                      className="ghost danger"
                      onClick={() => {
                        if (window.confirm(`Delete “${note.title || 'Untitled Note'}”?`)) void onDelete(note.id);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {toast ? <div className="toast" role="status">{toast}</div> : null}

      {podiumOpen ? (
        <StudyPodium
          title={activeTitle}
          commentary={content}
          passages={parsed}
          onClose={() => setPodiumOpen(false)}
        />
      ) : null}
    </section>
  );
}
