import { useCallback, useEffect, useMemo, useState } from 'react';
import { ImportModal } from './components/ImportModal';
import { RehearsalDock } from './components/RehearsalDock';
import { ScriptPage } from './components/ScriptPage';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { VoicesSettingsDrawer } from './components/VoicesSettingsDrawer';
import { useRehearsalEngine } from './hooks/useRehearsalEngine';
import { buildDefaultKokoroAssignments } from './lib/kokoroVoices';
import {
  buildDefaultVoiceAssignments,
  getAvailableVoices,
  loadVoices,
  subscribeVoices,
} from './lib/speechEngine';
import {
  createDefaultWorkspace,
  deleteScriptAndWorkspace,
  getSavedTheme,
  getSavedTtsEnginePreference,
  loadAppSnapshot,
  saveScript,
  saveWorkspace,
  setSavedActiveScriptId,
  setSavedTheme,
  setSavedTtsEnginePreference,
} from './lib/storage';
import type {
  CharacterVoiceConfig,
  HideMode,
  RehearsalPrefs,
  ScriptBookmark,
  ScriptDocument,
  ScriptNote,
  ScriptWorkspaceState,
  TtsEngine,
  TtsEnginePreference,
} from './types/script';

const HIDE_CYCLE: HideMode[] = ['off', 'blur', 'first_words', 'blank'];

const LOADING_SCRIPT: ScriptDocument = {
  id: 'loading',
  title: 'Loading…',
  format: 'fountain',
  importedAt: 0,
  pageCount: 1,
  blocks: [],
  scenes: [],
  characters: [],
};

