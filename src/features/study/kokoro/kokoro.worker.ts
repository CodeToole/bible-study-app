/// <reference lib="webworker" />
/**
 * Kokoro TTS worker (Study Mode "Higher quality voice (experimental)").
 * Started only through `new Worker(new URL(...))` when the user picks that voice,
 * so kokoro-js / onnxruntime-web never ship in the initial bundle.
 */
import type { KokoroBackend, KokoroRequest, KokoroResponse } from './kokoroProtocol';
// Serve the ONNX Runtime files from this site (not the jsDelivr CDN) so the voice also works offline.
import ortWasmUrl from '../../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import ortMjsUrl from '../../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const scope = self as unknown as DedicatedWorkerGlobalScope;

type KokoroModule = typeof import('kokoro-js');
type KokoroInstance = Awaited<ReturnType<KokoroModule['KokoroTTS']['from_pretrained']>>;
type KokoroVoice = NonNullable<NonNullable<Parameters<KokoroInstance['generate']>[1]>['voice']>;

let tts: KokoroInstance | null = null;
let loading: Promise<void> | null = null;
let backend: KokoroBackend = 'wasm';

function post(message: KokoroResponse, transfer: Transferable[] = []) {
  scope.postMessage(message, transfer);
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function detectWebGPU(): Promise<boolean> {
  try {
    const gpu = (scope.navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    if (!gpu) return false;
    const adapter = await gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

/** True when the ONNX weights are already stored in the transformers.js browser cache. */
async function isModelCached(modelFile: string): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open('transformers-cache');
    const keys = await cache.keys();
    return keys.some((request) => request.url.includes(MODEL_ID) && request.url.endsWith(modelFile));
  } catch {
    return false;
  }
}

async function loadModel(): Promise<void> {
  const [{ KokoroTTS }, { env }] = await Promise.all([import('kokoro-js'), import('@huggingface/transformers')]);
  // Keep downloaded weights in the browser Cache API so later sessions work offline.
  env.useBrowserCache = true;
  env.allowLocalModels = false;
  if (env.backends.onnx.wasm) {
    env.backends.onnx.wasm.wasmPaths = {
      wasm: new URL(ortWasmUrl, scope.location.href).href,
      mjs: new URL(ortMjsUrl, scope.location.href).href,
    };
  }

  // Track download progress across model files and detect whether everything came from cache.
  const files = new Map<string, { loaded: number; total: number }>();
  let sawNetworkProgress = false;
  const progress_callback = (info: {
    status?: string;
    file?: string;
    loaded?: number;
    total?: number;
  }) => {
    if (!info || !info.file) return;
    if (info.status === 'progress' || info.status === 'download') {
      sawNetworkProgress = true;
      files.set(info.file, { loaded: info.loaded ?? 0, total: info.total ?? 0 });
    } else if (info.status === 'done') {
      const entry = files.get(info.file);
      if (entry) entry.loaded = entry.total;
    } else {
      return;
    }
    let loaded = 0;
    let total = 0;
    for (const entry of files.values()) {
      loaded += entry.loaded;
      total += entry.total;
    }
    // Cached files are reported as a single 100% event with no byte counts; don't show that as a download.
    // Ignore the tiny config/tokenizer files so the bar reflects the model download itself.
    if (total < 1024 * 1024) return;
    const percent = Math.min(100, Math.round((loaded / total) * 100));
    post({ type: 'progress', backend, percent, loaded, total });
  };

  const attempts: { device: KokoroBackend; dtype: 'fp32' | 'q8' }[] = [];
  if (await detectWebGPU()) attempts.push({ device: 'webgpu', dtype: 'fp32' });
  attempts.push({ device: 'wasm', dtype: 'q8' });

  const failures: string[] = [];
  for (const attempt of attempts) {
    backend = attempt.device;
    files.clear();
    sawNetworkProgress = false;
    const wasCached = await isModelCached(attempt.dtype === 'q8' ? 'onnx/model_quantized.onnx' : 'onnx/model.onnx');
    post({
      type: 'status',
      backend,
      message: attempt.device === 'webgpu' ? 'Loading Kokoro with WebGPU…' : 'Loading Kokoro with WASM…',
    });
    try {
      tts = await KokoroTTS.from_pretrained(MODEL_ID, {
        dtype: attempt.dtype,
        device: attempt.device,
        progress_callback,
      });
      // Warm up once so the first verse does not pay the compilation cost, and so a
      // backend that loads but cannot run fails here (and falls back to the next one).
      await tts.generate('In the beginning.', { voice: 'af_heart' });
      post({ type: 'ready', backend, cached: wasCached || !sawNetworkProgress });
      return;
    } catch (error) {
      tts = null;
      failures.push(`${attempt.device}: ${errorText(error)}`);
    }
  }
  throw new Error(failures.join(' | ') || 'Kokoro could not be loaded.');
}

function ensureLoaded(): Promise<void> {
  if (tts) return Promise.resolve();
  if (!loading) {
    loading = loadModel().catch((error) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

let chain: Promise<void> = Promise.resolve();

scope.onmessage = (event: MessageEvent<KokoroRequest>) => {
  const request = event.data;
  if (request.type === 'load') {
    ensureLoaded().catch((error) => post({ type: 'load-error', message: errorText(error) }));
    return;
  }
  if (request.type === 'generate') {
    // One inference at a time keeps memory predictable on phones.
    chain = chain.then(async () => {
      try {
        await ensureLoaded();
        if (!tts) throw new Error('Kokoro is not loaded.');
        const audio = await tts.generate(request.text, {
          voice: request.voice as KokoroVoice,
          speed: request.speed,
        });
        const samples = audio.audio instanceof Float32Array ? audio.audio : new Float32Array(audio.audio);
        post({ type: 'audio', id: request.id, samples, sampleRate: audio.sampling_rate }, [samples.buffer]);
      } catch (error) {
        if (!tts) post({ type: 'load-error', message: errorText(error) });
        post({ type: 'generate-error', id: request.id, message: errorText(error) });
      }
    });
  }
};
