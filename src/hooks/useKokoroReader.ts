import { useCallback, useEffect, useRef, useState } from 'react';
import { chunkVerseText, type SpeechRate, type SpeechStatus, type SpeechVerse } from './useSpeechReader';
import type { KokoroBackend } from '../features/study/kokoro/kokoroProtocol';

type KokoroEngine = typeof import('../features/study/kokoro/kokoroEngine');

export type KokoroLoadState = 'idle' | 'loading' | 'ready' | 'failed';

export interface KokoroVoiceOption {
  id: string;
  label: string;
}

/** Curated English Kokoro voices (Apache-2.0 model onnx-community/Kokoro-82M-v1.0-ONNX). */
export const KOKORO_VOICES: KokoroVoiceOption[] = [
  { id: 'af_heart', label: 'Heart (US, female)' },
  { id: 'af_bella', label: 'Bella (US, female)' },
  { id: 'af_nicole', label: 'Nicole (US, female)' },
  { id: 'af_sarah', label: 'Sarah (US, female)' },
  { id: 'af_sky', label: 'Sky (US, female)' },
  { id: 'am_michael', label: 'Michael (US, male)' },
  { id: 'am_adam', label: 'Adam (US, male)' },
  { id: 'am_fenrir', label: 'Fenrir (US, male)' },
  { id: 'am_puck', label: 'Puck (US, male)' },
  { id: 'bf_emma', label: 'Emma (UK, female)' },
  { id: 'bf_isabella', label: 'Isabella (UK, female)' },
  { id: 'bm_george', label: 'George (UK, male)' },
  { id: 'bm_daniel', label: 'Daniel (UK, male)' },
  { id: 'bm_fable', label: 'Fable (UK, male)' },
];

const KOKORO_VOICE_KEY = 'bible-study-kokoro-voice';

function readStoredKokoroVoice(): string {
  try {
    const value = window.localStorage.getItem(KOKORO_VOICE_KEY) ?? '';
    if (KOKORO_VOICES.some((voice) => voice.id === value)) return value;
  } catch {
    // Storage unavailable; use the default voice.
  }
  return 'af_heart';
}

interface Piece {
  verseIndex: number;
  text: string;
}

interface Clip {
  url: string;
}

/** Kokoro handles moderately long inputs; keep pieces short so audio starts quickly. */
const KOKORO_CHUNK = 220;

function buildPieces(verses: SpeechVerse[]): Piece[] {
  const pieces: Piece[] = [];
  verses.forEach((verse, verseIndex) => {
    for (const text of chunkVerseText(verse.text, KOKORO_CHUNK)) pieces.push({ verseIndex, text });
  });
  return pieces;
}

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/** 1 sample of silence, used to unlock audio playback inside the click gesture (Safari/iOS). */
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

export interface KokoroFailure {
  /** Verses not yet finished, starting with the verse that was being read. */
  remaining: SpeechVerse[];
  /** True if playback had been requested (so the browser voice should continue it). */
  wasActive: boolean;
  reason: string;
}

/**
 * Verse-by-verse reader driven by Kokoro TTS in a Web Worker.
 * Audio is generated at normal speed and played with playbackRate, so speed changes are instant.
 */
