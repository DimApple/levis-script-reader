import { useMemo, useRef, useState } from 'react';
import { RotateCcw, Volume2, X } from 'lucide-react';
import {
  getCuratedVoices,
  isNoveltyVoice,
  SpeechController,
} from '../lib/speechEngine';
import type {
  CharacterStats,
  CharacterVoiceConfig,
  RehearsalPrefs,
} from '../types/script';

interface VoicesSettingsDrawerProps {
  isOpen: boolean;
  characters: CharacterStats[];
  selectedCharacter: string | null;
  voices: SpeechSynthesisVoice[];
  voiceConfigs: Record<string, CharacterVoiceConfig>;
  prefs: RehearsalPrefs;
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
  onClose,
  onUpdateVoiceConfig,
  onResetVoices,
  onUpdatePrefs,
}: VoicesSettingsDrawerProps) {
  const previewControllerRef = useRef<SpeechController | null>(null);
  const [testNotice, setTestNotice] = useState<string | null>(null);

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

  const handleClose = () => {
    previewControllerRef.current?.cancel();
    setTestNotice(null);
    onClose();
  };

  const handleTestVoice = (charName: string) => {
    const cfg = voiceConfigs[charName];
    setTestNotice(null);
    void getPreviewController().speak(
      `This is ${charName.toLowerCase()} testing cue playback.`,
      {
        voiceURI: cfg?.voiceURI,
        pitch: cfg?.pitch ?? 1,
        rate: (cfg?.rate ?? 1) * prefs.globalRate,
        onNotice: setTestNotice,
      }
    );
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
              <button
                id="reset-voices-btn"
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  previewControllerRef.current?.cancel();
                  setTestNotice(null);
                  onResetVoices();
                }}
                title="Reset character voices to recommended defaults"
              >
                <RotateCcw size={13} />
                <span>Reset Voices</span>
              </button>
            </div>

            {voices.length === 0 && (
              <p
                className="empty-hint"
                style={{ padding: '4px 0 10px', textAlign: 'left' }}
              >
                System Default Voice will be used automatically when you press
                Rehearse or Test. (Your browser has not exposed individual
                voice names yet.)
              </p>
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
                      aria-label={`Voice for ${char.name}`}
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

                    <div className="voice-sliders">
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

                      <label className="slider-field">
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
