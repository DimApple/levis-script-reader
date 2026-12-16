import type { CharacterStats, CharacterVoiceConfig } from '../types/script';

export interface SpeakOptions {
  voiceURI?: string;
  pitch?: number;
  rate?: number;
  onNotice?: (notice: string | null) => void;
}

export type SpeakOutcome = 'completed' | 'cancelled';

const NOVELTY_VOICE_NAMES = new Set([
  'albert',
  'bad news',
  'bahh',
  'bells',
  'boing',
  'bubbles',
  'cellos',
  'eddy',
  'flo',
  'good news',
  'grandma',
  'grandpa',
  'jester',
  'junior',
  'kathy',
  'organ',
  'reed',
  'rocko',
  'sandy',
  'shelley',
  'superstar',
  'trinoids',
  'whisper',
  'wobble',
  'zarvox',
]);

const NATURAL_VOICE_NAMES = [
  'samantha',
  'daniel',
  'alex',
  'karen',
  'moira',
  'tessa',
  'aaron',
  'nicky',
  'ava',
  'allison',
  'susan',
  'tom',
  'serena',
  'oliver',
  'microsoft aria',
  'microsoft guy',
  'microsoft jenny',
  'microsoft david',
  'microsoft zira',
];

const PITCH_OFFSETS = [1.0, 0.96, 1.05, 0.92, 1.09, 0.98];

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() ?? [];
  } catch {
    return [];
  }
}

export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSupported()) return Promise.resolve([]);
  const existing = getAvailableVoices();
  if (existing.length > 0) {
    return Promise.resolve(existing);
  }

  return new Promise((resolve) => {
    let resolved = false;
    const finish = () => {
      if (resolved) return;
      resolved = true;
      window.speechSynthesis.removeEventListener('voiceschanged', finish);
      resolve(getAvailableVoices());
    };

    try {
      window.speechSynthesis.addEventListener('voiceschanged', finish);
    } catch {
      resolve([]);
      return;
    }

    setTimeout(finish, 600);
  });
}

export function subscribeVoices(
  listener: (voices: SpeechSynthesisVoice[]) => void
): () => void {
  if (!isSpeechSupported()) return () => {};
  const handler = () => listener(getAvailableVoices());
  try {
    window.speechSynthesis.addEventListener('voiceschanged', handler);
    return () =>
      window.speechSynthesis.removeEventListener('voiceschanged', handler);
  } catch {
    return () => {};
  }
}

export function isNoveltyVoice(voice: SpeechSynthesisVoice): boolean {
  const rawName = (voice.name ?? '').toLowerCase();
  const baseName = rawName.split('(')[0].trim();
  return NOVELTY_VOICE_NAMES.has(baseName) || NOVELTY_VOICE_NAMES.has(rawName);
}

function voiceScore(voice: SpeechSynthesisVoice): number {
  let score = 0;
  const lang = (voice.lang ?? '').toLowerCase();
  const name = (voice.name ?? '').toLowerCase();

  if (lang.startsWith('en')) score += 100;
  if (voice.localService !== false) score += 50;
  if (voice.default) score += 25;
  if (!isNoveltyVoice(voice)) score += 40;

  const naturalIdx = NATURAL_VOICE_NAMES.findIndex((n) => name.includes(n));
  if (naturalIdx !== -1) {
    score += 30 - Math.min(20, naturalIdx);
  }

  return score;
}

export function getCuratedVoices(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice[] {
  return [...voices].sort((a, b) => {
    const diff = voiceScore(b) - voiceScore(a);
    if (diff !== 0) return diff;
    return (a.name ?? '').localeCompare(b.name ?? '');
  });
}

export function buildDefaultVoiceAssignments(
  characters: CharacterStats[],
  voices: SpeechSynthesisVoice[],
  existing: Record<string, CharacterVoiceConfig> = {}
): Record<string, CharacterVoiceConfig> {
  const curated = getCuratedVoices(voices);
  const tier1LocalEnglish = curated.filter(
    (v) =>
      (v.lang ?? '').toLowerCase().startsWith('en') &&
      v.localService !== false &&
      !isNoveltyVoice(v)
  );
  const tier2RemoteEnglish = curated.filter(
    (v) =>
      (v.lang ?? '').toLowerCase().startsWith('en') &&
      v.localService === false &&
      !isNoveltyVoice(v)
  );
  const tier3AnyNonNovelty = curated.filter((v) => !isNoveltyVoice(v));

  const pool =
    tier1LocalEnglish.length > 0
      ? tier1LocalEnglish
      : tier2RemoteEnglish.length > 0
        ? tier2RemoteEnglish
        : tier3AnyNonNovelty.length > 0
          ? tier3AnyNonNovelty
          : curated;

  const validVoiceURIs = new Set(voices.map((v) => v.voiceURI));

  const next: Record<string, CharacterVoiceConfig> = { ...existing };

  characters.forEach((char, idx) => {
    const prev = next[char.name];

    if (prev) {
      if (prev.voiceURI === '') {
        return;
      }
      if (voices.length === 0 || validVoiceURIs.has(prev.voiceURI)) {
        return;
      }
    }

    const chosenVoice = pool.length > 0 ? pool[idx % pool.length] : undefined;

    next[char.name] = {
      ...prev,
      voiceURI: chosenVoice?.voiceURI ?? '',
      pitch: prev?.pitch ?? PITCH_OFFSETS[idx % PITCH_OFFSETS.length],
      rate: prev?.rate ?? 1.0,
      kokoroVoiceId: prev?.kokoroVoiceId,
    };
  });

  return next;
}

export function splitSpeechChunks(text: string, maxLength = 200): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLength) return [cleaned];

  const chunks: string[] = [];
  let remaining = cleaned;

  while (remaining.length > maxLength) {
    const slice = remaining.slice(0, maxLength);
    let splitIdx = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('? '),
      slice.lastIndexOf('; ')
    );

    if (splitIdx < maxLength * 0.35) {
      splitIdx = slice.lastIndexOf(', ');
    }
    if (splitIdx < maxLength * 0.35) {
      splitIdx = slice.lastIndexOf(' ');
    }
    if (splitIdx <= 0) {
      splitIdx = maxLength - 1;
    }

    chunks.push(remaining.slice(0, splitIdx + 1).trim());
    remaining = remaining.slice(splitIdx + 1).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }
  return chunks;
}

