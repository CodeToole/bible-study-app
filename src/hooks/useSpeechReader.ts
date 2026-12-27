import { useCallback, useEffect, useRef, useState } from 'react';

export const SPEECH_RATES = [0.75, 1, 1.25, 1.5] as const;
export type SpeechRate = (typeof SPEECH_RATES)[number];
export type SpeechStatus = 'idle' | 'playing' | 'paused';

/** One verse to read aloud. `text` must already be clean (plainVerseText). */
export interface SpeechVerse {
  verse: number;
  text: string;
  label: string;
}

const RATE_KEY = 'bible-study-speech-rate';
const VOICE_KEY = 'bible-study-speech-voice';

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

function readStoredRate(): SpeechRate {
  try {
    const value = Number(window.localStorage.getItem(RATE_KEY));
    if ((SPEECH_RATES as readonly number[]).includes(value)) return value as SpeechRate;
  } catch {
    // Storage can be unavailable (private mode); fall back to normal speed.
  }
  return 1;
}

function readStoredVoice(): string {
  try {
    return window.localStorage.getItem(VOICE_KEY) ?? '';
  } catch {
    return '';
  }
}

function store(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures; the choice still applies for this session.
  }
}

/**
 * Split a verse into short pieces (sentences, then words) so no single utterance
 * runs long enough to hit Chrome's ~15 second cut-off, even at 0.75x.
 */
export function chunkVerseText(text: string, maxLength = 160): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?;:]+[.!?;:]+["')\]]*\s*|[^.!?;:]+$/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (sentence.length > maxLength) {
      push();
      for (const word of sentence.split(' ')) {
        if (current && (current + ' ' + word).length > maxLength) push();
        current = current ? current + ' ' + word : word;
      }
      push();
      continue;
    }
    if (current && (current + ' ' + sentence).length > maxLength) push();
    current = current ? current + ' ' + sentence : sentence;
  }
  push();
  return chunks;
}

/**
 * Verse-by-verse text-to-speech reader built on the browser's Web Speech API.
 * Free, and works offline once the page (and the device voices) are loaded.
 */
