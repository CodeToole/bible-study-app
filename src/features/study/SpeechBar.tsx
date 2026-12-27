import { AlertTriangle, Pause, Play, Square, Volume2, X } from 'lucide-react';
import { SPEECH_RATES, type SpeechRate, type SpeechStatus } from '../../hooks/useSpeechReader';
import { KOKORO_VOICES, type KokoroLoadState } from '../../hooks/useKokoroReader';
import type { VoiceEngine } from '../../hooks/useStudyVoiceReader';
import type { KokoroBackend } from './kokoro/kokoroProtocol';

export type ListenSource = 'chapter' | 'selected' | 'highlighted';

export const KOKORO_WARNING =
  'This uses more processing power. It works best on computers and higher-end phones. On some phones it may be slow or fail.';

interface SpeechBarProps {
  supported: boolean;
  status: SpeechStatus;
  rate: SpeechRate;
  voiceURI: string;
  voices: SpeechSynthesisVoice[];
  currentLabel: string | null;
  error: string | null;
  source: ListenSource;
  chapterLabel: string;
  selectionLabel: string | null;
  hasHighlights: boolean;
  engine: VoiceEngine;
  notice: string | null;
  kokoro: {
    loadState: KokoroLoadState;
    backend: KokoroBackend | null;
    cached: boolean;
    progress: number | null;
    message: string | null;
    voice: string;
    preparing: boolean;
  };
  onEngineChange: (engine: VoiceEngine) => void;
  onKokoroVoiceChange: (voice: string) => void;
  onDismissNotice: () => void;
  onSourceChange: (source: ListenSource) => void;
  onPlayPause: () => void;
  onStop: () => void;
  onRateChange: (rate: SpeechRate) => void;
  onVoiceChange: (voiceURI: string) => void;
  onClose: () => void;
}

function backendLabel(backend: KokoroBackend | null): string {
  if (backend === 'webgpu') return 'WebGPU';
  if (backend === 'wasm') return 'WASM';
  return '';
}

