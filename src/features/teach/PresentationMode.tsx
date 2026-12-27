import { useCallback, useEffect, useRef, useState } from 'react';
import { VerseText } from '../../components/VerseText';
import type { Slide } from '../../types/teach';

interface PresentationModeProps {
  title: string;
  slides: Slide[];
  startIndex: number;
  onExit: () => void;
}

export function PresentationMode({ title, slides, startIndex, onExit }: PresentationModeProps) {
  const [index, setIndex] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(slides.length - 1, 0)));
  const rootRef = useRef<HTMLDivElement>(null);

  const go = useCallback(
    (next: number) => {
      if (slides.length === 0) return;
      setIndex(Math.min(Math.max(next, 0), slides.length - 1));
    },
    [slides.length],
  );

  const toggleFullscreen = useCallback(() => {
    const node = rootRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void node.requestFullscreen().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'PageDown') {
        event.preventDefault();
        go(index + 1);
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        go(index - 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        go(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        go(slides.length - 1);
      } else if (event.key === 'Escape') {
        onExit();
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, index, onExit, slides.length, toggleFullscreen]);

  useEffect(() => {
    const node = rootRef.current;
    if (node && !document.fullscreenElement) {
      void node.requestFullscreen().catch(() => undefined);
    }
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  const slide = slides[index];

  return (
    <div className="presentation" ref={rootRef} role="dialog" aria-label="Presentation">
      <div className="presentation-top">
        <span>{title}</span>
        <button type="button" className="ghost light" onClick={onExit}>
          Exit
        </button>
      </div>
      <div className="presentation-stage">
        {!slide ? <p>This schedule has no slides.</p> : <SlideStage slide={slide} />}
      </div>
      <div className="presentation-bottom">
        <span>
          {slides.length === 0 ? '0 / 0' : `${index + 1} / ${slides.length}`}
        </span>
        <span className="presentation-help">← → or Space to move · F fullscreen · Esc exit</span>
        {slide?.speakerNotes ? <p className="speaker-notes">{slide.speakerNotes}</p> : null}
      </div>
    </div>
  );
}

export function SlideStage({ slide, compact = false }: { slide: Slide; compact?: boolean }) {
  if (slide.type === 'scripture') {
    return (
      <article className={compact ? 'stage-slide compact' : 'stage-slide'}>
        <p className="stage-reference">{slide.reference}</p>
        <p className="stage-scripture">
          <VerseText text={slide.text} hideParagraphMark />
        </p>
      </article>
    );
  }
  return (
    <article className={compact ? 'stage-slide compact' : 'stage-slide'}>
      <h2 className="stage-title">{slide.title || 'Untitled slide'}</h2>
      {slide.subtitle ? <p className="stage-subtitle">{slide.subtitle}</p> : null}
      <p className="stage-body">{slide.body}</p>
    </article>
  );
}