export function App() {
  const [scripts, setScripts] = useState<ScriptDocument[]>([]);
  const [workspaces, setWorkspaces] = useState<
    Record<string, ScriptWorkspaceState>
  >({});
  const [activeScriptId, setActiveScriptId] = useState<string>('');
  const [isReady, setIsReady] = useState(false);

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    getAvailableVoices()
  );
  const [ttsEnginePref, setTtsEnginePref] = useState<TtsEnginePreference>(() =>
    getSavedTtsEnginePreference()
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getSavedTheme());
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 960 : true
  );
  const [isVoicesOpen, setIsVoicesOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [sceneFilterId, setSceneFilterId] = useState<string | null>(null);
  const [focusedSceneId, setFocusedSceneId] = useState<string | null>(null);

  // Hydrate scripts & workspaces from IndexedDB
  useEffect(() => {
    let active = true;
    void loadAppSnapshot().then((snapshot) => {
      if (!active) return;
      setScripts(snapshot.scripts);
      setWorkspaces(snapshot.workspaces);
      setActiveScriptId(snapshot.activeScriptId);
      setIsReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Load browser TTS voices
  useEffect(() => {
    let active = true;
    void loadVoices().then((loaded) => {
      if (active) setVoices(loaded);
    });
    const unsubscribe = subscribeVoices((updated) => {
      if (active) setVoices(updated);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Apply theme attribute to root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    setSavedTheme(theme);
  }, [theme]);

  // Auto-collapse sidebar drawer if viewport shrinks to mobile size
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 960px)');
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setSidebarOpen(false);
      }
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const activeScript = useMemo(() => {
    return (
      scripts.find((s) => s.id === activeScriptId) ?? scripts[0] ?? null
    );
  }, [scripts, activeScriptId]);

  const activeWorkspace = useMemo(() => {
    if (!activeScript) return null;
    return (
      workspaces[activeScript.id] ?? createDefaultWorkspace(activeScript)
    );
  }, [activeScript, workspaces]);

  const mutateWorkspace = useCallback(
    (
      scriptId: string,
      updater: (prev: ScriptWorkspaceState) => ScriptWorkspaceState
    ) => {
      setWorkspaces((prev) => {
        const script = scripts.find((s) => s.id === scriptId);
        const base =
          prev[scriptId] ??
          (script ? createDefaultWorkspace(script) : undefined);
        if (!base) return prev;
        const nextWs = updater(base);
        void saveWorkspace(nextWs);
        return { ...prev, [scriptId]: nextWs };
      });
    },
    [scripts]
  );

  const activeEngine: TtsEngine =
    ttsEnginePref === 'auto'
      ? voices.length > 0
        ? 'browser'
        : 'kokoro'
      : ttsEnginePref;

  const effectiveVoiceConfigs = useMemo(() => {
    if (!activeScript || !activeWorkspace) return {};
    const withBrowser = buildDefaultVoiceAssignments(
      activeScript.characters,
      voices,
      activeWorkspace.voiceConfigs
    );
    return buildDefaultKokoroAssignments(activeScript.characters, withBrowser);
  }, [activeScript, activeWorkspace, voices]);

  const handleCycleHideMode = useCallback(() => {
    if (!activeScript || !activeWorkspace?.selectedCharacter) return;
    const idx = HIDE_CYCLE.indexOf(activeWorkspace.hideMode);
    const nextMode = HIDE_CYCLE[(idx + 1) % HIDE_CYCLE.length];
    mutateWorkspace(activeScript.id, (ws) => ({
      ...ws,
      hideMode: nextMode,
    }));
  }, [activeScript, activeWorkspace, mutateWorkspace]);

  const handleToggleBookmark = useCallback(
    (blockIndex: number) => {
      if (!activeScript) return;
      const block = activeScript.blocks[blockIndex];
      if (!block) return;
      const scene = activeScript.scenes.find((s) => s.id === block.sceneId);

      mutateWorkspace(activeScript.id, (ws) => {
        const exists = ws.bookmarks.some((b) => b.blockId === block.id);
        if (exists) {
          return {
            ...ws,
            bookmarks: ws.bookmarks.filter((b) => b.blockId !== block.id),
          };
        }

        const excerptPrefix = block.character ? `${block.character}: ` : '';
        const rawExcerpt = `${excerptPrefix}${block.text}`;
        const excerpt =
          rawExcerpt.length > 84
            ? `${rawExcerpt.slice(0, 84)}…`
            : rawExcerpt;

        const nextBookmark: ScriptBookmark = {
          id: `bm-${block.id}-${Date.now()}`,
          blockId: block.id,
          blockIndex: block.index,
          sceneHeading: scene?.heading ?? 'SCENE',
          excerpt,
          createdAt: Date.now(),
        };
        return {
          ...ws,
          bookmarks: [...ws.bookmarks, nextBookmark].sort(
            (a, b) => a.blockIndex - b.blockIndex
          ),
        };
      });
    },
    [activeScript, mutateWorkspace]
  );

  // Dummy fallback objects before async hydration completes
  const fallbackScript: ScriptDocument = activeScript ?? LOADING_SCRIPT;

  const fallbackWorkspace: ScriptWorkspaceState = useMemo(() => {
    const base = activeWorkspace ?? createDefaultWorkspace(fallbackScript, null);
    return {
      ...base,
      voiceConfigs: effectiveVoiceConfigs,
    };
  }, [activeWorkspace, effectiveVoiceConfigs, fallbackScript]);

  const refreshVoicesIfNeeded = useCallback(() => {
    if (voices.length > 0) return;
    const latest = getAvailableVoices();
    if (latest.length > 0) {
      setVoices(latest);
    }
  }, [voices.length]);

  const engine = useRehearsalEngine({
    script: fallbackScript,
    workspace: fallbackWorkspace,
    sceneFilterId,
    activeEngine,
    isOverlayOpen: isVoicesOpen || isImportOpen,
    onCycleHideMode: handleCycleHideMode,
    onToggleBookmark: handleToggleBookmark,
    onRefreshVoices: refreshVoicesIfNeeded,
  });

  // Close overlays with Escape
  useEffect(() => {
    if (!isVoicesOpen && !isImportOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsVoicesOpen(false);
        setIsImportOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isImportOpen, isVoicesOpen]);

  const handleSelectScript = (scriptId: string) => {
    engine.stop();
    setSceneFilterId(null);
    setFocusedSceneId(null);
    setActiveScriptId(scriptId);
    setSavedActiveScriptId(scriptId);
  };

  const handleImportScript = (doc: ScriptDocument) => {
    engine.stop();
    const ws = createDefaultWorkspace(doc, null);
    setScripts((prev) => [doc, ...prev]);
    setWorkspaces((prev) => ({ ...prev, [doc.id]: ws }));
    setSceneFilterId(null);
    setFocusedSceneId(null);
    setActiveScriptId(doc.id);
    setSavedActiveScriptId(doc.id);
    void saveScript(doc);
    void saveWorkspace(ws);
  };

  const handleDeleteScript = (scriptId: string) => {
    if (scripts.length <= 1) return;
    const remaining = scripts.filter((s) => s.id !== scriptId);
    setScripts(remaining);
    setWorkspaces((prev) => {
      const next = { ...prev };
      delete next[scriptId];
      return next;
    });
    if (activeScriptId === scriptId && remaining[0]) {
      engine.stop();
      setSceneFilterId(null);
      setActiveScriptId(remaining[0].id);
      setSavedActiveScriptId(remaining[0].id);
    }
    void deleteScriptAndWorkspace(scriptId);
  };

  const handleJumpToBlock = (blockIndex: number) => {
    const block = activeScript?.blocks[blockIndex];
    if (block) {
      setFocusedSceneId(block.sceneId);
    }
    const el = document.getElementById(`script-block-${blockIndex}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleRehearseScene = (sceneId: string) => {
    if (!activeScript) return;
    const scene = activeScript.scenes.find((s) => s.id === sceneId);
    if (!scene) return;
    setSceneFilterId(sceneId);
    setFocusedSceneId(sceneId);
    engine.start(scene.startBlockIndex, sceneId);
  };

  const handleSaveNote = (blockIndex: number, text: string) => {
    if (!activeScript) return;
    const block = activeScript.blocks[blockIndex];
    if (!block) return;

    mutateWorkspace(activeScript.id, (ws) => {
      const existing = ws.notes.find((n) => n.blockId === block.id);
      if (existing) {
        return {
          ...ws,
          notes: ws.notes.map((n) =>
            n.blockId === block.id
              ? { ...n, text, updatedAt: Date.now() }
              : n
          ),
        };
      }
      const nextNote: ScriptNote = {
        id: `note-${block.id}-${Date.now()}`,
        blockId: block.id,
        blockIndex: block.index,
        text,
        updatedAt: Date.now(),
      };
      return {
        ...ws,
        notes: [...ws.notes, nextNote].sort(
          (a, b) => a.blockIndex - b.blockIndex
        ),
      };
    });
  };

  const handleDeleteNote = (blockId: string) => {
    if (!activeScript) return;
    mutateWorkspace(activeScript.id, (ws) => ({
      ...ws,
      notes: ws.notes.filter((n) => n.blockId !== blockId),
    }));
  };

  const handleUpdateVoiceConfig = (
    character: string,
    patch: Partial<CharacterVoiceConfig>
  ) => {
    if (!activeScript) return;
    mutateWorkspace(activeScript.id, (ws) => {
      const current = ws.voiceConfigs[character] ??
        effectiveVoiceConfigs[character] ?? {
          voiceURI: '',
          pitch: 1,
          rate: 1,
        };
      return {
        ...ws,
        voiceConfigs: {
          ...ws.voiceConfigs,
          [character]: { ...current, ...patch },
        },
      };
    });
  };

  const handleResetVoices = () => {
    if (!activeScript) return;
    mutateWorkspace(activeScript.id, (ws) => ({
      ...ws,
      voiceConfigs: {},
    }));
  };

  const handleUpdatePrefs = (patch: Partial<RehearsalPrefs>) => {
    if (!activeScript) return;
    mutateWorkspace(activeScript.id, (ws) => ({
      ...ws,
      prefs: { ...ws.prefs, ...patch },
    }));
  };

  if (!isReady || !activeScript || !activeWorkspace) {
    return (
      <div className="app-shell">
        <div className="empty-hint" style={{ margin: 'auto' }}>
          Opening script workspace…
        </div>
      </div>
    );
  }

  const activeBlock =
    engine.activeBlockIndex !== null
      ? activeScript.blocks[engine.activeBlockIndex] ?? null
      : null;

  const activeSceneId = activeBlock?.sceneId ?? focusedSceneId;
  const filteredScene = sceneFilterId
    ? activeScript.scenes.find((s) => s.id === sceneFilterId) ?? null
    : null;

  return (
    <div className="app-shell">
      <TopBar
        scripts={scripts}
        activeScript={activeScript}
        selectedCharacter={activeWorkspace.selectedCharacter}
        hideMode={activeWorkspace.hideMode}
        sidebarOpen={sidebarOpen}
        theme={theme}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onSelectScript={handleSelectScript}
        onOpenImport={() => setIsImportOpen(true)}
        onSelectCharacter={(character) =>
          mutateWorkspace(activeScript.id, (ws) => ({
            ...ws,
            selectedCharacter: character,
            hideMode: character ? ws.hideMode : 'off',
          }))
        }
        onChangeHideMode={(mode) =>
          mutateWorkspace(activeScript.id, (ws) => ({
            ...ws,
            hideMode: mode,
          }))
        }
        onOpenVoicesDrawer={() => {
          refreshVoicesIfNeeded();
          setIsVoicesOpen(true);
        }}
        onToggleTheme={() =>
          setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
        }
      />

      <div className="workspace-body">
        <Sidebar
          isOpen={sidebarOpen}
          scripts={scripts}
          activeScript={activeScript}
          selectedCharacter={activeWorkspace.selectedCharacter}
          sceneFilterId={sceneFilterId}
          activeSceneId={activeSceneId}
          bookmarks={activeWorkspace.bookmarks}
          notes={activeWorkspace.notes}
          onCloseMobile={() => {
            if (window.innerWidth <= 960) {
              setSidebarOpen(false);
            }
          }}
          onCloseSidebar={() => setSidebarOpen(false)}
          onJumpToBlock={handleJumpToBlock}
          onRehearseScene={handleRehearseScene}
          onRemoveBookmark={(blockId) => {
            const bm = activeWorkspace.bookmarks.find(
              (b) => b.blockId === blockId
            );
            if (bm) handleToggleBookmark(bm.blockIndex);
          }}
          onRemoveNote={handleDeleteNote}
          onSelectScript={handleSelectScript}
          onDeleteScript={handleDeleteScript}
          onOpenImport={() => setIsImportOpen(true)}
        />

        <ScriptPage
          script={activeScript}
          selectedCharacter={activeWorkspace.selectedCharacter}
          hideMode={activeWorkspace.hideMode}
          sceneFilterId={sceneFilterId}
          rehearsalStatus={engine.status}
          activeBlockIndex={engine.activeBlockIndex}
          isPeekingActiveLine={engine.isPeeking}
          bookmarks={activeWorkspace.bookmarks}
          notes={activeWorkspace.notes}
          onStartRehearsalFrom={(idx) => engine.start(idx)}
          onToggleBookmark={handleToggleBookmark}
          onSaveNote={handleSaveNote}
          onDeleteNote={handleDeleteNote}
          onClearSceneFilter={() => setSceneFilterId(null)}
        />
      </div>

      <RehearsalDock
        status={engine.status}
        activeBlock={activeBlock}
        selectedCharacter={activeWorkspace.selectedCharacter}
        hideMode={activeWorkspace.hideMode}
        isPeeking={engine.isPeeking}
        audioNotice={engine.audioNotice}
        ttsProgress={engine.ttsProgress}
        activeEngine={activeEngine}
        globalRate={activeWorkspace.prefs.globalRate}
        filteredScene={filteredScene}
        onTogglePlayPause={engine.togglePlayPause}
        onPrevCue={engine.prevCue}
        onNextCue={engine.nextCue}
        onStop={engine.stop}
        onTogglePeek={engine.togglePeek}
        onHearMyLine={() => void engine.speakCurrentLineOnce()}
        onChangeGlobalRate={(rate) => handleUpdatePrefs({ globalRate: rate })}
        onClearSceneFilter={() => setSceneFilterId(null)}
        onSwitchToKokoro={() => {
          engine.stop();
          setTtsEnginePref('kokoro');
          setSavedTtsEnginePreference('kokoro');
        }}
      />

      <VoicesSettingsDrawer
        isOpen={isVoicesOpen}
        characters={activeScript.characters}
        selectedCharacter={activeWorkspace.selectedCharacter}
        voices={voices}
        voiceConfigs={effectiveVoiceConfigs}
        prefs={activeWorkspace.prefs}
        activeEngine={activeEngine}
        onChangeEngine={(nextEngine) => {
          engine.stop();
          setTtsEnginePref(nextEngine);
          setSavedTtsEnginePreference(nextEngine);
        }}
        onClose={() => setIsVoicesOpen(false)}
        onUpdateVoiceConfig={handleUpdateVoiceConfig}
        onResetVoices={handleResetVoices}
        onUpdatePrefs={handleUpdatePrefs}
      />

      <ImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImportScript={handleImportScript}
      />
    </div>
  );
}

export default App;
