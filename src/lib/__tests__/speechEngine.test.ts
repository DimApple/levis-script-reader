import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('defaults to System Default Voice ("") when no reliable local English voice exists', () => {
    const voices: SpeechSynthesisVoice[] = [
      makeVoice({ name: 'Bubbles', voiceURI: 'Bubbles', localService: true }),
      makeVoice({
        name: 'Google UK English',
        voiceURI: 'Google UK English',
        localService: false,
      }),
    ];

    const assigned = buildDefaultVoiceAssignments(chars, voices);
    expect(assigned.LEVI.voiceURI).toBe('');
    expect(assigned.MAYA.voiceURI).toBe('');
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
    expect(spokenUtterances[0].pitch).toBe(1.12);

    // Simulate selected voice failing
    spokenUtterances[0].onerror?.({ error: 'synthesis-failed' });
    await vi.advanceTimersByTimeAsync(70);

    // Second attempt should omit voice and reset pitch to 1
    expect(synthMock.speak).toHaveBeenCalledTimes(2);
    expect(spokenUtterances[1].voice).toBeNull();
    expect(spokenUtterances[1].pitch).toBe(1);

    spokenUtterances[1].onstart?.(new Event('start'));
    spokenUtterances[1].onend?.(new Event('end'));

    await expect(promise).resolves.toBe('completed');
  });
});