export function useKokoroReader(options: {
  rate: SpeechRate;
  onFailure: (failure: KokoroFailure) => void;
}) {
  const [loadState, setLoadState] = useState<KokoroLoadState>('idle');
  const [backend, setBackend] = useState<KokoroBackend | null>(null);
  const [cached, setCached] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [loadMessage, setLoadMessage] = useState<string | null>(null);
  const [status, setStatusState] = useState<SpeechStatus>('idle');
  const [currentVerse, setCurrentVerse] = useState<number | null>(null);
  const [currentLabel, setCurrentLabel] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [voice, setVoiceState] = useState<string>(readStoredKokoroVoice);

  const engineRef = useRef<KokoroEngine | null>(null);
  const loadStateRef = useRef<KokoroLoadState>('idle');
  const statusRef = useRef<SpeechStatus>('idle');
  const rateRef = useRef(options.rate);
  const voiceRef = useRef(voice);
  const onFailureRef = useRef(options.onFailure);
  onFailureRef.current = options.onFailure;

  const versesRef = useRef<SpeechVerse[]>([]);
  const piecesRef = useRef<Piece[]>([]);
  const pieceIndexRef = useRef(0);
  const sessionRef = useRef(0);
  const clipsRef = useRef<Map<number, Promise<Clip>>>(new Map());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUnlockedRef = useRef(false);
  const currentUrlRef = useRef<string | null>(null);
  /** Play was requested while the model was still loading. */
  const pendingStartRef = useRef(false);
  /** Paused while waiting for the model; Resume should start from the beginning. */
  const pausedBeforeStartRef = useRef(false);

  const setStatus = useCallback((next: SpeechStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const setLoad = useCallback((next: KokoroLoadState) => {
    loadStateRef.current = next;
    setLoadState(next);
  }, []);

  const releaseClips = useCallback(() => {
    for (const clip of clipsRef.current.values()) {
      clip.then((value) => URL.revokeObjectURL(value.url)).catch(() => undefined);
    }
    clipsRef.current = new Map();
  }, []);

  const stopAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
    }
    currentUrlRef.current = null;
  }, []);

  const finish = useCallback(() => {
    setStatus('idle');
    setCurrentVerse(null);
    setCurrentLabel(null);
    setPreparing(false);
    pendingStartRef.current = false;
    versesRef.current = [];
    piecesRef.current = [];
    pieceIndexRef.current = 0;
    releaseClips();
  }, [releaseClips, setStatus]);

  const remainingVerses = useCallback((): SpeechVerse[] => {
    const pieces = piecesRef.current;
    const index = pieceIndexRef.current;
    if (index >= pieces.length) return [];
    return versesRef.current.slice(pieces[index].verseIndex);
  }, []);

  const fail = useCallback(
    (reason: string) => {
      const wasActive = statusRef.current !== 'idle' || pendingStartRef.current;
      const remaining = pendingStartRef.current && statusRef.current === 'idle' ? versesRef.current : remainingVerses();
      sessionRef.current += 1;
      stopAudio();
      finish();
      setLoad('failed');
      onFailureRef.current({ remaining, wasActive, reason });
    },
    [finish, remainingVerses, setLoad, stopAudio],
  );

  /** Lazy-load the engine module and start the worker + model download. */
  const load = useCallback(async () => {
    if (loadStateRef.current === 'ready' || loadStateRef.current === 'loading') return;
    setLoad('loading');
    setProgress(null);
    setLoadMessage('Preparing the higher-quality voice…');
    try {
      const engine = engineRef.current ?? (await import('../features/study/kokoro/kokoroEngine'));
      engineRef.current = engine;
      engine.onKokoroProgress((info) => {
        setBackend(info.backend);
        if (info.message) {
          setLoadMessage(info.message);
          setProgress(null);
        } else if (info.percent !== null) {
          setProgress(info.percent);
          const mb = (bytes: number) => Math.round(bytes / (1024 * 1024));
          setLoadMessage(
            info.total > 0
              ? `Downloading voice model… ${info.percent}% (${mb(info.loaded)} of ${mb(info.total)} MB)`
              : `Downloading voice model… ${info.percent}%`,
          );
        }
      });
      const ready = await engine.loadKokoro();
      setBackend(ready.backend);
      setCached(ready.cached);
      setProgress(100);
      setLoadMessage(null);
      setLoad('ready');
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  }, [fail, setLoad]);

  const getClip = useCallback((index: number): Promise<Clip> | null => {
    const engine = engineRef.current;
    const piece = piecesRef.current[index];
    if (!engine || !piece) return null;
    const existing = clipsRef.current.get(index);
    if (existing) return existing;
    const voiceId = voiceRef.current;
    const session = sessionRef.current;
    const promise = engine.generateKokoro(piece.text, voiceId, 1).then((audio) => {
      const url = URL.createObjectURL(encodeWav(audio.samples, audio.sampleRate));
      if (session !== sessionRef.current) URL.revokeObjectURL(url);
      return { url };
    });
    // Avoid unhandled rejections for prefetched clips; the player awaits and handles errors.
    promise.catch(() => undefined);
    clipsRef.current.set(index, promise);
    return promise;
  }, []);

  const playPieceRef = useRef<() => void>(() => undefined);

  const playPiece = useCallback(async () => {
    const session = sessionRef.current;
    const pieces = piecesRef.current;
    const index = pieceIndexRef.current;
    if (index >= pieces.length) {
      stopAudio();
      finish();
      return;
    }
    const piece = pieces[index];
    const verse = versesRef.current[piece.verseIndex];
    if (verse) {
      setCurrentVerse(verse.verse);
      setCurrentLabel(verse.label);
    }
    const clipPromise = getClip(index);
    if (!clipPromise) return;
    setPreparing(true);
    let clip: Clip;
    try {
      clip = await clipPromise;
    } catch (error) {
      if (session !== sessionRef.current) return;
      fail(error instanceof Error ? error.message : String(error));
      return;
    }
    if (session !== sessionRef.current) return;
    setPreparing(false);
    // Prefetch the next pieces while this one plays (generation is serialized in the worker).
    getClip(index + 1);
    getClip(index + 2);

    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.onended = null;
    audio.onerror = null;
    audio.src = clip.url;
    currentUrlRef.current = clip.url;
    audio.playbackRate = rateRef.current;
    try {
      (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    } catch {
      // Older browsers ignore this.
    }
    const advance = () => {
      if (session !== sessionRef.current) return;
      clipsRef.current.delete(index);
      URL.revokeObjectURL(clip.url);
      pieceIndexRef.current = index + 1;
      playPieceRef.current();
    };
    audio.onended = advance;
    audio.onerror = () => {
      if (session !== sessionRef.current) return;
      fail('The generated audio could not be played.');
    };
    if (statusRef.current === 'paused') return;
    try {
      await audio.play();
    } catch (error) {
      if (session !== sessionRef.current) return;
      // Autoplay blocked: keep the position and wait for the user to press Play/Resume.
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        setStatus('paused');
        return;
      }
      fail(error instanceof Error ? error.message : String(error));
    }
  }, [fail, finish, getClip, setStatus, stopAudio]);
  playPieceRef.current = () => {
    void playPiece();
  };

  const unlockAudio = useCallback(() => {
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    if (!audioUnlockedRef.current) {
      audioUnlockedRef.current = true;
      audio.src = SILENT_WAV;
      audio.play().catch(() => undefined);
    }
  }, []);

  const begin = useCallback(() => {
    pendingStartRef.current = false;
    sessionRef.current += 1;
    stopAudio();
    releaseClips();
    pieceIndexRef.current = 0;
    piecesRef.current = buildPieces(versesRef.current);
    if (piecesRef.current.length === 0) {
      finish();
      return;
    }
    setStatus('playing');
    void playPiece();
  }, [finish, playPiece, releaseClips, setStatus, stopAudio]);

  /** Start reading a list of verses. Loads the model first if needed. */
  const play = useCallback(
    (verses: SpeechVerse[]) => {
      unlockAudio();
      sessionRef.current += 1;
      stopAudio();
      versesRef.current = verses;
      if (verses.length === 0) {
        finish();
        return;
      }
      if (loadStateRef.current === 'ready') {
        begin();
        return;
      }
      if (loadStateRef.current === 'failed') return;
      // Show the first verse as current while the model loads, and start once it is ready.
      pendingStartRef.current = true;
      setStatus('playing');
      setPreparing(true);
      setCurrentVerse(verses[0].verse);
      setCurrentLabel(verses[0].label);
      void load();
    },
    [begin, finish, load, setStatus, stopAudio, unlockAudio],
  );

  // Start queued playback once the model is ready.
  useEffect(() => {
    if (loadState !== 'ready' || !pendingStartRef.current) return;
    if (statusRef.current === 'paused') {
      // Paused while the model was loading: wait for Resume.
      pendingStartRef.current = false;
      pausedBeforeStartRef.current = true;
      setPreparing(false);
      return;
    }
    begin();
  }, [loadState, begin]);

  const pause = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    setStatus('paused');
    audioRef.current?.pause();
  }, [setStatus]);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    unlockAudio();
    setStatus('playing');
    if (pausedBeforeStartRef.current) {
      pausedBeforeStartRef.current = false;
      if (loadStateRef.current === 'ready') begin();
      else {
        pendingStartRef.current = true;
        setPreparing(true);
      }
      return;
    }
    const audio = audioRef.current;
    if (audio && currentUrlRef.current && audio.src === currentUrlRef.current && !audio.ended) {
      audio.play().catch(() => undefined);
      return;
    }
    if (loadStateRef.current === 'ready' && piecesRef.current.length > 0) void playPiece();
  }, [begin, playPiece, setStatus, unlockAudio]);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    stopAudio();
    finish();
  }, [finish, stopAudio]);

  // Apply speed changes immediately through playbackRate.
  useEffect(() => {
    rateRef.current = options.rate;
    if (audioRef.current) audioRef.current.playbackRate = options.rate;
  }, [options.rate]);

  /** Change the Kokoro voice; re-generate from the current piece if reading. */
  const setVoice = useCallback(
    (next: string) => {
      if (next === voiceRef.current) return;
      voiceRef.current = next;
      setVoiceState(next);
      try {
        window.localStorage.setItem(KOKORO_VOICE_KEY, next);
      } catch {
        // Ignore storage failures.
      }
      if (statusRef.current === 'idle') return;
      const wasPaused = statusRef.current === 'paused';
      sessionRef.current += 1;
      stopAudio();
      releaseClips();
      if (loadStateRef.current !== 'ready') return;
      if (wasPaused) {
        // Stay paused, but drop old-voice audio so resume uses the new voice.
        currentUrlRef.current = null;
        return;
      }
      void playPiece();
    },
    [playPiece, releaseClips, stopAudio],
  );

  // If paused after a voice change, resume should regenerate.
  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      const audio = audioRef.current;
      if (audio) {
        audio.onended = null;
        audio.pause();
      }
      for (const clip of clipsRef.current.values()) {
        clip.then((value) => URL.revokeObjectURL(value.url)).catch(() => undefined);
      }
      engineRef.current?.disposeKokoro();
    };
  }, []);

  return {
    loadState,
    backend,
    cached,
    progress,
    loadMessage,
    status,
    currentVerse,
    currentLabel,
    preparing,
    voice,
    load,
    play,
    pause,
    resume,
    stop,
    setVoice,
  };
}
