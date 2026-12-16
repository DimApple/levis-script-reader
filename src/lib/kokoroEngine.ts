import KokoroWorker from './kokoroWorker?worker';
import { formatKokoroError, synthesizeKokoroWav } from './kokoroRuntime';
import { splitSpeechChunks, type SpeakOutcome } from './speechEngine';

type WorkerResponse =
  | { type: 'booted' }
  | { type: 'progress'; percent: number; statusText: string }
  | { type: 'ready' }
  | { type: 'audio'; id: number; wavBuffer: ArrayBuffer }
  | { type: 'error'; id?: number; message: string };

export interface KokoroSpeakOptions {
  voiceId?: string;
  rate?: number;
  onProgress?: (progressText: string | null) => void;
  onNotice?: (notice: string | null) => void;
}

// 1-sample silent PCM WAV to unlock HTMLAudioElement inside synchronous user click
const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const MAX_CACHE_ENTRIES = 40;

interface PendingSynthesis {
  cacheKey: string;
  text: string;
  voice: string;
  speed: number;
  resolve: (url: string) => void;
  reject: (err: Error) => void;
}

export class KokoroPlayer {
  private worker: Worker | null = null;
  private workerBooted = false;
  private useMainThreadFallback = false;
  private modelReady = false;
  private generation = 0;
  private nextRequestId = 1;
  private audioEl: HTMLAudioElement | null = null;
  private unlocked = false;
  private activeAudioCancel: (() => void) | null = null;
  private progressListener: ((text: string | null) => void) | null = null;

  private audioCache = new Map<string, string>();
  private inFlight = new Map<number, PendingSynthesis>();
  private prefetchByKey = new Map<string, Promise<string | null>>();

  public isModelReady(): boolean {
    return this.modelReady;
  }

