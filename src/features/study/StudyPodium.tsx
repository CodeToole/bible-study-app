import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { ParsedScriptureRef } from '../../services/scriptureParser';
import { VerseText } from '../../components/VerseText';

interface StudyPodiumProps {
  title: string;
  commentary: string;
  passages: ParsedScriptureRef[];
  onClose: () => void;
}

export function StudyPodium({ title, commentary, passages, onClose }: StudyPodiumProps) {
  const sections = [
    ...(commentary.trim() ? [{ id: 'commentary', label: 'Commentary' }] : []),
    ...passages.map((passage, index) => ({ id: `passage-${index}`, label: passage.referenceLabel })),
  ];
  const [index, setIndex] = useState(0);
  const [fontSize, setFontSize] = useState(28);
  const [podiumTheme, setPodiumTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );

  const safeIndex = Math.min(index, Math.max(sections.length - 1, 0));
  const current = sections[safeIndex];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault();
        setIndex((value) => Math.min(value + 1, Math.max(sections.length - 1, 0)));
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        setIndex((value) => Math.max(value - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, sections.length]);

  function jump(next: number) {
    setIndex(next);
    const id = sections[next]?.id;
    if (!id) return;
    document.getElementById(`podium-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const passageIndex = current?.id.startsWith('passage-') ? Number(current.id.slice('passage-'.length)) : -1;
  const passage = passageIndex >= 0 ? passages[passageIndex] : null;

  return (
    <div className={`study-podium ${podiumTheme}`} role="dialog" aria-modal="true" aria-label="Podium Mode">
      <header className="study-podium-top">
        <button type="button" className="ghost" onClick={onClose} aria-label="Exit Podium Mode" title="Exit Podium Mode">
          <X size={18} aria-hidden="true" />
          Exit
        </button>
        <div className="study-podium-title">
          <strong>{title.trim() || 'Bible Study Notes'}</strong>
          <span>PODIUM MODE</span>
        </div>
        <div className="study-podium-tools">
          <span className="podium-progress">
            {sections.length === 0 ? '0 of 0' : `${safeIndex + 1} of ${sections.length}`}
          </span>
          <label>
            Jump
            <select
              aria-label="Jump to section"
              value={safeIndex}
              onChange={(event) => jump(Number(event.target.value))}
            >
              {sections.map((section, sectionIndex) => (
                <option key={section.id} value={sectionIndex}>
                  {sectionIndex + 1}. {section.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="ghost" onClick={() => setFontSize((size) => Math.max(18, size - 2))} aria-label="Decrease font size">
            A−
          </button>
          <button type="button" className="ghost" onClick={() => setFontSize((size) => Math.min(48, size + 2))} aria-label="Increase font size">
            A+
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => setPodiumTheme((theme) => (theme === 'dark' ? 'light' : 'dark'))}
          >
            {podiumTheme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      <div className="study-podium-body" style={{ fontSize }}>
        {sections.length === 0 ? (
          <p>No scripture points in this lesson.</p>
        ) : (
          <>
            {commentary.trim() ? (
              <section id="podium-commentary" className={current?.id === 'commentary' ? 'podium-section current' : 'podium-section'}>
                <p className="podium-kicker">Study Commentary & Notes</p>
                <p className="podium-commentary">{commentary.trim()}</p>
              </section>
            ) : null}
            {passages.map((item, itemIndex) => (
              <section
                key={`${item.referenceLabel}-${itemIndex}`}
                id={`podium-passage-${itemIndex}`}
                className={passage === item ? 'podium-section current' : 'podium-section'}
              >
                <p className="podium-reference">{item.referenceLabel}</p>
                <ol className="podium-verses">
                  {item.verses.map((verse) => (
                    <li key={verse.verse}>
                      <span className="verse-number">{verse.verse}</span>
                      <span><VerseText text={verse.text} redLetter /></span>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </>
        )}
      </div>

      <footer className="study-podium-bottom">
        <button type="button" className="primary" disabled={safeIndex <= 0} onClick={() => jump(safeIndex - 1)}>
          <ChevronLeft size={18} aria-hidden="true" />
          Previous
        </button>
        <button
          type="button"
          className="primary"
          disabled={safeIndex >= sections.length - 1}
          onClick={() => jump(safeIndex + 1)}
        >
          Next
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </footer>
    </div>
  );
}
