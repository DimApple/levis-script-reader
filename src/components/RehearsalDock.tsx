import {
  Eye,
  EyeOff,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { RehearsalStatus } from '../hooks/useRehearsalEngine';
import type { HideMode, Scene, ScriptBlock, TtsEngine } from '../types/script';

interface RehearsalDockProps {
  status: RehearsalStatus;
  activeBlock: ScriptBlock | null;
  selectedCharacter: string | null;
  hideMode: HideMode;
  isPeeking: boolean;
  audioNotice?: string | null;
  ttsProgress?: string | null;
  activeEngine: TtsEngine;
  globalRate: number;
  filteredScene: Scene | null;
  onTogglePlayPause: () => void;
  onPrevCue: () => void;
  onNextCue: () => void;
  onStop: () => void;
  onTogglePeek: () => void;
  onHearMyLine: () => void;
  onChangeGlobalRate: (rate: number) => void;
  onClearSceneFilter: () => void;
  onSwitchToKokoro: () => void;
}

export function RehearsalDock({
  status,
  activeBlock,
  selectedCharacter,
  hideMode,
  isPeeking,
  audioNotice,
  ttsProgress,
  activeEngine,
  globalRate,
  filteredScene,
  onTogglePlayPause,
  onPrevCue,
  onNextCue,
  onStop,
  onTogglePeek,
  onHearMyLine,
  onChangeGlobalRate,
  onClearSceneFilter,
  onSwitchToKokoro,
}: RehearsalDockProps) {
  const dotClass =
    status === 'speaking'
      ? 'is-speaking'
      : status === 'waiting_for_user'
        ? 'is-user'
        : status === 'paused'
          ? 'is-paused'
          : '';

  const engineLabel = activeEngine === 'kokoro' ? 'AI Voices' : 'Browser Voices';

  let primaryLabel = 'Ready to Rehearse';
  let subLabel = selectedCharacter
    ? `Role: ${selectedCharacter} · ${engineLabel}`
    : `Reader Mode · ${engineLabel}`;

  if (status === 'speaking') {
    primaryLabel = activeBlock?.character
      ? `Speaking: ${activeBlock.character}`
      : 'Reading Direction';
    subLabel = ttsProgress || audioNotice || 'Partner cue playing';
  } else if (status === 'waiting_for_user') {
    primaryLabel = `Your Line: ${selectedCharacter ?? 'Cue'}`;
    subLabel = ttsProgress || audioNotice || 'Press Space or Next when ready';
  } else if (status === 'paused') {
    primaryLabel = 'Paused';
    subLabel = activeBlock?.character
      ? `Stopped on ${activeBlock.character}`
      : 'Press Space to resume';
  } else if (ttsProgress) {
    subLabel = ttsProgress;
  } else if (audioNotice) {
    subLabel = audioNotice;
  }

  return (
    <div className="rehearsal-dock-wrap">
      <div
        id="rehearsal-dock"
        className="rehearsal-dock"
        role="region"
        aria-label="Rehearsal playback controls"
      >
        <div className="dock-status">
          <span className={`dock-status-dot ${dotClass}`} aria-hidden="true" />
          <div className="dock-status-text">
            <span className="dock-status-primary">{primaryLabel}</span>
            <span className="dock-status-sub">{subLabel}</span>
          </div>
        </div>

        <div className="dock-controls">
          <button
            id="dock-prev-cue-btn"
            type="button"
            className="btn btn-icon btn-sm"
            onClick={onPrevCue}
            disabled={status === 'idle'}
            title="Previous cue (Left Arrow / K)"
            aria-label="Previous cue"
          >
            <SkipBack size={15} />
          </button>

          <button
            id="dock-play-pause-btn"
            type="button"
            className="btn btn-primary"
            onClick={onTogglePlayPause}
          >
            {status === 'speaking' ? (
              <>
                <Pause size={15} />
                <span>Pause</span>
              </>
            ) : status === 'waiting_for_user' ? (
              <>
                <SkipForward size={15} />
                <span>Next Line</span>
              </>
            ) : status === 'paused' ? (
              <>
                <Play size={15} />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Play size={15} />
                <span>Rehearse</span>
              </>
            )}
          </button>

          <button
            id="dock-next-cue-btn"
            type="button"
            className="btn btn-icon btn-sm"
            onClick={onNextCue}
            disabled={status === 'idle'}
            title="Next cue (Right Arrow / J)"
            aria-label="Next cue"
          >
            <SkipForward size={15} />
          </button>

          {selectedCharacter && hideMode !== 'off' && (
            <button
              id="dock-peek-btn"
              type="button"
              className="btn btn-sm"
              onClick={onTogglePeek}
              title="Toggle peek on active line (P)"
            >
              {isPeeking ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>{isPeeking ? 'Hide' : 'Peek'}</span>
            </button>
          )}

          {status === 'waiting_for_user' && (
            <button
              id="dock-hear-my-line-btn"
              type="button"
              className="btn btn-sm"
              onClick={onHearMyLine}
              title="Hear this line spoken aloud"
            >
              <Volume2 size={14} />
              <span>Hear Line</span>
            </button>
          )}

          {status !== 'idle' && (
            <button
              id="dock-stop-btn"
              type="button"
              className="btn btn-icon btn-sm"
              onClick={onStop}
              title="Stop rehearsal (Esc)"
              aria-label="Stop rehearsal"
            >
              <Square size={14} />
            </button>
          )}

          {activeEngine === 'browser' && audioNotice && (
            <button
              id="dock-switch-kokoro-btn"
              type="button"
              className="btn btn-sm"
              onClick={onSwitchToKokoro}
              title="Switch to Built-in AI Voices"
            >
              <Sparkles size={13} />
              <span>Use AI Voices</span>
            </button>
          )}
        </div>

        <div className="dock-rate-wrap">
          <label htmlFor="dock-rate-select" className="sr-only">
            Playback speed
          </label>
          <select
            id="dock-rate-select"
            className="dock-rate-select"
            value={String(globalRate)}
            onChange={(e) => onChangeGlobalRate(Number(e.target.value))}
            aria-label="Speech playback speed"
          >
            <option value="0.75">0.75x</option>
            <option value="0.9">0.9x</option>
            <option value="1">1.0x</option>
            <option value="1.15">1.15x</option>
            <option value="1.3">1.3x</option>
            <option value="1.5">1.5x</option>
          </select>
        </div>

        {filteredScene && (
          <div className="dock-scene-pill">
            <span>Scene #{filteredScene.number}</span>
            <button
              id="dock-clear-scene-filter"
              type="button"
              onClick={onClearSceneFilter}
              aria-label="Clear scene filter"
              title="Rehearse full script"
            >
              <X size={12} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
