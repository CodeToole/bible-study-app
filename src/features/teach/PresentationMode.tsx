import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ExternalLink,
  EyeOff,
  Globe,
  Maximize,
  Monitor,
  Moon,
  Radio,
  Settings,
} from 'lucide-react';
import { VerseText } from '../../components/VerseText';
import { resolveMediaUrl, type ResolvedMedia } from '../../services/mediaUrl';
import type { Slide } from '../../types/teach';

interface PresentationModeProps {
  title: string;
  slides: Slide[];
  startIndex: number;
  onExit: () => void;
}

/** What the audience sees on the stage, like EasyWorship's output buttons. */
type OutputState = 'live' | 'logo' | 'black' | 'clear';

interface LogoSettings {
  title: string;
  subtitle: string;
}

const LOGO_KEY = 'bible-study-logo-screen';
const DEFAULT_LOGO: LogoSettings = { title: 'Bible Study', subtitle: '' };

function readLogo(): LogoSettings {
  try {
    const raw = localStorage.getItem(LOGO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LogoSettings>;
      return {
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : DEFAULT_LOGO.title,
        subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
      };
    }
  } catch {
    // Ignore unreadable storage.
  }
  return DEFAULT_LOGO;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function PresentationMode({ title, slides, startIndex, onExit }: PresentationModeProps) {
  const [index, setIndex] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(slides.length - 1, 0)));
  const [output, setOutput] = useState<OutputState>('live');
  /** Website/YouTube shown over the slides from the toolbar (null = show the current slide). */
  const [overlay, setOverlay] = useState<ResolvedMedia | null>(null);
  const [overlayLabel, setOverlayLabel] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [logo, setLogo] = useState<LogoSettings>(readLogo);
  const [logoEditorOpen, setLogoEditorOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  const slide = slides[index];
  const slideMedia = slide?.type === 'media' ? resolveMediaUrl(slide.url) : null;
  /** Media currently tied to the live output: toolbar overlay first, otherwise a media slide. */
  const activeMedia = overlay ?? slideMedia;
  const activeMediaUrl = overlay ? overlay.url : slide?.type === 'media' ? slide.url : '';

  const go = useCallback(
    (next: number) => {
      if (slides.length === 0) return;
      setIndex(Math.min(Math.max(next, 0), slides.length - 1));
      // Moving to another slide leaves any toolbar website overlay.
      setOverlay(null);
      setOutput('live');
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

  const showMedia = useCallback((raw: string, label = ''): boolean => {
    const resolved = resolveMediaUrl(raw);
    if (!resolved) {
      setUrlError('Enter a valid website or YouTube address.');
      return false;
    }
    setUrlError(null);
    setOverlay(resolved);
    setOverlayLabel(label);
    setOutput('live');
    return true;
  }, []);

  const toggleWeb = useCallback(() => {
    if (overlay) {
      setOverlay(null);
      setOutput('live');
      return;
    }
    if (slideMedia) {
      // A media slide is already on stage: make sure it is live.
      setOutput('live');
      return;
    }
    if (urlInput.trim()) {
      showMedia(urlInput);
      return;
    }
    urlRef.current?.focus();
  }, [overlay, showMedia, slideMedia, urlInput]);

  const toggleOutput = useCallback((next: OutputState) => {
    setOutput((current) => (current === next ? 'live' : next));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (logoEditorOpen) {
          setLogoEditorOpen(false);
          return;
        }
        onExit();
        return;
      }
      // Never treat typing in the URL field or any text field as a shortcut.
      if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;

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
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        toggleFullscreen();
      } else if (event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        toggleOutput('black');
      } else if (event.key === 'c' || event.key === 'C') {
        event.preventDefault();
        toggleOutput('clear');
      } else if (event.key === 'l' || event.key === 'L') {
        event.preventDefault();
        toggleOutput('logo');
      } else if (event.key === 'w' || event.key === 'W') {
        event.preventDefault();
        toggleWeb();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, index, logoEditorOpen, onExit, slides.length, toggleFullscreen, toggleOutput, toggleWeb]);

  useEffect(() => {
    const node = rootRef.current;
    if (node && !document.fullscreenElement) {
      void node.requestFullscreen().catch(() => undefined);
    }
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  function submitUrl(event: FormEvent) {
    event.preventDefault();
    if (showMedia(urlInput)) {
      urlRef.current?.blur();
    }
  }

  function openInNewTab() {
    const target = resolveMediaUrl(urlInput.trim() ? urlInput : activeMediaUrl);
    if (!target) {
      setUrlError('Enter a valid website or YouTube address.');
      return;
    }
    setUrlError(null);
    window.open(target.url, '_blank', 'noopener,noreferrer');
  }

  function saveLogo(next: LogoSettings) {
    const clean = { title: next.title.trim() || DEFAULT_LOGO.title, subtitle: next.subtitle.trim() };
    setLogo(clean);
    try {
      localStorage.setItem(LOGO_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage failures.
    }
    setLogoEditorOpen(false);
  }

  const webActive = output === 'live' && activeMedia !== null;

  return (
    <div className="presentation" ref={rootRef} role="dialog" aria-label="Presentation">
      <div className="presentation-top">
        <span>{title}</span>
        <div className="presentation-top-actions">
          <button
            type="button"
            className="ghost light icon-button"
            onClick={() => setLogoEditorOpen((open) => !open)}
            aria-label="Logo screen settings"
            title="Logo screen settings"
          >
            <Settings size={16} aria-hidden="true" />
          </button>
          <button type="button" className="ghost light" onClick={toggleFullscreen} aria-label="Toggle fullscreen" title="Fullscreen (F)">
            <Maximize size={16} aria-hidden="true" />
          </button>
          <button type="button" className="ghost light" onClick={onExit}>
            Exit
          </button>
        </div>
      </div>

      {logoEditorOpen ? (
        <LogoEditor initial={logo} onCancel={() => setLogoEditorOpen(false)} onSave={saveLogo} />
      ) : null}

      <div className="presentation-stage">
        <div className={output === 'live' ? 'stage-layer visible' : 'stage-layer'} aria-hidden={output !== 'live'}>
          {output !== 'live' ? null : overlay ? (
            <MediaFrame media={overlay} label={overlayLabel || (overlay.kind === 'youtube' ? 'YouTube video' : 'Website')} />
          ) : !slide ? (
            <p>This schedule has no slides.</p>
          ) : slide.type === 'media' ? (
            slideMedia ? (
              <MediaFrame media={slideMedia} label={slide.title || (slideMedia.kind === 'youtube' ? 'YouTube video' : 'Website')} />
            ) : (
              <p>This media slide has no valid web address.</p>
            )
          ) : (
            <SlideStage slide={slide} />
          )}
        </div>
        <div className={output === 'logo' ? 'stage-layer logo-screen visible' : 'stage-layer logo-screen'} aria-hidden={output !== 'logo'}>
          <div className="logo-mark" aria-hidden="true">
            <BookOpen size={72} />
          </div>
          <p className="logo-title">{logo.title}</p>
          {logo.subtitle ? <p className="logo-subtitle">{logo.subtitle}</p> : null}
        </div>
        <div className={output === 'clear' ? 'stage-layer clear-screen visible' : 'stage-layer clear-screen'} aria-hidden={output !== 'clear'} />
        <div className={output === 'black' ? 'stage-layer black-screen visible' : 'stage-layer black-screen'} aria-hidden={output !== 'black'} />
      </div>

      <div className="presentation-controls">
        <div className="output-controls" role="group" aria-label="Output">
          <button
            type="button"
            className={output === 'live' && !webActive ? 'output-button live active' : 'output-button live'}
            aria-pressed={output === 'live'}
            onClick={() => setOutput('live')}
            title="Show the current slide or website"
          >
            <Radio size={16} aria-hidden="true" />
            Live
          </button>
          <button
            type="button"
            className={output === 'logo' ? 'output-button active' : 'output-button'}
            aria-pressed={output === 'logo'}
            onClick={() => toggleOutput('logo')}
            title="Logo screen (L)"
          >
            <Monitor size={16} aria-hidden="true" />
            Logo
          </button>
          <button
            type="button"
            className={output === 'black' ? 'output-button active' : 'output-button'}
            aria-pressed={output === 'black'}
            onClick={() => toggleOutput('black')}
            title="Black screen (B)"
          >
            <Moon size={16} aria-hidden="true" />
            Black
          </button>
          <button
            type="button"
            className={output === 'clear' ? 'output-button active' : 'output-button'}
            aria-pressed={output === 'clear'}
            onClick={() => toggleOutput('clear')}
            title="Clear the stage (C)"
          >
            <EyeOff size={16} aria-hidden="true" />
            Clear
          </button>
          <button
            type="button"
            className={webActive ? 'output-button active' : 'output-button'}
            aria-pressed={webActive}
            onClick={toggleWeb}
            title="Show or hide a website or YouTube video (W)"
          >
            <Globe size={16} aria-hidden="true" />
            Web / Media
          </button>
        </div>
        <form className="media-form" onSubmit={submitUrl}>
          <input
            ref={urlRef}
            type="text"
            inputMode="url"
            value={urlInput}
            placeholder="YouTube or website URL"
            aria-label="Website or YouTube URL"
            onChange={(event) => {
              setUrlInput(event.target.value);
              setUrlError(null);
            }}
          />
          <button type="submit" className="output-button" disabled={urlInput.trim().length === 0}>
            Show
          </button>
          <button type="button" className="output-button" onClick={openInNewTab} title="Open in a new browser tab">
            <ExternalLink size={16} aria-hidden="true" />
            Open in new tab
          </button>
        </form>
        {overlay ? (
          <button type="button" className="output-button" onClick={() => setOverlay(null)}>
            Back to slides
          </button>
        ) : null}
      </div>
      {urlError ? <p className="media-error" role="alert">{urlError}</p> : null}

      <div className="presentation-bottom">
        <span>{slides.length === 0 ? '0 / 0' : `${index + 1} / ${slides.length}`}</span>
        <span className="presentation-help">
          Left/Right arrows or Space to move · F fullscreen · L logo · B black · C clear · W web · Esc exit
        </span>
        {slide?.speakerNotes ? <p className="speaker-notes">{slide.speakerNotes}</p> : null}
      </div>
    </div>
  );
}

function MediaFrame({ media, label }: { media: ResolvedMedia; label: string }) {
  return (
    <div className="media-frame">
      <iframe
        key={media.embedUrl}
        src={media.embedUrl}
        title={label}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
      {media.kind === 'web' ? (
        <p className="media-frame-note">
          Some websites block being shown inside another page. If this stays blank, use “Open in new tab”.
        </p>
      ) : null}
    </div>
  );
}

function LogoEditor({
  initial,
  onCancel,
  onSave,
}: {
  initial: LogoSettings;
  onCancel: () => void;
  onSave: (next: LogoSettings) => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <form
      className="logo-editor"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <label>
        Logo screen title
        <input value={draft.title} placeholder="Bible Study" onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
      </label>
      <label>
        Subtitle (optional)
        <input value={draft.subtitle} onChange={(event) => setDraft({ ...draft, subtitle: event.target.value })} />
      </label>
      <div className="row end">
        <button type="button" className="ghost light" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="output-button active">
          Save
        </button>
      </div>
    </form>
  );
}

export function SlideStage({ slide, compact = false }: { slide: Slide; compact?: boolean }) {
  if (slide.type === 'scripture') {
    return (
      <article className={compact ? 'stage-slide compact' : 'stage-slide'}>
        <p className="stage-reference">{slide.reference}</p>
        <p className="stage-scripture">
          <VerseText text={slide.text} />
        </p>
      </article>
    );
  }
  if (slide.type === 'media') {
    const media = resolveMediaUrl(slide.url);
    return (
      <article className={compact ? 'stage-slide compact media-slide-preview' : 'stage-slide media-slide-preview'}>
        <Globe size={compact ? 32 : 56} aria-hidden="true" />
        <h2 className="stage-title">{slide.title || (media?.kind === 'youtube' ? 'YouTube video' : 'Website')}</h2>
        <p className="stage-subtitle media-url">{slide.url}</p>
        <p className="stage-subtitle">{media?.kind === 'youtube' ? 'YouTube' : 'Website'} · shown on stage in Go Live</p>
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
