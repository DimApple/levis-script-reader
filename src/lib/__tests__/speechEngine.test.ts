import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDefaultKokoroAssignments,
  encodeWavFromFloat32,
} from '../kokoroVoices';
import {
  buildDefaultVoiceAssignments,
  SpeechController,
} from '../speechEngine';
import type { CharacterStats } from '../../types/script';

interface MockUtterance {
  text: string;
  voice: SpeechSynthesisVoice | null;
  lang: string;
  volume: number;
  pitch: number;
  rate: number;
  onstart: ((ev: Event) => void) | null;
  onend: ((ev: Event) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
}

function makeVoice(
  overrides: Partial<SpeechSynthesisVoice>
): SpeechSynthesisVoice {
  return {
    default: false,
    lang: 'en-US',
    localService: true,
    name: 'Samantha',
    voiceURI: 'Samantha',
    ...overrides,
  };
}

describe('buildDefaultVoiceAssignments', () => {
  const chars: CharacterStats[] = [
    { name: 'LEVI', lineCount: 5, wordCount: 40, sceneCount: 2 },
    { name: 'MAYA', lineCount: 4, wordCount: 30, sceneCount: 2 },
  ];

  it('skips macOS novelty voices and remote voices when local English voices exist', () => {
    const voices: SpeechSynthesisVoice[] = [
      makeVoice({ name: 'Bubbles', voiceURI: 'Bubbles', localService: true }),
      makeVoice({ name: 'Albert', voiceURI: 'Albert', localService: true }),
      makeVoice({ name: 'Boing', voiceURI: 'Boing', localService: true }),
      makeVoice({
        name: 'Google US English',
        voiceURI: 'Google US English',
        localService: false,
      }),
      makeVoice({
        name: 'Samantha',
        voiceURI: 'Samantha',
        localService: true,
        default: true,
      }),
      makeVoice({
        name: 'Daniel',
        voiceURI: 'Daniel',
        lang: 'en-GB',
        localService: true,
      }),
    ];

    const assigned = buildDefaultVoiceAssignments(chars, voices);
    expect(assigned.LEVI.voiceURI).toBe('Samantha');
    expect(assigned.MAYA.voiceURI).toBe('Daniel');
  });

  it('uses remote English voices (Tier 2) when no local English voices exist', () => {
    const voices: SpeechSynthesisVoice[] = [
      makeVoice({ name: 'Bubbles', voiceURI: 'Bubbles', localService: true }),
      makeVoice({
        name: 'Google US English',
        voiceURI: 'Google US English',
        localService: false,
      }),
      makeVoice({
        name: 'Google UK English Female',
        voiceURI: 'Google UK English Female',
        lang: 'en-GB',
        localService: false,
      }),
    ];

    const assigned = buildDefaultVoiceAssignments(chars, voices);
    expect(assigned.LEVI.voiceURI).toBe('Google UK English Female');
    expect(assigned.MAYA.voiceURI).toBe('Google US English');
  });

  it('falls back to non-novelty voices before empty System Default when only non-English voices exist', () => {
    const voices: SpeechSynthesisVoice[] = [
      makeVoice({ name: 'Thomas', voiceURI: 'Thomas', lang: 'fr-FR' }),
    ];

    const assigned = buildDefaultVoiceAssignments(chars, voices);
    expect(assigned.LEVI.voiceURI).toBe('Thomas');
    expect(assigned.MAYA.voiceURI).toBe('Thomas');
  });

  it('defaults to empty string only when browser exposes 0 voices', () => {
    const assigned = buildDefaultVoiceAssignments(chars, []);
    expect(assigned.LEVI.voiceURI).toBe('');
    expect(assigned.MAYA.voiceURI).toBe('');
  });
});

describe('kokoroVoices helpers', () => {
  it('assigns distinct Kokoro actor voices to characters', () => {
    const chars: CharacterStats[] = [
      { name: 'LEVI', lineCount: 5, wordCount: 40, sceneCount: 2 },
      { name: 'MAYA', lineCount: 4, wordCount: 30, sceneCount: 2 },
    ];
    const assigned = buildDefaultKokoroAssignments(chars);
    expect(assigned.LEVI.kokoroVoiceId).toBe('af_heart');
    expect(assigned.MAYA.kokoroVoiceId).toBe('am_michael');
  });

  it('encodes sanitized 16-bit mono PCM WAV buffers from Float32Array', () => {
    const samples = new Float32Array([
      0,
      0.5,
      -0.5,
      1.8,
      -2.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]);
    const wav = encodeWavFromFloat32(samples, 24000);
    const view = new DataView(wav);

    expect(wav.byteLength).toBe(44 + samples.length * 2);
    expect(String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))).toBe('RIFF');
    expect(String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))).toBe('WAVE');
    expect(view.getUint32(24, true)).toBe(24000);

