import {
  BookOpen,
  Moon,
  PanelLeft,
  Plus,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { HideMode, ScriptDocument } from '../types/script';

interface TopBarProps {
  scripts: ScriptDocument[];
  activeScript: ScriptDocument;
  selectedCharacter: string | null;
  hideMode: HideMode;
  sidebarOpen: boolean;
  theme: 'light' | 'dark';
  onToggleSidebar: () => void;
  onSelectScript: (scriptId: string) => void;
  onOpenImport: () => void;
  onSelectCharacter: (character: string | null) => void;
  onChangeHideMode: (mode: HideMode) => void;
  onOpenVoicesDrawer: () => void;
  onToggleTheme: () => void;
}

const HIDE_MODES: { value: HideMode; label: string }[] = [
  { value: 'off', label: 'Show' },
  { value: 'blur', label: 'Blur' },
  { value: 'first_words', label: 'First Words' },
  { value: 'blank', label: 'Blank' },
];

export function TopBar({
  scripts,
  activeScript,
  selectedCharacter,
  hideMode,
  sidebarOpen,
  theme,
  onToggleSidebar,
  onSelectScript,
  onOpenImport,
  onSelectCharacter,
  onChangeHideMode,
  onOpenVoicesDrawer,
  onToggleTheme,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          id="toggle-sidebar-btn"
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          aria-pressed={sidebarOpen}
          title="Toggle sidebar"
        >
          <PanelLeft size={18} />
        </button>

        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <BookOpen size={15} />
          </span>
          <span className="brand-title">Levi&apos;s Script Reader</span>
        </div>

        <div className="script-picker-wrap">
          <label htmlFor="script-selector" className="sr-only">
            Active script
          </label>
          <select
            id="script-selector"
            className="select-control"
            value={activeScript.id}
            onChange={(e) => onSelectScript(e.target.value)}
            aria-label="Select script"
          >
            {scripts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <button
            id="open-import-btn"
            type="button"
            className="btn btn-sm"
            onClick={onOpenImport}
          >
            <Plus size={14} />
            <span>Import</span>
          </button>
        </div>
      </div>

      <div className="topbar-center">
        <div className="control-group">
          <label htmlFor="character-role-select" className="control-label">
            Playing as
          </label>
          <select
            id="character-role-select"
            className="select-control"
            value={selectedCharacter ?? ''}
            onChange={(e) =>
              onSelectCharacter(e.target.value ? e.target.value : null)
            }
          >
            <option value="">Reader Mode (All)</option>
            {activeScript.characters.map((char) => (
              <option key={char.name} value={char.name}>
                {char.name} ({char.lineCount} lines)
              </option>
            ))}
          </select>
        </div>

        <div className="control-group" role="group" aria-label="Hide my lines mode">
          <span className="control-label hide-label-desktop">Hide</span>
          <div className="segmented">
            {HIDE_MODES.map((mode) => (
              <button
                key={mode.value}
                id={`hide-mode-${mode.value}`}
                type="button"
                className={`segmented-btn ${hideMode === mode.value ? 'is-active' : ''}`}
                disabled={!selectedCharacter}
                onClick={() => onChangeHideMode(mode.value)}
                aria-pressed={hideMode === mode.value}
                title={
                  selectedCharacter
                    ? `Hide ${selectedCharacter}'s lines: ${mode.label}`
                    : 'Select a character first to hide lines'
                }
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="topbar-right">
        <button
          id="open-voices-drawer-btn"
          type="button"
          className="btn"
          onClick={onOpenVoicesDrawer}
          aria-label="Open voices and rehearsal settings"
        >
          <SlidersHorizontal size={15} />
          <span>Voices &amp; Settings</span>
        </button>

        <button
          id="toggle-theme-btn"
          type="button"
          className="btn btn-icon"
          onClick={onToggleTheme}
          aria-label={
            theme === 'light'
              ? 'Switch to Rehearsal Room dark theme'
              : 'Switch to Ivory Script light theme'
          }
          title={theme === 'light' ? 'Dark Rehearsal Room' : 'Light Ivory Script'}
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </div>
    </header>
  );
}
