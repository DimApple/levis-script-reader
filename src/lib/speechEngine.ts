import type { CharacterStats, CharacterVoiceConfig } from '../types/script';

export interface SpeakOptions {
  voiceURI?: string;
  pitch?: number;
  rate?: number;
}

export type SpeakOutcome = 'completed' | 'cancelled';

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
    return () => window.speechSynthesis.removeEventListener('voiceschanged', handler);
  } catch {
    return () => {};
  }
}

const PITCH_OFFSETS = [1.0, 0.94, 1.07, 0.88, 1.13, 0.97];

export function buildDefaultVoiceAssignments(
  characters: CharacterStats[],
  voices: SpeechSynthesisVoice[],
  existing: Record<string, CharacterVoiceConfig> = {}
): Record<string, CharacterVoiceConfig> {
  const englishVoices = voices.filter((v) =>
    v.lang.toLowerCase().startsWith('en')
  );
  const pool = englishVoices.length > 0 ? englishVoices : voices;
  const validVoiceURIs = new Set(voices.map((v) => v.voiceURI));

  const next: Record<string, CharacterVoiceConfig> = { ...existing };

  characters.forEach((char, idx) => {
    const prev = next[char.name];
    const hasValidVoice = prev?.voiceURI && validVoiceURIs.has(prev.voiceURI);

    if (prev && (hasValidVoice || voices.length === 0)) {
      return;
    }

    const chosenVoice = pool.length > 0 ? pool[idx % pool.length] : undefined;
    next[char.name] = {
      voiceURI: chosenVoice?.voiceURI ?? prev?.voiceURI ?? '',
      pitch: prev?.pitch ?? PITCH_OFFSETS[idx % PITCH_OFFSETS.length],
      rate: prev?.rate ?? 1.0,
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

export class SpeechController {
  private generation = 0;
  private fallbackTimer: number | null = null;
  private fallbackResolver: ((outcome: SpeakOutcome) => void) | null = null;

  public cancel(): void {
    this.generation += 1;

    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.fallbackResolver) {
      const resolve = this.fallbackResolver;
      this.fallbackResolver = null;
      resolve('cancelled');
    }

    if (isSpeechSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors
      }
    }
  }

  public async speak(
    text: string,
    options: SpeakOptions = {}
  ): Promise<SpeakOutcome> {
    this.cancel();
    const myGen = this.generation;
    const chunks = splitSpeechChunks(text);
    if (chunks.length === 0) {
      return 'completed';
    }

    const voices = getAvailableVoices();
    const useNativeSpeech = isSpeechSupported() && voices.length > 0;

    if (!useNativeSpeech) {
      // Timed fallback when browser has no TTS voices (e.g., muted Linux/headless)
      const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
      const rate = Math.max(0.5, options.rate ?? 1);
      const durationMs = Math.round(
        Math.max(850, Math.min(3400, wordCount * 220)) / rate
      );

      return new Promise<SpeakOutcome>((resolve) => {
        this.fallbackResolver = resolve;
        this.fallbackTimer = window.setTimeout(() => {
          this.fallbackTimer = null;
          this.fallbackResolver = null;
          if (myGen !== this.generation) {
            resolve('cancelled');
          } else {
            resolve('completed');
          }
        }, durationMs);
      });
    }

    const matchedVoice = options.voiceURI
      ? voices.find((v) => v.voiceURI === options.voiceURI)
      : undefined;

    for (const chunk of chunks) {
      if (myGen !== this.generation) {
        return 'cancelled';
      }

      const outcome = await this.speakSingleUtterance(
        chunk,
        matchedVoice,
        options.pitch ?? 1,
        options.rate ?? 1,
        myGen
      );

      if (outcome === 'cancelled' || myGen !== this.generation) {
        return 'cancelled';
      }
    }

    return 'completed';
  }

  private speakSingleUtterance(
    chunk: string,
    voice: SpeechSynthesisVoice | undefined,
    pitch: number,
    rate: number,
    expectedGen: number
  ): Promise<SpeakOutcome> {
    return new Promise((resolve) => {
      if (expectedGen !== this.generation) {
        resolve('cancelled');
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunk);
      if (voice) {
        utterance.voice = voice;
      }
      utterance.pitch = Math.min(2, Math.max(0.5, pitch));
      utterance.rate = Math.min(2, Math.max(0.5, rate));

      let settled = false;
      const settle = (outcome: SpeakOutcome) => {
        if (settled) return;
        settled = true;
        resolve(expectedGen !== this.generation ? 'cancelled' : outcome);
      };

      utterance.onend = () => settle('completed');
      utterance.onerror = (event) => {
        if (event.error === 'interrupted' || event.error === 'canceled') {
          settle('cancelled');
        } else {
          settle('completed');
        }
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        settle('completed');
      }
    });
  }
}
