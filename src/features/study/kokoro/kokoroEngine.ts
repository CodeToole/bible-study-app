/**
 * Main-thread client for the Kokoro Web Worker.
 * This module is itself lazy-loaded (dynamic import) only when the user selects
 * "Higher quality voice (experimental)" in the Study Mode voice reader.
 */
import type { KokoroBackend, KokoroRequest, KokoroResponse } from './kokoroProtocol';

export type { KokoroBackend };

export interface KokoroLoadProgress {
  backend: KokoroBackend;
  percent: number | null;
  loaded: number;
  total: number;
  message?: string;
}

export interface KokoroReady {
  backend: KokoroBackend;
  cached: boolean;
}

export interface KokoroAudio {
  samples: Float32Array;
  sampleRate: number;
}

export class KokoroUnavailableError extends Error {}

type Listener = (progress: KokoroLoadProgress) => void;

let worker: Worker | null = null;
let readyPromise: Promise<KokoroReady> | null = null;
let readyInfo: KokoroReady | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (audio: KokoroAudio) => void; reject: (error: Error) => void }>();
const listeners = new Set<Listener>();
let lastProgress: KokoroLoadProgress | null = null;

function emit(progress: KokoroLoadProgress) {
  lastProgress = progress;
  for (const listener of listeners) listener(progress);
}

export function onKokoroProgress(listener: Listener): () => void {
  listeners.add(listener);
  if (lastProgress) listener(lastProgress);
  return () => listeners.delete(listener);
}

export function getKokoroReady(): KokoroReady | null {
  return readyInfo;
}

function rejectAll(error: Error) {
  for (const entry of pending.values()) entry.reject(error);
  pending.clear();
}

function ensureWorker(): Worker {
  if (worker) return worker;
  if (typeof Worker === 'undefined') throw new KokoroUnavailableError('Web Workers are not supported.');
  const created = new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' });
  created.onmessage = (event: MessageEvent<KokoroResponse>) => {
    const message = event.data;
    switch (message.type) {
      case 'progress':
        emit({ backend: message.backend, percent: message.percent, loaded: message.loaded, total: message.total });
        break;
      case 'status':
        emit({ backend: message.backend, percent: null, loaded: 0, total: 0, message: message.message });
        break;
      case 'ready':
        readyInfo = { backend: message.backend, cached: message.cached };
        break;
      case 'load-error':
        break;
      case 'audio': {
        const entry = pending.get(message.id);
        if (entry) {
          pending.delete(message.id);
          entry.resolve({ samples: message.samples, sampleRate: message.sampleRate });
        }
        break;
      }
      case 'generate-error': {
        const entry = pending.get(message.id);
        if (entry) {
          pending.delete(message.id);
          entry.reject(new Error(message.message));
        }
        break;
      }
    }
  };
  created.onerror = (event) => {
    const error = new KokoroUnavailableError(event.message || 'The Kokoro worker failed.');
    rejectAll(error);
  };
  worker = created;
  return created;
}

function send(message: KokoroRequest) {
  ensureWorker().postMessage(message);
}

/** Load (download or restore from cache) the Kokoro model. Resolves with the backend in use. */
export function loadKokoro(): Promise<KokoroReady> {
  if (readyInfo) return Promise.resolve(readyInfo);
  if (readyPromise) return readyPromise;
  readyPromise = new Promise<KokoroReady>((resolve, reject) => {
    let w: Worker;
    try {
      w = ensureWorker();
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    const onMessage = (event: MessageEvent<KokoroResponse>) => {
      if (event.data.type === 'ready') {
        cleanup();
        resolve({ backend: event.data.backend, cached: event.data.cached });
      } else if (event.data.type === 'load-error') {
        cleanup();
        reject(new KokoroUnavailableError(event.data.message));
      }
    };
    const onError = (event: ErrorEvent) => {
      cleanup();
      reject(new KokoroUnavailableError(event.message || 'The Kokoro worker failed to start.'));
    };
    const cleanup = () => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.postMessage({ type: 'load' } satisfies KokoroRequest);
  }).catch((error) => {
    readyPromise = null;
    throw error;
  });
  return readyPromise;
}

/** Generate speech for one short piece of text. */
export function generateKokoro(text: string, voice: string, speed: number): Promise<KokoroAudio> {
  return new Promise<KokoroAudio>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    try {
      send({ type: 'generate', id, text, voice, speed });
    } catch (error) {
      pending.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/** Shut the worker down (frees the model from memory). */
export function disposeKokoro() {
  if (worker) worker.terminate();
  worker = null;
  readyPromise = null;
  readyInfo = null;
  lastProgress = null;
  rejectAll(new Error('Kokoro was stopped.'));
}
