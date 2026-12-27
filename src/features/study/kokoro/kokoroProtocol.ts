/** Messages exchanged between the Study Mode voice reader and the Kokoro Web Worker. */

export type KokoroBackend = 'webgpu' | 'wasm';

export type KokoroRequest =
  | { type: 'load' }
  | { type: 'generate'; id: number; text: string; voice: string; speed: number };

export type KokoroResponse =
  | { type: 'progress'; backend: KokoroBackend; percent: number | null; loaded: number; total: number }
  | { type: 'status'; backend: KokoroBackend; message: string }
  | { type: 'ready'; backend: KokoroBackend; cached: boolean }
  | { type: 'load-error'; message: string }
  | { type: 'audio'; id: number; samples: Float32Array; sampleRate: number }
  | { type: 'generate-error'; id: number; message: string };