export function useSpeechReader() {
  const [supported] = useState(isSpeechSynthesisSupported);
  const [status, setStatusState] = useState<SpeechStatus>('idle');
  const [rate, setRateState] = useState<SpeechRate>(readStoredRate);
  const [voiceURI, setVoiceURIState] = useState<string>(readStoredVoice);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [currentVerse, setCurrentVerse] = useState<number | null>(null);
  const [currentLabel, setCurrentLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const statusRef = useRef<SpeechStatus>('idle');
  const rateRef = useRef(rate);
  const voiceRef = useRef(voiceURI);
  const queueRef = useRef<SpeechVerse[]>([]);
  const verseIndexRef = useRef(0);
  const chunksRef = useRef<string[]>([]);
  const chunkIndexRef = useRef(0);
  /** Incremented whenever pending speech is cancelled, so stale onend/onerror events are ignored. */
  const sessionRef = useRef(0);
  /** True when the current piece must be spoken again on resume (speed/voice changed while paused, or pause was lost). */
  const restartOnResumeRef = useRef(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const setStatus = useCallback((next: SpeechStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const cancelEngine = useCallback(() => {
    sessionRef.current += 1;
    utteranceRef.current = null;
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);

  const finish = useCallback(() => {
    setStatus('idle');
    setCurrentVerse(null);
    setCurrentLabel(null);
    queueRef.current = [];
    chunksRef.current = [];
    verseIndexRef.current = 0;
    chunkIndexRef.current = 0;
  }, [setStatus]);

  const speakPiece = useCallback(() => {
    if (!supported) return;
    const queue = queueRef.current;
    // Skip verses that have no readable text.
    while (verseIndexRef.current < queue.length && chunksRef.current.length === 0) {
      chunksRef.current = chunkVerseText(queue[verseIndexRef.current].text);
      chunkIndexRef.current = 0;
      if (chunksRef.current.length === 0) verseIndexRef.current += 1;
    }
    if (verseIndexRef.current >= queue.length) {
      finish();
      return;
    }
    const item = queue[verseIndexRef.current];
    const piece = chunksRef.current[chunkIndexRef.current];
    const session = sessionRef.current;
    const utterance = new SpeechSynthesisUtterance(piece);
    utterance.rate = rateRef.current;
    const chosen = voiceRef.current
      ? window.speechSynthesis.getVoices().find((voice) => voice.voiceURI === voiceRef.current)
      : undefined;
    if (chosen) {
      try {
        utterance.voice = chosen;
      } catch {
        // Some browsers reject a voice object; the language hint below still applies.
      }
      utterance.lang = chosen.lang;
    } else {
      utterance.lang = 'en-US';
    }
    utterance.onend = () => {
      if (session !== sessionRef.current) return;
      chunkIndexRef.current += 1;
      if (chunkIndexRef.current >= chunksRef.current.length) {
        verseIndexRef.current += 1;
        chunksRef.current = [];
        chunkIndexRef.current = 0;
      }
      speakPiece();
    };
    utterance.onerror = (event) => {
      if (session !== sessionRef.current) return;
      if (event.error === 'interrupted' || event.error === 'canceled') return;
      cancelEngine();
      finish();
      setError('The voice reader could not play this verse. Try another voice or press Play again.');
    };
    utteranceRef.current = utterance;
    setCurrentVerse(item.verse);
    setCurrentLabel(item.label);
    window.speechSynthesis.speak(utterance);
  }, [supported, finish, cancelEngine]);

  // Load the available voices (they often arrive asynchronously).
  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const load = () => {
      const all = synth.getVoices();
      const english = all.filter((voice) => voice.lang.toLowerCase().startsWith('en'));
      setVoices(english.length > 0 ? english : all);
    };
    load();
    synth.addEventListener('voiceschanged', load);
    return () => synth.removeEventListener('voiceschanged', load);
  }, [supported]);

  // Always silence speech when the reader unmounts (leaving Study Mode or signing out).
  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      if (supported) window.speechSynthesis.cancel();
    };
  }, [supported]);

  /** Start reading a new list of verses from the beginning. */
  const play = useCallback(
    (verses: SpeechVerse[]) => {
      if (!supported) return;
      setError(null);
      cancelEngine();
      restartOnResumeRef.current = false;
      queueRef.current = verses;
      verseIndexRef.current = 0;
      chunksRef.current = [];
      chunkIndexRef.current = 0;
      if (verses.length === 0) {
        finish();
        return;
      }
      setStatus('playing');
      speakPiece();
    },
    [supported, cancelEngine, finish, setStatus, speakPiece],
  );

  const pause = useCallback(() => {
    if (!supported || statusRef.current !== 'playing') return;
    window.speechSynthesis.pause();
    setStatus('paused');
  }, [supported, setStatus]);

  const resume = useCallback(() => {
    if (!supported || statusRef.current !== 'paused') return;
    setStatus('playing');
    const synth = window.speechSynthesis;
    if (restartOnResumeRef.current || (!synth.paused && !synth.speaking)) {
      restartOnResumeRef.current = false;
      cancelEngine();
      speakPiece();
      return;
    }
    synth.resume();
    // Some browsers silently drop a paused utterance; restart the current piece if nothing resumes.
    const session = sessionRef.current;
    window.setTimeout(() => {
      if (session !== sessionRef.current || statusRef.current !== 'playing') return;
      if (synth.paused || !synth.speaking) {
        cancelEngine();
        speakPiece();
      }
    }, 300);
  }, [supported, setStatus, cancelEngine, speakPiece]);

  const stop = useCallback(() => {
    cancelEngine();
    restartOnResumeRef.current = false;
    finish();
  }, [cancelEngine, finish]);

  /** Restart the current piece so a new speed or voice takes effect right away. */
  const restartCurrentPiece = useCallback(() => {
    if (statusRef.current === 'playing') {
      cancelEngine();
      speakPiece();
    } else if (statusRef.current === 'paused') {
      cancelEngine();
      restartOnResumeRef.current = true;
    }
  }, [cancelEngine, speakPiece]);

  const setRate = useCallback(
    (next: SpeechRate) => {
      if (next === rateRef.current) return;
      rateRef.current = next;
      setRateState(next);
      store(RATE_KEY, String(next));
      restartCurrentPiece();
    },
    [restartCurrentPiece],
  );

  const setVoiceURI = useCallback(
    (next: string) => {
      if (next === voiceRef.current) return;
      voiceRef.current = next;
      setVoiceURIState(next);
      store(VOICE_KEY, next);
      restartCurrentPiece();
    },
    [restartCurrentPiece],
  );

  return {
    supported,
    status,
    rate,
    voiceURI,
    voices,
    currentVerse,
    currentLabel,
    error,
    play,
    pause,
    resume,
    stop,
    setRate,
    setVoiceURI,
  };
}
