import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, Globe } from 'lucide-react';
import { VerseText } from '../../components/VerseText';
import { resolveMediaUrl, type ResolvedMedia } from '../../services/mediaUrl';
import type { LiveOutputState, LogoSettings } from '../../services/liveOutputSync';
import type { Slide } from '../../types/teach';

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

export function MediaFrame({ media, label, showNote = true }: { media: ResolvedMedia; label: string; showNote?: boolean }) {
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
      {showNote && media.kind === 'web' ? (
        <p className="media-frame-note">
          Some websites block being shown inside another page. If this stays blank, use “Open in new tab”.
        </p>
      ) : null}
    </div>
  );
}

export function LogoScreen({ logo }: { logo: LogoSettings }) {
  return (
    <>
      <div className="logo-mark" aria-hidden="true">
        <BookOpen size={72} />
      </div>
      <p className="logo-title">{logo.title}</p>
      {logo.subtitle ? <p className="logo-subtitle">{logo.subtitle}</p> : null}
    </>
  );
}

const FADE_MS = 450;

interface FadeItem {
  key: string;
  node: ReactNode;
}

/**
 * Crossfades between slide contents. The outgoing content stays mounted for the
 * fade, except media (iframes), which unmount immediately so audio stops.
 */
function SlideCrossfade({ itemKey, media, children }: { itemKey: string; media: boolean; children: ReactNode }) {
  const [current, setCurrent] = useState<FadeItem & { media: boolean }>({ key: itemKey, node: children, media });
  const [previous, setPrevious] = useState<FadeItem | null>(null);
  const [entering, setEntering] = useState(false);
  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    const shown = currentRef.current;
    if (shown.key === itemKey) {
      // Same slide: keep content fresh without restarting the fade.
      setCurrent({ key: itemKey, node: children, media });
      return;
    }
    setPrevious(shown.media ? null : { key: shown.key, node: shown.node });
    setCurrent({ key: itemKey, node: children, media });
    setEntering(true);
    const frame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setEntering(false));
    });
    const timer = window.setTimeout(() => setPrevious(null), FADE_MS + 50);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
    // children changes are handled by the same-key branch above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemKey]);

  useEffect(() => {
    if (currentRef.current.key === itemKey) setCurrent({ key: itemKey, node: children, media });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, media]);

  return (
    <>
      {previous ? (
        <div className="slide-fade previous" key={`prev-${previous.key}`} aria-hidden="true">
          {previous.node}
        </div>
      ) : null}
      <div className={entering ? 'slide-fade entering' : 'slide-fade'} key={`cur-${current.key}`}>
        {current.node}
      </div>
    </>
  );
}

interface OutputStageProps {
  state: Pick<LiveOutputState, 'output' | 'slide' | 'overlay' | 'overlayLabel' | 'logo'>;
  /** Audience window: hide operator-only hints and fill the screen edge to edge. */
  audience?: boolean;
  emptyMessage?: string;
}

/** The projected stage: current slide / website, with Logo, Clear and Black layers fading over it. */
export function OutputStage({ state, audience = false, emptyMessage = 'This schedule has no slides.' }: OutputStageProps) {
  const { output, slide, overlay, overlayLabel, logo } = state;
  const live = output === 'live';
  const slideMedia = slide?.type === 'media' ? resolveMediaUrl(slide.url) : null;

  let itemKey = 'empty';
  let isMedia = false;
  let content: ReactNode;
  if (overlay) {
    itemKey = `overlay:${overlay.embedUrl}`;
    isMedia = true;
    content = <MediaFrame media={overlay} label={overlayLabel || (overlay.kind === 'youtube' ? 'YouTube video' : 'Website')} showNote={!audience} />;
  } else if (!slide) {
    content = <p>{emptyMessage}</p>;
  } else if (slide.type === 'media') {
    itemKey = `media:${slide.id}:${slide.url}`;
    isMedia = slideMedia !== null;
    content = slideMedia ? (
      <MediaFrame media={slideMedia} label={slide.title || (slideMedia.kind === 'youtube' ? 'YouTube video' : 'Website')} showNote={!audience} />
    ) : (
      <p>This media slide has no valid web address.</p>
    );
  } else {
    itemKey = `slide:${slide.id}`;
    content = <SlideStage slide={slide} />;
  }

  return (
    <div className={audience ? 'presentation-stage audience-stage' : 'presentation-stage'}>
      <div className={live ? 'stage-layer visible' : 'stage-layer'} aria-hidden={!live}>
        {/* Media is only mounted while live, so Black / Logo / Clear stop audio immediately. */}
        {live || !isMedia ? (
          <SlideCrossfade itemKey={itemKey} media={isMedia}>
            {content}
          </SlideCrossfade>
        ) : null}
      </div>
      <div className={output === 'logo' ? 'stage-layer logo-screen visible' : 'stage-layer logo-screen'} aria-hidden={output !== 'logo'}>
        <LogoScreen logo={logo} />
      </div>
      <div className={output === 'clear' ? 'stage-layer clear-screen visible' : 'stage-layer clear-screen'} aria-hidden={output !== 'clear'} />
      <div className={output === 'black' ? 'stage-layer black-screen visible' : 'stage-layer black-screen'} aria-hidden={output !== 'black'} />
    </div>
  );
}
