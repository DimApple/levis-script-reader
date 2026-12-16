import { useMemo, useRef, useState } from 'react';
import { RotateCcw, Trash2, Volume2, X } from 'lucide-react';
import { kokoroPlayer } from '../lib/kokoroEngine';
import { KOKORO_VOICES } from '../lib/kokoroVoices';
import {
  getCuratedVoices,
  isNoveltyVoice,
  SpeechController,
} from '../lib/speechEngine';
import type {
  CharacterStats,
  CharacterVoiceConfig,
  RehearsalPrefs,
  TtsEngine,
} from '../types/script';

interface VoicesSettingsDrawerProps {
  isOpen: boolean;
  characters: CharacterStats[];
  selectedCharacter: string | null;
  voices: SpeechSynthesisVoice[];
  voiceConfigs: Record<string, CharacterVoiceConfig>;
  prefs: RehearsalPrefs;
  activeEngine: TtsEngine;
  onChangeEngine: (engine: TtsEngine) => void;
  onClose: () => void;
  onUpdateVoiceConfig: (
    character: string,
    patch: Partial<CharacterVoiceConfig>
  ) => void;
  onResetVoices: () => void;
  onUpdatePrefs: (patch: Partial<RehearsalPrefs>) => void;
}

export function VoicesSettingsDrawer({
  isOpen,
  characters,
  selectedCharacter,
  voices,
  voiceConfigs,
  prefs,
  activeEngine,
  onChangeEngine,
  onClose,
  onUpdateVoiceConfig,
  onResetVoices,
  onUpdatePrefs,
}: VoicesSettingsDrawerProps) {
  const previewControllerRef = useRef<SpeechController | null>(null);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [testProgress, setTestProgress] = useState<string | null>(null);
  const [cacheClearedMsg, setCacheClearedMsg] = useState<string | null>(null);

  const { recommendedVoices, otherVoices } = useMemo(() => {
    const sorted = getCuratedVoices(voices);
    const recommended: SpeechSynthesisVoice[] = [];
    const other: SpeechSynthesisVoice[] = [];

    for (const v of sorted) {
      if (
        (v.lang ?? '').toLowerCase().startsWith('en') &&
        v.localService !== false &&
        !isNoveltyVoice(v)
      ) {
        recommended.push(v);
      } else {
        other.push(v);
      }
    }
    return { recommendedVoices: recommended, otherVoices: other };
  }, [voices]);

  if (!isOpen) return null;

  const getPreviewController = () => {
    if (!previewControllerRef.current) {
      previewControllerRef.current = new SpeechController();
    }
    return previewControllerRef.current;
  };

  const stopAllPreviews = () => {
    previewControllerRef.current?.cancel();
    kokoroPlayer.cancel();
    setTestProgress(null);
  };

  const handleClose = () => {
    stopAllPreviews();
    setTestNotice(null);
    setCacheClearedMsg(null);
    onClose();
  };

  const handleTestVoice = (charName: string) => {
    const cfg = voiceConfigs[charName];
    setTestNotice(null);
    setCacheClearedMsg(null);
    const sampleLine = `This is ${charName.toLowerCase()} testing cue playback.`;

    if (activeEngine === 'kokoro') {
      kokoroPlayer.unlockAudio();
      void kokoroPlayer.speak(sampleLine, {
        voiceId: cfg?.kokoroVoiceId || 'af_heart',
        rate: (cfg?.rate ?? 1) * prefs.globalRate,
        onProgress: setTestProgress,
        onNotice: setTestNotice,
      });
    } else {
      void getPreviewController().speak(sampleLine, {
        voiceURI: cfg?.voiceURI,
        pitch: cfg?.pitch ?? 1,
        rate: (cfg?.rate ?? 1) * prefs.globalRate,
        onNotice: setTestNotice,
      });
    }
  };

  return (
    <div
      className="overlay-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <section
        id="voices-settings-drawer"
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="voices-drawer-title"
      >
        <header className="panel-header">
          <h2 id="voices-drawer-title" className="panel-title">
            Voices &amp; Rehearsal
          </h2>
          <button
            id="close-voices-drawer-btn"
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={handleClose}
            aria-label="Close voices and settings"
          >
            <X size={18} />
          </button>
        </header>

        <div className="panel-body">
          <div>
            <h3 className="section-heading">Voice Engine</h3>
            <div className="engine-switcher" role="radiogroup" aria-label="Voice engine">
              <button
                id="engine-option-kokoro"
                type="button"
                role="radio"
                aria-checked={activeEngine === 'kokoro'}
                className={`engine-option ${
                  activeEngine === 'kokoro' ? 'is-active' : ''
                }`}
                onClick={() => {
                  stopAllPreviews();
                  setTestNotice(null);
                  onChangeEngine('kokoro');
                }}
              >
                <span className="engine-option-title">Built-in AI Voices</span>
                <span className="engine-option-desc">
                  Works on every device — no system voices needed. Downloads ~90
                  MB once &amp; caches locally.
                </span>
              </button>

              <button
                id="engine-option-browser"
                type="button"
                role="radio"
                aria-checked={activeEngine === 'browser'}
                className={`engine-option ${
                  activeEngine === 'browser' ? 'is-active' : ''
                }`}
                onClick={() => {
                  stopAllPreviews();
                  setTestNotice(null);
                  onChangeEngine('browser');
                }}
              >
                <span className="engine-option-title">Browser Voices</span>
                <span className="engine-option-desc">
                  Instant playback using your browser or OS voices (
                  {voices.length} detected).
                </span>
              </button>
            </div>
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <h3 className="section-heading" style={{ margin: 0 }}>
                Character Voices
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {activeEngine === 'kokoro' && (
                  <button
                    id="clear-ai-cache-btn"
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      stopAllPreviews();
                      void kokoroPlayer.clearModelCache().then(() => {
                        setCacheClearedMsg('Cleared cached AI voice audio & weights.');
                      });
                    }}
                    title="Clear cached AI voice model files"
                  >
                    <Trash2 size={13} />
                    <span>Clear Cache</span>
                  </button>
                )}
                <button
                  id="reset-voices-btn"
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    stopAllPreviews();
                    setTestNotice(null);
                    onResetVoices();
                  }}
                  title="Reset character voices to recommended defaults"
                >
                  <RotateCcw size={13} />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {activeEngine === 'browser' && voices.length === 0 && (
              <p
                className="empty-hint"
                style={{ padding: '4px 0 10px', textAlign: 'left' }}
              >
                No OS/browser voices detected. Switch to{' '}
                <strong>Built-in AI Voices</strong> above for guaranteed neural
                speech audio on this device.
              </p>
            )}

            {testProgress && (
              <div
                id="voice-test-progress"
                className="preview-summary"
                role="status"
                style={{ marginBottom: 10 }}
              >
                {testProgress}
              </div>
            )}

            {cacheClearedMsg && (
              <div
                className="preview-summary"
                role="status"
                style={{ marginBottom: 10 }}
              >
                {cacheClearedMsg}
              </div>
            )}

            {testNotice && (
              <div
                id="voice-test-notice"
                className="error-banner"
                role="status"
                style={{ marginBottom: 10 }}
              >
                {testNotice}
              </div>
            )}

            <div className="sidebar-list" style={{ gap: 10 }}>
              {characters.map((char) => {
                const cfg = voiceConfigs[char.name] ?? {
                  voiceURI: '',
                  pitch: 1,
                  rate: 1,
                  kokoroVoiceId: 'af_heart',
                };
                const isMe = char.name === selectedCharacter;

                return (
                  <div key={char.name} className="voice-card">
                    <div className="voice-card-head">
                      <div>
                        <span className="voice-char-name">{char.name}</span>
                        <span
                          className="control-label"
                          style={{ marginLeft: 8 }}
                        >
                          {char.lineCount} lines
                          {isMe ? ' · You' : ''}
                        </span>
                      </div>

                      <button
                        id={`test-voice-${char.name}`}
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleTestVoice(char.name)}
                      >
                        <Volume2 size={13} />
                        <span>Test</span>
                      </button>
                    </div>

                    {activeEngine === 'kokoro' ? (
                      <select
                        id={`kokoro-voice-select-${char.name}`}
                        className="select-control"
                        style={{ maxWidth: '100%' }}
                        value={cfg.kokoroVoiceId || 'af_heart'}
                        onChange={(e) =>
                          onUpdateVoiceConfig(char.name, {
                            kokoroVoiceId: e.target.value,
                          })
                        }
                        aria-label={`AI voice for ${char.name}`}
                      >
                        {KOKORO_VOICES.map((kv) => (
                          <option key={kv.id} value={kv.id}>
                            {kv.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        id={`voice-select-${char.name}`}
                        className="select-control"
                        style={{ maxWidth: '100%' }}
                        value={cfg.voiceURI}
                        onChange={(e) =>
                          onUpdateVoiceConfig(char.name, {
                            voiceURI: e.target.value,
                          })
                        }
                        aria-label={`Browser voice for ${char.name}`}
                      >
                        <option value="">System Default Voice</option>
                        {recommendedVoices.length > 0 && (
                          <optgroup label="Recommended Local Voices">
                            {recommendedVoices.map((v) => (
                              <option key={v.voiceURI} value={v.voiceURI}>
                                {v.name} ({v.lang})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {otherVoices.length > 0 && (
                          <optgroup label="Other Voices">
                            {otherVoices.map((v) => (
                              <option key={v.voiceURI} value={v.voiceURI}>
                                {v.name} ({v.lang})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    )}

                    <div className="voice-sliders">
                      {activeEngine === 'browser' && (
                        <label className="slider-field">
                          <span>Pitch ({cfg.pitch.toFixed(2)})</span>
                          <input
                            type="range"
                            min="0.7"
                            max="1.4"
                            step="0.02"
                            value={cfg.pitch}
                            onChange={(e) =>
                              onUpdateVoiceConfig(char.name, {
                                pitch: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                      )}

                      <label
                        className="slider-field"
                        style={
                          activeEngine === 'kokoro'
                            ? { gridColumn: '1 / -1' }
                            : undefined
                        }
                      >
                        <span>Pace ({cfg.rate.toFixed(2)}x)</span>
                        <input
                          type="range"
                          min="0.7"
                          max="1.4"
                          step="0.05"
                          value={cfg.rate}
                          onChange={(e) =>
                            onUpdateVoiceConfig(char.name, {
                              rate: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h3 className="section-heading">Rehearsal Behavior</h3>
            <div>
              <label className="pref-row" htmlFor="pref-pause-my-lines">
                <span>Pause for my lines</span>
                <input
                  id="pref-pause-my-lines"
                  type="checkbox"
                  checked={prefs.pauseForMyLines}
                  onChange={(e) =>
                    onUpdatePrefs({ pauseForMyLines: e.target.checked })
                  }
                />
              </label>

              <label className="pref-row" htmlFor="pref-read-action">
                <span>Read action / stage directions aloud</span>
                <input
                  id="pref-read-action"
                  type="checkbox"
                  checked={prefs.readActionLines}
                  onChange={(e) =>
                    onUpdatePrefs({ readActionLines: e.target.checked })
                  }
                />
              </label>

              <label className="pref-row" htmlFor="pref-read-parentheticals">
                <span>Read partner parentheticals aloud</span>
                <input
                  id="pref-read-parentheticals"
                  type="checkbox"
                  checked={prefs.readParentheticals}
                  onChange={(e) =>
                    onUpdatePrefs({ readParentheticals: e.target.checked })
                  }
                />
              </label>

              <label className="pref-row" htmlFor="pref-read-headings">
                <span>Read scene headings aloud</span>
                <input
                  id="pref-read-headings"
                  type="checkbox"
                  checked={prefs.readSceneHeadings}
                  onChange={(e) =>
                    onUpdatePrefs({ readSceneHeadings: e.target.checked })
                  }
                />
              </label>

              <label className="pref-row" htmlFor="pref-auto-advance">
                <span>Auto-advance my line after pause</span>
                <select
                  id="pref-auto-advance"
                  className="dock-rate-select"
                  value={String(prefs.autoAdvanceDelaySec)}
                  onChange={(e) =>
                    onUpdatePrefs({
                      autoAdvanceDelaySec: Number(e.target.value),
                    })
                  }
                >
                  <option value="0">Manual (Space)</option>
                  <option value="3">3 seconds</option>
                  <option value="5">5 seconds</option>
                  <option value="8">8 seconds</option>
                  <option value="12">12 seconds</option>
                </select>
              </label>
            </div>
          </div>

          <div>
            <h3 className="section-heading">Keyboard Shortcuts</h3>
            <div className="shortcut-grid">
              <div className="shortcut-item">
                <span>Play / Next Line</span>
                <span className="kbd">Space</span>
              </div>
              <div className="shortcut-item">
                <span>Next / Prev Cue</span>
                <span className="kbd">→ / ←</span>
              </div>
              <div className="shortcut-item">
                <span>Cycle Hide Mode</span>
                <span className="kbd">H</span>
              </div>
              <div className="shortcut-item">
                <span>Peek Hidden Line</span>
                <span className="kbd">P</span>
              </div>
              <div className="shortcut-item">
                <span>Bookmark Cue</span>
                <span className="kbd">B</span>
              </div>
              <div className="shortcut-item">
                <span>Stop Rehearsal</span>
                <span className="kbd">Esc</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
