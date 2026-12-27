import { useCallback, useRef, useState } from 'react';
import {
  isSpeechSynthesisSupported,
  useSpeechReader,
  type SpeechStatus,
  type SpeechVerse,
} from './useSpeechReader';
import { useKokoroReader, type KokoroFailure, type KokoroLoadState } from './useKokoroReader';
import type { KokoroBackend } from '../features/study/kokoro/kokoroProtocol';

export type VoiceEngine = 'browser' | 'kokoro';

const ENGINE_KEY = 'bible-study-voice-engine';

function readStoredEngine(): VoiceEngine {
  try {
    return window.localStorage.getItem(ENGINE_KEY) === 'kokoro' ? 'kokoro' : 'browser';
  } catch {
    return 'browser';
  }
}

function storeEngine(engine: VoiceEngine) {
  try {
    window.localStorage.setItem(ENGINE_KEY, engine);
  } catch {
    // Ignore storage failures.
  }
}

export interface KokoroState {
  loadState: KokoroLoadState;
  backend: KokoroBackend | null;
  cached: boolean;
  progress: number | null;
  message: string | null;
  voice: string;
}

/**
 * Study Mode voice reader facade.
 * Default engine: the browser's built-in Web Speech API (unchanged behavior).
 * Optional engine: Kokoro ("Higher quality voice (experimental)"), lazy-loaded on selection,
 * with automatic fallback to the browser voice if it cannot load or run.
 */
export function useStudyVoiceReader() {
  const browser = useSpeechReader();
  const browserSupported = isSpeechSynthesisSupported();
  const [engine, setEngineState] = useState<VoiceEngine>('browser');
  const [notice, setNotice] = useState<string | null>(null);
  const engineRef = useRef<VoiceEngine>('browser');
  const lastVersesRef = useRef<SpeechVerse[]>([]);

  const browserRef = useRef(browser);
  browserRef.current = browser;

  const handleKokoroFailure = useCallback(
    (failure: KokoroFailure) => {
      engineRef.current = 'browser';
      setEngineState('browser');
      storeEngine('browser');
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const base = browserSupported
        ? 'The higher-quality voice could not run on this device, so the browser voice is being used instead.'
        : 'The higher-quality voice could not run on this device, and this browser has no built-in speech.';
      setNotice(offline ? `${base} (You appear to be offline and the voice model is not downloaded yet.)` : base);
      if (failure.wasActive && browserSupported && failure.remaining.length > 0) {
        browserRef.current.play(failure.remaining);
      }
    },
    [browserSupported],
  );

  const kokoro = useKokoroReader({ rate: browser.rate, onFailure: handleKokoroFailure });
  const kokoroRef = useRef(kokoro);
  kokoroRef.current = kokoro;

  const setEngine = useCallback(
    (next: VoiceEngine) => {
      if (next === engineRef.current) return;
      // Stop whatever is playing before switching.
      browserRef.current.stop();
      kokoroRef.current.stop();
      setNotice(null);
      engineRef.current = next;
      setEngineState(next);
      storeEngine(next);
      if (next === 'kokoro') void kokoroRef.current.load();
    },
    [],
  );

  // Restore a saved "higher quality" choice without downloading anything until the Listen bar opens.
  const restoredRef = useRef(false);
  const restoreEngine = useCallback(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    if (readStoredEngine() === 'kokoro' && engineRef.current !== 'kokoro') {
      engineRef.current = 'kokoro';
      setEngineState('kokoro');
      void kokoroRef.current.load();
    }
  }, []);

  const usingKokoro = engine === 'kokoro';

  const play = useCallback(
    (verses: SpeechVerse[]) => {
      lastVersesRef.current = verses;
      if (engineRef.current === 'kokoro') {
        browserRef.current.stop();
        kokoroRef.current.play(verses);
      } else if (browserSupported) {
        kokoroRef.current.stop();
        browserRef.current.play(verses);
      }
    },
    [browserSupported],
  );

  const pause = useCallback(() => {
    if (engineRef.current === 'kokoro') kokoroRef.current.pause();
    else browserRef.current.pause();
  }, []);

  const resume = useCallback(() => {
    if (engineRef.current === 'kokoro') kokoroRef.current.resume();
    else browserRef.current.resume();
  }, []);

  const stop = useCallback(() => {
    browserRef.current.stop();
    kokoroRef.current.stop();
  }, []);

  const kokoroStatus = kokoro.status;
  const browserStatus = browser.status;
  const status: SpeechStatus = usingKokoro ? kokoroStatus : browserStatus;
  const currentVerse = usingKokoro ? kokoro.currentVerse : browser.currentVerse;
  const currentLabel = usingKokoro ? kokoro.currentLabel : browser.currentLabel;
  const supported = usingKokoro ? true : browserSupported;

  return {
    engine,
    setEngine,
    restoreEngine,
    notice,
    dismissNotice: () => setNotice(null),
    browserSupported,
    supported,
    status,
    rate: browser.rate,
    setRate: browser.setRate,
    voiceURI: browser.voiceURI,
    voices: browser.voices,
    setVoiceURI: browser.setVoiceURI,
    kokoro: {
      loadState: kokoro.loadState,
      backend: kokoro.backend,
      cached: kokoro.cached,
      progress: kokoro.progress,
      message: kokoro.loadMessage,
      voice: kokoro.voice,
      preparing: kokoro.preparing,
    },
    setKokoroVoice: kokoro.setVoice,
    currentVerse,
    currentLabel,
    error: usingKokoro ? null : browser.error,
    play,
    pause,
    resume,
    stop,
  };
}
