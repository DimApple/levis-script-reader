import { encodeWavFromFloat32 } from './kokoroVoices';

interface ProgressInfo {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

interface KokoroGeneratedAudio {
  audio: Float32Array;
  sampling_rate?: number;
}

interface KokoroTtsInstance {
  generate(
    text: string,
    options?: { voice?: string; speed?: number }
  ): Promise<KokoroGeneratedAudio>;
}

interface KokoroModule {
  KokoroTTS: {
    from_pretrained(
      modelId: string,
      options?: {
        dtype?: 'fp32' | 'fp16' | 'q8' | 'q4' | 'q4f16';
        device?: 'wasm' | 'webgpu' | 'cpu' | null;
        progress_callback?: (info: unknown) => void;
      }
    ): Promise<KokoroTtsInstance>;
  };
}

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const KOKORO_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js',
  'https://unpkg.com/kokoro-js@1.2.1/dist/kokoro.web.js',
];

let ttsInstance: KokoroTtsInstance | null = null;
let loadPromise: Promise<KokoroTtsInstance> | null = null;

async function loadKokoroModule(): Promise<KokoroModule> {
  let lastError: unknown;
  for (const url of KOKORO_CDN_URLS) {
    try {
      return (await import(/* @vite-ignore */ url)) as KokoroModule;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to fetch AI voice runtime.');
}

export async function loadKokoroModel(
  onProgress?: (percent: number, statusText: string) => void
): Promise<KokoroTtsInstance> {
  if (ttsInstance) return ttsInstance;
  if (loadPromise) return loadPromise;

  const fileBytes = new Map<string, { loaded: number; total: number }>();

  loadPromise = (async () => {
    onProgress?.(0, 'Loading AI voice runtime…');
    const mod = await loadKokoroModule();

    const tts = await mod.KokoroTTS.from_pretrained(MODEL_ID, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (info) => {
        const p = info as ProgressInfo;
        if (p.file && typeof p.total === 'number' && p.total > 0) {
          fileBytes.set(p.file, {
            loaded: typeof p.loaded === 'number' ? p.loaded : 0,
            total: p.total,
          });
        }

        let totalLoaded = 0;
        let totalSize = 0;
        for (const entry of fileBytes.values()) {
          totalLoaded += entry.loaded;
          totalSize += entry.total;
        }

        const percent =
          totalSize > 0
            ? Math.min(99, Math.round((totalLoaded / totalSize) * 100))
            : typeof p.progress === 'number'
              ? Math.min(99, Math.round(p.progress))
              : null;

        if (percent !== null || p.status === 'initiate') {
          onProgress?.(
            percent ?? 0,
            percent !== null && percent > 0
              ? `Downloading AI voice engine (${percent}%)…`
              : 'Loading AI voice engine…'
          );
        }
      },
    });

    ttsInstance = tts;
    return tts;
  })().catch((err: unknown) => {
    loadPromise = null;
    throw err;
  });

  return loadPromise;
}

export async function synthesizeKokoroWav(
  text: string,
  voice: string,
  speed: number,
  onProgress?: (percent: number, statusText: string) => void
): Promise<ArrayBuffer> {
  const tts = await loadKokoroModel(onProgress);
  const safeSpeed = Math.min(1.6, Math.max(0.6, speed || 1));
  const rawAudio = await tts.generate(text, {
    voice,
    speed: safeSpeed,
  });
  return encodeWavFromFloat32(
    rawAudio.audio,
    rawAudio.sampling_rate || 24000
  );
}

export function formatKokoroError(err: unknown): string {
  const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
  return `Could not download AI voice engine — check your internet connection or try Browser Voices.${detail}`;
}
