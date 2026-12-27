import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ExternalLink,
  EyeOff,
  Globe,
  Maximize,
  Monitor,
  MonitorUp,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Settings,
} from 'lucide-react';
import { resolveMediaUrl, type ResolvedMedia } from '../../services/mediaUrl';
import {
  DEFAULT_LOGO,
  LOGO_KEY,
  createOperatorSync,
  openAudienceWindow,
  readLogo,
  type LogoSettings,
  type OperatorSync,
  type OutputState,
} from '../../services/liveOutputSync';
import type { Slide } from '../../types/teach';
import { OutputStage, SlideStage } from './OutputStage';

export { SlideStage } from './OutputStage';

interface PresentationModeProps {
  title: string;
  slides: Slide[];
  startIndex: number;
  onExit: () => void;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function slideLabel(slide: Slide): string {
  if (slide.type === 'scripture') return slide.reference;
  if (slide.type === 'media') return slide.title || (resolveMediaUrl(slide.url)?.kind === 'youtube' ? 'YouTube video' : 'Website');
  return slide.title || 'Teaching note';
}

export function slideKind(slide: Slide): string {
  if (slide.type === 'scripture') return 'Scripture';
  if (slide.type === 'media') return resolveMediaUrl(slide.url)?.kind === 'youtube' ? 'YouTube' : 'Website';
  return 'Teaching note';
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
  const [railOpen, setRailOpen] = useState(true);
  const [operatorView, setOperatorView] = useState<'console' | 'podium'>('console');
  const [podiumFont, setPodiumFont] = useState(34);
  const [audienceConnected, setAudienceConnected] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const syncRef = useRef<OperatorSync | null>(null);
  const railActiveRef = useRef<HTMLButtonElement>(null);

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

  const openSecondMonitor = useCallback(() => {
    setPopupBlocked(!openAudienceWindow());
  }, []);

  // Second-monitor sync: publish every change of the live output.
  useEffect(() => {
    const sync = createOperatorSync((connected) => setAudienceConnected(connected));
    syncRef.current = sync;
    return () => {
      sync.close();
      syncRef.current = null;
    };
  }, []);

  useEffect(() => {
    syncRef.current?.publish({
      output,
      slide: slide ?? null,
      overlay,
      overlayLabel,
      logo,
      scheduleTitle: title,
      index,
      total: slides.length,
    });
  }, [output, slide, overlay, overlayLabel, logo, title, index, slides.length]);

  useEffect(() => {
    railActiveRef.current?.scrollIntoView({ block: 'nearest' });
  }, [index, railOpen]);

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
    <div className="presentation operator-console" ref={rootRef} role="dialog" aria-label="Presentation">
      <div className="presentation-top operator-top">
        <div className="operator-title">
          <button
            type="button"
            className="ghost light icon-button"
            onClick={() => setRailOpen((open) => !open)}
            aria-label={railOpen ? 'Hide schedule rail' : 'Show schedule rail'}
            aria-pressed={railOpen}
            title={railOpen ? 'Hide schedule rail' : 'Show schedule rail'}
          >
            {railOpen ? <PanelLeftClose size={16} aria-hidden="true" /> : <PanelLeftOpen size={16} aria-hidden="true" />}
          </button>
          <span className="operator-schedule-title">{title}</span>
        </div>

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
            title="Fade to black (B)"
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

        <div className="operator-view-toggle" role="group" aria-label="Operator view">
          <button
            type="button"
            className={operatorView === 'console' ? 'output-button active' : 'output-button'}
            aria-pressed={operatorView === 'console'}
            onClick={() => setOperatorView('console')}
          >
            Console View
          </button>
          <button
            type="button"
            className={operatorView === 'podium' ? 'output-button active' : 'output-button'}
            aria-pressed={operatorView === 'podium'}
            onClick={() => setOperatorView('podium')}
          >
            Podium View
          </button>
        </div>

        <div className="presentation-top-actions">
          <button
            type="button"
            className={audienceConnected ? 'output-button second-monitor connected' : 'output-button second-monitor'}
            onClick={openSecondMonitor}
            title={audienceConnected ? 'Audience window connected. Click to focus it.' : 'Open the Audience window for a second monitor'}
          >
            <MonitorUp size={16} aria-hidden="true" />
            Second Monitor
          </button>
          <span className={audienceConnected ? 'audience-badge connected' : 'audience-badge'} role="status">
            <span className="audience-dot" aria-hidden="true" />
            {audienceConnected ? 'Audience connected' : 'Audience not connected'}
          </span>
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
          <button type="button" className="ghost light" onClick={onExit} title="Exit (Esc)">
            Exit
          </button>
        </div>
      </div>

      {logoEditorOpen ? (
        <LogoEditor initial={logo} onCancel={() => setLogoEditorOpen(false)} onSave={saveLogo} />
      ) : null}

      {operatorView === 'podium' ? (
        <div className="operator-podium" aria-label="Podium View">
          <div className="operator-podium-main" style={{ fontSize: podiumFont }}>
            <div className="operator-podium-toolbar">
              <span>PODIUM MODE</span>
              <button type="button" className="output-button" onClick={() => setPodiumFont((size) => Math.max(22, size - 2))} aria-label="Decrease podium font">A−</button>
              <button type="button" className="output-button" onClick={() => setPodiumFont((size) => Math.min(56, size + 2))} aria-label="Increase podium font">A+</button>
            </div>
            {slide ? (
              <SlideStage slide={slide} />
            ) : (
              <p>This schedule has no slides.</p>
            )}
            <div className="operator-podium-notes">
              <span className="operator-notes-label">Speaker notes</span>
              <p>{slide?.speakerNotes ? slide.speakerNotes : 'No speaker notes for this slide.'}</p>
            </div>
          </div>
          <aside className="operator-podium-next" aria-label="Next slide">
            <span className="operator-notes-label">Next slide</span>
            {slides[index + 1] ? (
              <>
                <strong>{slideLabel(slides[index + 1])}</strong>
                <SlideStage slide={slides[index + 1]} compact />
              </>
            ) : (
              <p>End of schedule.</p>
            )}
            <div className="operator-podium-nav">
              <button type="button" className="output-button" disabled={index <= 0} onClick={() => go(index - 1)}>Previous</button>
              <button type="button" className="output-button active" disabled={index >= slides.length - 1} onClick={() => go(index + 1)}>Next</button>
            </div>
            <p className="operator-podium-hint">The Audience window keeps showing the live projection.</p>
          </aside>
        </div>
      ) : (
      <div className={railOpen ? 'operator-body with-rail' : 'operator-body'}>
        {railOpen ? (
          <aside className="schedule-rail" aria-label="Schedule slide rail">
            <h3>Schedule</h3>
            <ol>
              {slides.map((item, itemIndex) => {
                const active = itemIndex === index;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      ref={active ? railActiveRef : undefined}
                      className={active ? 'rail-slide active' : 'rail-slide'}
                      aria-current={active ? 'true' : undefined}
                      onClick={() => go(itemIndex)}
                      title="Send this slide live"
                    >
                      <span className="rail-thumb">
                        <SlideStage slide={item} compact />
                      </span>
                      <span className="rail-meta">
                        <span className="slide-index">{itemIndex + 1}</span>
                        <span className="rail-label">{slideLabel(item)}</span>
                        <span className="rail-kind">{slideKind(item)}</span>
                      </span>
                      {active ? <span className="rail-live-tag">{output === 'live' && !overlay ? 'LIVE' : 'SELECTED'}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ol>
            {slides.length === 0 ? <p className="rail-empty">No slides in this schedule.</p> : null}
          </aside>
        ) : null}

        <div className="operator-stage-column">
          <OutputStage
            state={{ output, slide: slide ?? null, overlay, overlayLabel, logo }}
          />
          <div className="operator-notes" aria-label="Speaker notes">
            <span className="operator-notes-label">Speaker notes</span>
            <p>{slide?.speakerNotes ? slide.speakerNotes : 'No speaker notes for this slide.'}</p>
          </div>
        </div>
      </div>
      )}

      <div className="presentation-controls">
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
        {popupBlocked ? (
          <span className="media-error" role="alert">
            The browser blocked the Audience window. Allow pop-ups for this site and try again.
          </span>
        ) : null}
      </div>
      {urlError ? <p className="media-error" role="alert">{urlError}</p> : null}

      <div className="presentation-bottom">
        <span>{slides.length === 0 ? '0 / 0' : `${index + 1} / ${slides.length}`}</span>
        <span className="presentation-help">
          Left/Right arrows or Space to move · F fullscreen · L logo · B black · C clear · W web · Esc exit
        </span>
        <span className="presentation-help">{output === 'live' ? (webActive ? 'Web / Media live' : 'Live') : output === 'logo' ? 'Logo' : output === 'black' ? 'Black' : 'Clear'}</span>
      </div>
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
