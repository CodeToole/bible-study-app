import { useEffect, useState } from 'react';
import {
  createAudienceSync,
  idleLiveState,
  type LiveOutputState,
} from '../../services/liveOutputSync';
import { OutputStage } from './OutputStage';

const HINT_MS = 6000;

/**
 * Second-monitor Audience Output (?view=output). No sign-in, no toolbars:
 * it mirrors whatever the Go Live operator console sends.
 */
export function AudienceOutputView() {
  const [state, setState] = useState<LiveOutputState>(idleLiveState);
  const [hintVisible, setHintVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    document.title = 'Audience Output · Bible Study App';
    document.body.classList.add('audience-output-body');
    const sync = createAudienceSync(setState);
    return () => {
      sync.close();
      document.body.classList.remove('audience-output-body');
    };
  }, []);

  useEffect(() => {
    const toggle = () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else void document.documentElement.requestFullscreen().catch(() => undefined);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        toggle();
      }
    };
    const onDoubleClick = () => toggle();
    const onFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setFullscreen(active);
      if (active) setHintVisible(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('dblclick', onDoubleClick);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('dblclick', onDoubleClick);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  // Hide the hint after a few seconds, and again shortly after the mouse stops moving.
  useEffect(() => {
    if (fullscreen) return;
    let timer = window.setTimeout(() => setHintVisible(false), HINT_MS);
    const onMove = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHintVisible(false), HINT_MS);
    };
    window.addEventListener('mousemove', onMove);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', onMove);
    };
  }, [fullscreen]);

  return (
    <div className="audience-output" aria-label="Audience output">
      <OutputStage state={state} audience emptyMessage="" />
      {!fullscreen ? (
        <div className={hintVisible ? 'audience-hint visible' : 'audience-hint'} aria-hidden={!hintVisible}>
          Double-click or press F for fullscreen
        </div>
      ) : null}
    </div>
  );
}