/** Compact navy + gold audio control bar docked at the top of the Study Mode reader. */
export function SpeechBar({
  supported,
  status,
  rate,
  voiceURI,
  voices,
  currentLabel,
  error,
  source,
  chapterLabel,
  selectionLabel,
  hasHighlights,
  engine,
  notice,
  kokoro,
  onEngineChange,
  onKokoroVoiceChange,
  onDismissNotice,
  onSourceChange,
  onPlayPause,
  onStop,
  onRateChange,
  onVoiceChange,
  onClose,
}: SpeechBarProps) {
  const playing = status === 'playing';
  const kokoroSelected = engine === 'kokoro';
  const kokoroLoading = kokoroSelected && kokoro.loadState === 'loading';
  const statusText = !supported
    ? ''
    : error
      ? error
      : kokoroLoading && playing
        ? 'Waiting for the higher-quality voice to finish loading…'
        : kokoroSelected && kokoro.preparing && playing && currentLabel
          ? `Preparing ${currentLabel}…`
          : status === 'playing' && currentLabel
            ? `Reading ${currentLabel}…`
            : status === 'paused' && currentLabel
              ? `Paused at ${currentLabel}`
              : `Ready to read ${chapterLabel}`;

  const backend = backendLabel(kokoro.backend);
  const kokoroStateText =
    kokoro.loadState === 'ready'
      ? `Higher-quality voice ready${backend ? ` · ${backend}` : ''}${kokoro.cached ? ' · loaded from cache' : ' · saved for offline use'}`
      : kokoro.loadState === 'loading'
        ? `${kokoro.message ?? 'Loading the higher-quality voice…'}${backend && !kokoro.message?.includes(backend) ? ` · ${backend}` : ''}`
        : kokoro.loadState === 'failed'
          ? 'Higher-quality voice unavailable'
          : 'Higher-quality voice not loaded yet';

  return (
    <div className="speech-bar" role="region" aria-label="Voice reader">
      <div className="speech-bar-title">
        <Volume2 size={18} aria-hidden="true" />
        <span>Listen</span>
      </div>

      <label className="speech-field speech-engine">
            <span>Voice type</span>
            <select
              value={engine}
              onChange={(event) => onEngineChange(event.target.value as VoiceEngine)}
              aria-label="Voice type"
            >
              <option value="browser">Browser voice (default)</option>
              <option value="kokoro">Higher quality voice (experimental)</option>
            </select>
          </label>

      {!supported ? (
        <p className="speech-unsupported" role="status">
          This browser does not support built-in speech. Choose “Higher quality voice (experimental)” to listen, or try the
          latest Chrome, Edge, or Safari.
        </p>
      ) : (
        <>
          <div className="speech-controls" role="group" aria-label="Playback controls">
            <button
              type="button"
              className="speech-play"
              onClick={onPlayPause}
              aria-label={playing ? 'Pause' : status === 'paused' ? 'Resume' : 'Play'}
              title={playing ? 'Pause' : status === 'paused' ? 'Resume' : 'Play'}
            >
              {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
              <span>{playing ? 'Pause' : status === 'paused' ? 'Resume' : 'Play'}</span>
            </button>
            <button
              type="button"
              className="speech-stop"
              onClick={onStop}
              disabled={status === 'idle'}
              aria-label="Stop"
              title="Stop"
            >
              <Square size={16} aria-hidden="true" />
              <span>Stop</span>
            </button>
          </div>

          <div className="speech-sources" role="group" aria-label="What to read">
            <button
              type="button"
              className={source === 'chapter' ? 'speech-source active' : 'speech-source'}
              aria-pressed={source === 'chapter'}
              onClick={() => onSourceChange('chapter')}
            >
              Chapter
            </button>
            {selectionLabel ? (
              <button
                type="button"
                className={source === 'selected' ? 'speech-source active' : 'speech-source'}
                aria-pressed={source === 'selected'}
                onClick={() => onSourceChange('selected')}
              >
                {selectionLabel}
              </button>
            ) : null}
            {hasHighlights ? (
              <button
                type="button"
                className={source === 'highlighted' ? 'speech-source active' : 'speech-source'}
                aria-pressed={source === 'highlighted'}
                onClick={() => onSourceChange('highlighted')}
              >
                Highlighted
              </button>
            ) : null}
          </div>

          <label className="speech-field">
            <span>Speed</span>
            <select
              value={String(rate)}
              onChange={(event) => onRateChange(Number(event.target.value) as SpeechRate)}
              aria-label="Reading speed"
            >
              {SPEECH_RATES.map((value) => (
                <option key={value} value={String(value)}>
                  {value}x
                </option>
              ))}
            </select>
          </label>

          {kokoroSelected ? (
            <label className="speech-field speech-voice">
              <span>Voice</span>
              <select
                value={kokoro.voice}
                onChange={(event) => onKokoroVoiceChange(event.target.value)}
                aria-label="Higher-quality reading voice"
              >
                {KOKORO_VOICES.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.label}
                  </option>
                ))}
              </select>
            </label>
          ) : voices.length > 0 ? (
            <label className="speech-field speech-voice">
              <span>Voice</span>
              <select value={voiceURI} onChange={(event) => onVoiceChange(event.target.value)} aria-label="Reading voice">
                <option value="">Default voice</option>
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <p className={error ? 'speech-status error' : 'speech-status'} role="status" aria-live="polite">
            {statusText}
          </p>
        </>
      )}

      <button type="button" className="speech-close" onClick={onClose} aria-label="Close voice reader" title="Close">
        <X size={16} aria-hidden="true" />
      </button>

      {supported && kokoroSelected ? (
        <div className="speech-kokoro-panel">
          <p className="speech-kokoro-warning" role="note">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>
              <strong>{KOKORO_WARNING}</strong> The first use downloads the voice model (about 90–330 MB, depending on
              your device); it is cached afterward so later listening works offline.
            </span>
          </p>
          <div className="speech-kokoro-progress" role="status" aria-live="polite">
            <span className={`speech-kokoro-dot ${kokoro.loadState}`} aria-hidden="true" />
            <span>{kokoroStateText}</span>
          </div>
          {kokoro.loadState === 'loading' ? (
            <div
              className={kokoro.progress === null ? 'speech-kokoro-meter indeterminate' : 'speech-kokoro-meter'}
              role="progressbar"
              aria-label="Voice model download progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={kokoro.progress ?? undefined}
            >
              <div className="speech-kokoro-meter-fill" style={{ width: `${kokoro.progress ?? 30}%` }} />
            </div>
          ) : null}
        </div>
      ) : null}

      {notice ? (
        <div className="speech-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="speech-notice-dismiss" onClick={onDismissNotice} aria-label="Dismiss notice">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
