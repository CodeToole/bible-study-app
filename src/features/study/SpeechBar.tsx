import { Pause, Play, Square, Volume2, X } from 'lucide-react';
import { SPEECH_RATES, type SpeechRate, type SpeechStatus } from '../../hooks/useSpeechReader';

export type ListenSource = 'chapter' | 'selected' | 'highlighted';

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
  onSourceChange: (source: ListenSource) => void;
  onPlayPause: () => void;
  onStop: () => void;
  onRateChange: (rate: SpeechRate) => void;
  onVoiceChange: (voiceURI: string) => void;
  onClose: () => void;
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
  onSourceChange,
  onPlayPause,
  onStop,
  onRateChange,
  onVoiceChange,
  onClose,
}: SpeechBarProps) {
  const playing = status === 'playing';
  const statusText = !supported
    ? ''
    : error
      ? error
      : status === 'playing' && currentLabel
        ? `Reading ${currentLabel}…`
        : status === 'paused' && currentLabel
          ? `Paused at ${currentLabel}`
          : `Ready to read ${chapterLabel}`;

  return (
    <div className="speech-bar" role="region" aria-label="Voice reader">
      <div className="speech-bar-title">
        <Volume2 size={18} aria-hidden="true" />
        <span>Listen</span>
      </div>

      {!supported ? (
        <p className="speech-unsupported" role="status">
          This browser does not support built-in speech, so the voice reader is unavailable. Try the latest Chrome,
          Edge, or Safari.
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

          {voices.length > 0 ? (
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
    </div>
  );
}