interface UtteranceAttemptResult {
  outcome: SpeakOutcome;
  failed?: boolean;
  errorCode?: string;
}

export class SpeechController {
  private generation = 0;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private activeTimers = new Set<number>();
  private pendingResolvers = new Set<() => void>();

  private trackTimeout(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.activeTimers.delete(id);
      fn();
    }, ms);
    this.activeTimers.add(id);
    return id;
  }

  private clearTimeoutTracked(id: number | null): void {
    if (id === null) return;
    window.clearTimeout(id);
    this.activeTimers.delete(id);
  }

  private cancelInternal(cancelBrowserSynth: boolean): void {
    this.generation += 1;
    this.activeUtterance = null;

    for (const timerId of this.activeTimers) {
      window.clearTimeout(timerId);
    }
    this.activeTimers.clear();

    const resolvers = Array.from(this.pendingResolvers);
    this.pendingResolvers.clear();
    for (const resolve of resolvers) {
      resolve();
    }

    if (cancelBrowserSynth && isSpeechSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors
      }
    }
  }

  public cancel(): void {
    const shouldCancelSynth =
      isSpeechSupported() &&
      (Boolean(this.activeUtterance) ||
        window.speechSynthesis.speaking ||
        window.speechSynthesis.pending);
    this.cancelInternal(shouldCancelSynth);
  }

  private waitCancelCooldown(ms: number, expectedGen: number): Promise<boolean> {
    if (expectedGen !== this.generation) return Promise.resolve(false);
    return new Promise((resolve) => {
      let timerId: number | null = null;
      const done = () => {
        this.pendingResolvers.delete(done);
        this.clearTimeoutTracked(timerId);
        resolve(expectedGen === this.generation);
      };
      this.pendingResolvers.add(done);
      timerId = this.trackTimeout(done, ms);
    });
  }

  private waitTimedFallback(
    text: string,
    rate: number,
    expectedGen: number
  ): Promise<SpeakOutcome> {
    if (expectedGen !== this.generation) return Promise.resolve('cancelled');
    const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
    const safeRate = Math.max(0.5, rate);
    const durationMs = Math.round(
      Math.max(850, Math.min(3400, wordCount * 220)) / safeRate
    );

    return new Promise<SpeakOutcome>((resolve) => {
      let timerId: number | null = null;
      const done = () => {
        this.pendingResolvers.delete(done);
        this.clearTimeoutTracked(timerId);
        resolve(expectedGen === this.generation ? 'completed' : 'cancelled');
      };
      this.pendingResolvers.add(done);
      timerId = this.trackTimeout(done, durationMs);
    });
  }

  public async speak(
    text: string,
    options: SpeakOptions = {}
  ): Promise<SpeakOutcome> {
    const chunks = splitSpeechChunks(text);
    const synthAvailable = isSpeechSupported();
    const wasActive =
      Boolean(this.activeUtterance) ||
      this.activeTimers.size > 0 ||
      (synthAvailable &&
        (window.speechSynthesis.speaking || window.speechSynthesis.pending));

    this.cancelInternal(wasActive && synthAvailable);
    const myGen = this.generation;

    if (chunks.length === 0) {
      return 'completed';
    }

    if (!synthAvailable) {
      options.onNotice?.(
        'Browser speech synthesis is unavailable — using timed cue stepping.'
      );
      return this.waitTimedFallback(text, options.rate ?? 1, myGen);
    }

    // Only wait after cancel() when interrupting active playback; keep idle clicks synchronous
    if (wasActive) {
      const stillValid = await this.waitCancelCooldown(60, myGen);
      if (!stillValid) return 'cancelled';
    }

    const voices = getAvailableVoices();
    const matchedVoice = options.voiceURI
      ? voices.find((v) => v.voiceURI === options.voiceURI)
      : undefined;

    for (const chunk of chunks) {
      if (myGen !== this.generation) {
        return 'cancelled';
      }

      let attempt = await this.speakSingleUtterance(
        chunk,
        matchedVoice,
        options.pitch ?? 1,
        options.rate ?? 1,
        myGen,
        options.onNotice
      );

      if (attempt.outcome === 'cancelled' || myGen !== this.generation) {
        return 'cancelled';
      }

      // Retry with fallback voice if the primary attempt failed
      if (attempt.failed) {
        const fallbackVoice = matchedVoice
          ? undefined
          : getCuratedVoices(voices)[0];

        if (matchedVoice || fallbackVoice) {
          try {
            if (
              window.speechSynthesis.speaking ||
              window.speechSynthesis.pending
            ) {
              window.speechSynthesis.cancel();
              const stillValid = await this.waitCancelCooldown(60, myGen);
              if (!stillValid) return 'cancelled';
            }
          } catch {
            // Ignore cancel error
          }

          attempt = await this.speakSingleUtterance(
            chunk,
            fallbackVoice,
            1.0,
            options.rate ?? 1,
            myGen,
            options.onNotice
          );

          if (attempt.outcome === 'cancelled' || myGen !== this.generation) {
            return 'cancelled';
          }
        }
      }

      if (attempt.failed) {
        if (attempt.errorCode === 'not-allowed') {
          options.onNotice?.(
            'Browser blocked speech audio — click Rehearse or Test Voice to enable sound.'
          );
        } else {
          options.onNotice?.(
            'No system speech voice responded — switch to Built-in AI Voices or pick another voice.'
          );
        }
        return this.waitTimedFallback(chunk, options.rate ?? 1, myGen);
      }
    }

    return 'completed';
  }

  private speakSingleUtterance(
    chunk: string,
    voice: SpeechSynthesisVoice | undefined,
    pitch: number,
    rate: number,
    expectedGen: number,
    onNotice?: (notice: string | null) => void
  ): Promise<UtteranceAttemptResult> {
    return new Promise((resolve) => {
      if (expectedGen !== this.generation) {
        resolve({ outcome: 'cancelled' });
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunk);
      if (voice) {
        utterance.voice = voice;
      }
      utterance.lang = voice?.lang || 'en-US';
      utterance.volume = 1;
      utterance.rate = Math.min(2, Math.max(0.5, rate));
      utterance.pitch =
        voice && voice.localService === false
          ? 1
          : Math.min(2, Math.max(0.5, pitch));

      let settled = false;
      let started = false;
      let startWatchdog: number | null = null;
      let durationWatchdog: number | null = null;

      const cleanupWatchdogs = () => {
        this.clearTimeoutTracked(startWatchdog);
        this.clearTimeoutTracked(durationWatchdog);
        startWatchdog = null;
        durationWatchdog = null;
        this.pendingResolvers.delete(forceCancel);
      };

      const settle = (result: UtteranceAttemptResult) => {
        if (settled) return;
        settled = true;
        cleanupWatchdogs();
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
        }
        if (expectedGen !== this.generation) {
          resolve({ outcome: 'cancelled' });
        } else {
          resolve(result);
        }
      };

      const forceCancel = () => settle({ outcome: 'cancelled' });
      this.pendingResolvers.add(forceCancel);

      const armDurationWatchdog = () => {
        if (durationWatchdog !== null) return;
        const maxDurationMs = Math.max(
          12000,
          Math.round((chunk.length * 180) / utterance.rate)
        );
        durationWatchdog = this.trackTimeout(() => {
          settle({ outcome: 'completed' });
        }, maxDurationMs);
      };

      utterance.onstart = () => {
        if (settled || expectedGen !== this.generation) return;
        started = true;
        this.clearTimeoutTracked(startWatchdog);
        startWatchdog = null;
        onNotice?.(null);
        armDurationWatchdog();
      };

      utterance.onend = () => {
        settle({ outcome: 'completed' });
      };

      utterance.onerror = (event) => {
        const errCode = event?.error || 'synthesis-failed';
        if (
          expectedGen !== this.generation ||
          errCode === 'interrupted' ||
          errCode === 'canceled'
        ) {
          settle({ outcome: 'cancelled' });
        } else {
          settle({ outcome: 'completed', failed: true, errorCode: errCode });
        }
      };

      // Guard against silent/hung speech engines that never emit onstart/onerror
      startWatchdog = this.trackTimeout(() => {
        if (settled || expectedGen !== this.generation) return;
        let synthSpeaking = false;
        try {
          synthSpeaking = window.speechSynthesis.speaking;
        } catch {
          synthSpeaking = false;
        }

        if (started || synthSpeaking) {
          started = true;
          onNotice?.(null);
          armDurationWatchdog();
          return;
        }

        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore cancel error
        }
        settle({
          outcome: 'completed',
          failed: true,
          errorCode: 'timeout-start',
        });
      }, 1800);

      // Hold a reference until settled so Chromium/Safari don't GC mid-utterance
      this.activeUtterance = utterance;

      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        window.speechSynthesis.speak(utterance);
      } catch {
        settle({
          outcome: 'completed',
          failed: true,
          errorCode: 'speak-threw',
        });
      }
    });
  }
}
