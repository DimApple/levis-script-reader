import type { CharacterStats, CharacterVoiceConfig } from '../types/script';

export interface KokoroVoiceOption {
  id: string;
  name: string;
  accent: 'US' | 'UK';
  gender: 'Female' | 'Male';
  label: string;
}

export const KOKORO_VOICES: KokoroVoiceOption[] = [
  {
    id: 'af_heart',
    name: 'Heart',
    accent: 'US',
    gender: 'Female',
    label: 'Heart (US Female)',
  },
  {
    id: 'am_michael',
    name: 'Michael',
    accent: 'US',
    gender: 'Male',
    label: 'Michael (US Male)',
  },
  {
    id: 'af_bella',
    name: 'Bella',
    accent: 'US',
    gender: 'Female',
    label: 'Bella (US Female)',
  },
  {
    id: 'am_fenrir',
    name: 'Fenrir',
    accent: 'US',
    gender: 'Male',
    label: 'Fenrir (US Male)',
  },
  {
    id: 'bf_emma',
    name: 'Emma',
    accent: 'UK',
    gender: 'Female',
    label: 'Emma (UK Female)',
  },
  {
    id: 'bm_george',
    name: 'George',
    accent: 'UK',
    gender: 'Male',
    label: 'George (UK Male)',
  },
  {
    id: 'af_nicole',
    name: 'Nicole',
    accent: 'US',
    gender: 'Female',
    label: 'Nicole (US Female)',
  },
  {
    id: 'am_puck',
    name: 'Puck',
    accent: 'US',
    gender: 'Male',
    label: 'Puck (US Male)',
  },
  {
    id: 'af_sky',
    name: 'Sky',
    accent: 'US',
    gender: 'Female',
    label: 'Sky (US Female)',
  },
  {
    id: 'am_adam',
    name: 'Adam',
    accent: 'US',
    gender: 'Male',
    label: 'Adam (US Male)',
  },
  {
    id: 'af_sarah',
    name: 'Sarah',
    accent: 'US',
    gender: 'Female',
    label: 'Sarah (US Female)',
  },
  {
    id: 'am_echo',
    name: 'Echo',
    accent: 'US',
    gender: 'Male',
    label: 'Echo (US Male)',
  },
];

export const KOKORO_VOICE_IDS = new Set(KOKORO_VOICES.map((v) => v.id));

export function buildDefaultKokoroAssignments(
  characters: CharacterStats[],
  existing: Record<string, CharacterVoiceConfig> = {}
): Record<string, CharacterVoiceConfig> {
  const next: Record<string, CharacterVoiceConfig> = { ...existing };

  characters.forEach((char, idx) => {
    const prev = next[char.name];
    const hasValidKokoro =
      prev?.kokoroVoiceId && KOKORO_VOICE_IDS.has(prev.kokoroVoiceId);

    if (prev && hasValidKokoro) {
      return;
    }

    const assignedId = KOKORO_VOICES[idx % KOKORO_VOICES.length].id;
    next[char.name] = {
      voiceURI: prev?.voiceURI ?? '',
      pitch: prev?.pitch ?? 1.0,
      rate: prev?.rate ?? 1.0,
      kokoroVoiceId: assignedId,
    };
  });

  return next;
}

export function encodeWavFromFloat32(
  samples: Float32Array,
  sampleRate = 24000
): ArrayBuffer {
  const safeRate =
    Number.isFinite(sampleRate) && sampleRate > 0 ? Math.round(sampleRate) : 24000;
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, safeRate, true);
  view.setUint32(28, safeRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const raw = samples[i];
    const clamped = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
    const pcm =
      clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(offset, pcm, true);
    offset += 2;
  }

  return buffer;
}