    // Clamped +1.8 -> +32767, -2.5 -> -32768, NaN/Inf -> 0
    expect(view.getInt16(44 + 3 * 2, true)).toBe(32767);
    expect(view.getInt16(44 + 4 * 2, true)).toBe(-32768);
    expect(view.getInt16(44 + 5 * 2, true)).toBe(0);
    expect(view.getInt16(44 + 6 * 2, true)).toBe(0);
  });
});

describe('SpeechController', () => {
  let spokenUtterances: MockUtterance[] = [];
  let synthMock: {
    speaking: boolean;
    pending: boolean;
    paused: boolean;
    getVoices: ReturnType<typeof vi.fn>;
    speak: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    spokenUtterances = [];

    class MockSpeechSynthesisUtterance implements MockUtterance {
      public text: string;
      public voice: SpeechSynthesisVoice | null = null;
      public lang = '';
      public volume = 1;
      public pitch = 1;
      public rate = 1;
      public onstart: ((ev: Event) => void) | null = null;
      public onend: ((ev: Event) => void) | null = null;
      public onerror: ((ev: { error?: string }) => void) | null = null;

      constructor(text = '') {
        this.text = text;
      }
    }

    synthMock = {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: vi.fn(() => []),
      speak: vi.fn((u: MockUtterance) => {
        spokenUtterances.push(u);
      }),
      cancel: vi.fn(() => {
        synthMock.speaking = false;
        synthMock.pending = false;
      }),
      resume: vi.fn(() => {
        synthMock.paused = false;
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    Object.defineProperty(window, 'speechSynthesis', {
      value: synthMock,
      configurable: true,
    });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: MockSpeechSynthesisUtterance,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      value: MockSpeechSynthesisUtterance,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('calls speechSynthesis.speak synchronously without cancel when idle, even if getVoices() is empty', async () => {
    const controller = new SpeechController();
    const promise = controller.speak('Hello there.');

    expect(synthMock.cancel).not.toHaveBeenCalled();
    expect(synthMock.speak).toHaveBeenCalledTimes(1);
    expect(spokenUtterances[0].voice).toBeNull();
    expect(spokenUtterances[0].lang).toBe('en-US');

    spokenUtterances[0].onstart?.(new Event('start'));
    spokenUtterances[0].onend?.(new Event('end'));

    await expect(promise).resolves.toBe('completed');
  });

  it('cancels and waits briefly before speaking when interrupting an active utterance', async () => {
    synthMock.speaking = true;
    const controller = new SpeechController();
    const promise = controller.speak('Interrupting cue.');

    expect(synthMock.cancel).toHaveBeenCalledTimes(1);
    expect(synthMock.speak).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(65);

    expect(synthMock.speak).toHaveBeenCalledTimes(1);
    spokenUtterances[0].onstart?.(new Event('start'));
    spokenUtterances[0].onend?.(new Event('end'));

    await expect(promise).resolves.toBe('completed');
  });

  it('automatically retries with OS Default Voice if a specific voice fails', async () => {
    const samantha = makeVoice({
      name: 'Samantha',
      voiceURI: 'Samantha',
      lang: 'en-US',
    });
    synthMock.getVoices.mockReturnValue([samantha]);

    const controller = new SpeechController();
    const promise = controller.speak('Testing fallback voice.', {
      voiceURI: 'Samantha',
      pitch: 1.12,
      rate: 1.0,
    });

    expect(synthMock.speak).toHaveBeenCalledTimes(1);
    expect(spokenUtterances[0].voice).toBe(samantha);

    spokenUtterances[0].onerror?.({ error: 'synthesis-failed' });
    await vi.advanceTimersByTimeAsync(70);

    expect(synthMock.speak).toHaveBeenCalledTimes(2);
    expect(spokenUtterances[1].voice).toBeNull();
    expect(spokenUtterances[1].pitch).toBe(1);

    spokenUtterances[1].onstart?.(new Event('start'));
    spokenUtterances[1].onend?.(new Event('end'));

    await expect(promise).resolves.toBe('completed');
  });

  it('automatically retries System Default failure on top curated voice when browser voices exist', async () => {
    const googleUs = makeVoice({
      name: 'Google US English',
      voiceURI: 'Google US English',
      lang: 'en-US',
      localService: false,
    });
    synthMock.getVoices.mockReturnValue([googleUs]);

    const controller = new SpeechController();
    const promise = controller.speak('Testing system default fallback.', {
      voiceURI: '',
      rate: 1.0,
    });

    expect(synthMock.speak).toHaveBeenCalledTimes(1);
    expect(spokenUtterances[0].voice).toBeNull();

    // System default fails -> retries with Google US English
    spokenUtterances[0].onerror?.({ error: 'synthesis-failed' });
    await vi.advanceTimersByTimeAsync(70);

    expect(synthMock.speak).toHaveBeenCalledTimes(2);
    expect(spokenUtterances[1].voice).toBe(googleUs);

    spokenUtterances[1].onstart?.(new Event('start'));
    spokenUtterances[1].onend?.(new Event('end'));

    await expect(promise).resolves.toBe('completed');
  });
});