  public unlockAudio(): void {
    if (typeof Audio === 'undefined') return;
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = 'auto';
    }
    if (!this.unlocked) {
      this.unlocked = true;
      try {
        this.audioEl.src = SILENT_UNLOCK_WAV;
        const playPromise = this.audioEl.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      } catch {
        // Ignore silent unlock errors
      }
    }
  }

  private runMainThreadSynthesis(pending: PendingSynthesis): void {
    void synthesizeKokoroWav(
      pending.text,
      pending.voice,
      pending.speed,
      (_percent, statusText) => {
        this.progressListener?.(statusText);
      }
    )
      .then((wavBuffer) => {
        this.modelReady = true;
        this.progressListener?.(null);
        const blob = new Blob([wavBuffer], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        this.putCache(pending.cacheKey, url);
        pending.resolve(url);
      })
      .catch((err: unknown) => {
        this.progressListener?.(null);
        pending.reject(new Error(formatKokoroError(err)));
      });
  }

  private ensureWorker(): Worker | null {
    if (this.useMainThreadFallback) return null;
    if (this.worker) return this.worker;

    try {
      const worker = new KokoroWorker();
      this.workerBooted = false;

      worker.addEventListener(
        'message',
        (event: MessageEvent<WorkerResponse>) => {
          const msg = event.data;
          if (!msg) return;

          if (msg.type === 'booted') {
            this.workerBooted = true;
            return;
          }

          if (msg.type === 'progress') {
            this.workerBooted = true;
            this.progressListener?.(msg.statusText);
            return;
          }

          if (msg.type === 'ready') {
            this.workerBooted = true;
            this.modelReady = true;
            this.progressListener?.(null);
            return;
          }

          if (msg.type === 'audio') {
            const pending = this.inFlight.get(msg.id);
            if (!pending) return;
            this.inFlight.delete(msg.id);

            const blob = new Blob([msg.wavBuffer], { type: 'audio/wav' });
            const url = URL.createObjectURL(blob);
            this.putCache(pending.cacheKey, url);
            pending.resolve(url);
            return;
          }

          if (msg.type === 'error') {
            this.progressListener?.(null);
            if (msg.id !== undefined) {
              const pending = this.inFlight.get(msg.id);
              if (pending) {
                this.inFlight.delete(msg.id);
                pending.reject(new Error(msg.message));
              }
            } else {
              for (const [, pending] of this.inFlight) {
                pending.reject(new Error(msg.message));
              }
              this.inFlight.clear();
            }
          }
        }
      );

      worker.addEventListener('error', (event) => {
        this.worker = null;
        worker.terminate();

        // If the worker failed to boot (e.g. restricted worker CSP/sandbox), run cleanly on main thread
        if (!this.workerBooted) {
          this.useMainThreadFallback = true;
          const queued = Array.from(this.inFlight.values());
          this.inFlight.clear();
          for (const pending of queued) {
            this.runMainThreadSynthesis(pending);
          }
          return;
        }

        this.progressListener?.(null);
        const detail = event.message ? ` (${event.message})` : '';
        for (const [, pending] of this.inFlight) {
          pending.reject(
            new Error(`AI voice worker encountered an error${detail}.`)
          );
        }
        this.inFlight.clear();
      });

      this.worker = worker;
      return worker;
    } catch {
      this.useMainThreadFallback = true;
      return null;
    }
  }

  private putCache(key: string, url: string): void {
    if (this.audioCache.has(key)) {
      const old = this.audioCache.get(key)!;
      if (old !== url) URL.revokeObjectURL(old);
      this.audioCache.delete(key);
    }
    this.audioCache.set(key, url);
    if (this.audioCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = this.audioCache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldUrl = this.audioCache.get(oldestKey);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        this.audioCache.delete(oldestKey);
      }
    }
  }

  private getOrSynthesizeChunk(
    text: string,
    voiceId: string,
    speed: number
  ): Promise<string> {
    const normalizedSpeed = Math.min(1.6, Math.max(0.6, speed));
    const cacheKey = `${voiceId}|${normalizedSpeed.toFixed(2)}|${text}`;
    const cached = this.audioCache.get(cacheKey);
    if (cached) {
      this.audioCache.delete(cacheKey);
      this.audioCache.set(cacheKey, cached);
      return Promise.resolve(cached);
    }

    const existingPrefetch = this.prefetchByKey.get(cacheKey);
    if (existingPrefetch) {
      return existingPrefetch.then((url) => {
        if (!url) throw new Error('AI voice generation failed.');
        return url;
      });
    }

    const worker = this.ensureWorker();
    const id = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise<string>((resolve, reject) => {
      const pending: PendingSynthesis = {
        cacheKey,
        text,
        voice: voiceId,
        speed: normalizedSpeed,
        resolve,
        reject,
      };

      if (!worker) {
        this.runMainThreadSynthesis(pending);
        return;
      }

      this.inFlight.set(id, pending);
      worker.postMessage({
        type: 'synthesize',
        id,
        text,
        voice: voiceId,
        speed: normalizedSpeed,
      });
    });
  }

  public prefetch(text: string, voiceId = 'af_heart', rate = 1.0): void {
    const chunks = splitSpeechChunks(text, 220);
    if (chunks.length === 0) return;
    const firstChunk = chunks[0];
    const normalizedSpeed = Math.min(1.6, Math.max(0.6, rate));
    const cacheKey = `${voiceId}|${normalizedSpeed.toFixed(2)}|${firstChunk}`;
    if (this.audioCache.has(cacheKey) || this.prefetchByKey.has(cacheKey)) {
      return;
    }

    const task = this.getOrSynthesizeChunk(
      firstChunk,
      voiceId,
      normalizedSpeed
    )
      .then((url) => url)
      .catch(() => null)
      .finally(() => {
        this.prefetchByKey.delete(cacheKey);
      });

    this.prefetchByKey.set(cacheKey, task);
  }

  public cancel(): void {
    this.generation += 1;
    this.progressListener = null;
    if (this.activeAudioCancel) {
      const fn = this.activeAudioCancel;
      this.activeAudioCancel = null;
      fn();
      if (this.audioEl) {
        try {
          this.audioEl.pause();
          this.audioEl.onended = null;
          this.audioEl.onerror = null;
        } catch {
          // Ignore audio pause errors
        }
      }
    }
  }

  public async speak(
    text: string,
    options: KokoroSpeakOptions = {}
  ): Promise<SpeakOutcome> {
    this.cancel();
    this.unlockAudio();
    const myGen = this.generation;
    const chunks = splitSpeechChunks(text, 220);
    if (chunks.length === 0) {
      return 'completed';
    }

    if (typeof Audio === 'undefined') {
      options.onNotice?.('HTML Audio playback is unavailable in this browser.');
      return 'completed';
    }

    const voiceId = options.voiceId || 'af_heart';
    const rate = options.rate ?? 1.0;
    this.progressListener = (progressText) => {
      if (myGen === this.generation) {
        options.onProgress?.(progressText);
      }
    };

    try {
      for (const chunk of chunks) {
        if (myGen !== this.generation) return 'cancelled';

        options.onProgress?.(
          this.modelReady
            ? 'Generating voice…'
            : 'Preparing AI voice engine…'
        );

        const url = await this.getOrSynthesizeChunk(chunk, voiceId, rate);
        if (myGen !== this.generation) return 'cancelled';

        options.onProgress?.(null);
        options.onNotice?.(null);

        const outcome = await this.playUrl(url, myGen);
        if (outcome === 'cancelled' || myGen !== this.generation) {
          return 'cancelled';
        }
      }

      return 'completed';
    } catch (err) {
      if (myGen !== this.generation) return 'cancelled';
      options.onProgress?.(null);
      options.onNotice?.(
        err instanceof Error
          ? err.message
          : 'AI voice synthesis failed — check network connection for first-time model download.'
      );
      return 'completed';
    } finally {
      if (myGen === this.generation) {
        this.progressListener = null;
        options.onProgress?.(null);
      }
    }
  }

  private playUrl(url: string, expectedGen: number): Promise<SpeakOutcome> {
    return new Promise((resolve) => {
      if (expectedGen !== this.generation || !this.audioEl) {
        resolve('cancelled');
        return;
      }

      const audio = this.audioEl;
      let settled = false;

      const finish = (outcome: SpeakOutcome) => {
        if (settled) return;
        settled = true;
        this.activeAudioCancel = null;
        audio.onended = null;
        audio.onerror = null;
        resolve(expectedGen !== this.generation ? 'cancelled' : outcome);
      };

      this.activeAudioCancel = () => finish('cancelled');

      audio.onended = () => finish('completed');
      audio.onerror = () => finish('completed');
      audio.src = url;
      audio.currentTime = 0;

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          finish('completed');
        });
      }
    });
  }

  public async clearModelCache(): Promise<void> {
    for (const url of this.audioCache.values()) {
      URL.revokeObjectURL(url);
    }
    this.audioCache.clear();
    if (typeof caches !== 'undefined') {
      try {
        await caches.delete('transformers-cache');
        await caches.delete('kokoro-voices');
      } catch {
        // Ignore cache delete errors
      }
    }
  }
}

export const kokoroPlayer = new KokoroPlayer();
