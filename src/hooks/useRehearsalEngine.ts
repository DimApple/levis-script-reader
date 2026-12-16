import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SpeechController } from '../lib/speechEngine';
import type {
  RehearsalPrefs,
  ScriptBlock,
  ScriptDocument,
  ScriptWorkspaceState,
} from '../types/script';

export type RehearsalStatus = 'idle' | 'speaking' | 'waiting_for_user' | 'paused';

interface UseRehearsalEngineParams {
  script: ScriptDocument;
  workspace: ScriptWorkspaceState;
  sceneFilterId: string | null;
  isOverlayOpen: boolean;
  onCycleHideMode: () => void;
  onToggleBookmark: (blockIndex: number) => void;
  onRefreshVoices?: () => void;
}

function computeRehearsableIndices(
  blocks: ScriptBlock[],
  prefs: RehearsalPrefs,
  selectedCharacter: string | null,
  filterSceneId: string | null
): number[] {
  const indices: number[] = [];

  for (const block of blocks) {
    if (filterSceneId && block.sceneId !== filterSceneId) {
      continue;
    }

    if (block.type === 'dialogue') {
      indices.push(block.index);
    } else if (block.type === 'action' && prefs.readActionLines) {
      indices.push(block.index);
    } else if (block.type === 'scene_heading' && prefs.readSceneHeadings) {
      indices.push(block.index);
    } else if (
      block.type === 'parenthetical' &&
      prefs.readParentheticals &&
      (!selectedCharacter || block.character !== selectedCharacter)
    ) {
      indices.push(block.index);
    }
  }

  return indices;
}

export function useRehearsalEngine({
  script,
  workspace,
  sceneFilterId,
  isOverlayOpen,
  onCycleHideMode,
  onToggleBookmark,
  onRefreshVoices,
}: UseRehearsalEngineParams) {
  const [status, setStatus] = useState<RehearsalStatus>('idle');
  const [activeBlockIndex, setActiveBlockIndex] = useState<number | null>(null);
  const [isPeeking, setIsPeeking] = useState(false);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

  const controllerRef = useRef<SpeechController | null>(null);
  const sessionTokenRef = useRef(0);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const getController = useCallback(() => {
    if (!controllerRef.current) {
      controllerRef.current = new SpeechController();
    }
    return controllerRef.current;
  }, []);

  const rehearsableIndices = useMemo(
    () =>
      computeRehearsableIndices(
        script.blocks,
        workspace.prefs,
        workspace.selectedCharacter,
        sceneFilterId
      ),
    [
      script.blocks,
      workspace.prefs,
      workspace.selectedCharacter,
      sceneFilterId,
    ]
  );

  const scriptRef = useRef(script);
  const workspaceRef = useRef(workspace);
  const rehearsableRef = useRef(rehearsableIndices);
  const onRefreshVoicesRef = useRef(onRefreshVoices);

  useEffect(() => {
    scriptRef.current = script;
    workspaceRef.current = workspace;
    rehearsableRef.current = rehearsableIndices;
    onRefreshVoicesRef.current = onRefreshVoices;
  }, [onRefreshVoices, rehearsableIndices, script, workspace]);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  const isUserLine = useCallback((block: ScriptBlock): boolean => {
    const selected = workspaceRef.current.selectedCharacter;
    return Boolean(
      selected && block.type === 'dialogue' && block.character === selected
    );
  }, []);

  const scrollToBlock = useCallback((block: ScriptBlock) => {
    const el = document.getElementById(`script-block-${block.index}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const stop = useCallback(() => {
    sessionTokenRef.current += 1;
    clearAutoAdvance();
    controllerRef.current?.cancel();
    setStatus('idle');
    setActiveBlockIndex(null);
    setIsPeeking(false);
    setAudioNotice(null);
  }, [clearAutoAdvance]);

  // Cancel speech cleanly on script switch or unmount
  useEffect(() => {
    return () => {
      clearAutoAdvance();
      controllerRef.current?.cancel();
    };
  }, [clearAutoAdvance, script.id]);

  const processBlockRef = useRef<
    (blockIndex: number, sessionToken: number) => Promise<void>
  >(async () => {});

  const processBlockAt = useCallback(
    async (blockIndex: number, sessionToken: number) => {
      if (sessionToken !== sessionTokenRef.current) return;

      const currentScript = scriptRef.current;
      const currentWorkspace = workspaceRef.current;
      const block = currentScript.blocks[blockIndex];

      if (!block) {
        setStatus('idle');
        setActiveBlockIndex(null);
        setIsPeeking(false);
        return;
      }

      clearAutoAdvance();
      setActiveBlockIndex(blockIndex);
      setIsPeeking(false);
      scrollToBlock(block);

      const userTurn = isUserLine(block);

      if (userTurn && currentWorkspace.prefs.pauseForMyLines) {
        controllerRef.current?.cancel();
        setStatus('waiting_for_user');

        const delaySec = currentWorkspace.prefs.autoAdvanceDelaySec;
        if (delaySec > 0) {
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            if (sessionToken !== sessionTokenRef.current) return;
            const list = rehearsableRef.current;
            const nextIdx = list.find((idx) => idx > blockIndex);
            if (nextIdx !== undefined) {
              void processBlockRef.current(nextIdx, sessionToken);
            } else {
              stop();
            }
          }, delaySec * 1000);
        }
        return;
      }

      setStatus('speaking');

      const voiceCfg = block.character
        ? currentWorkspace.voiceConfigs[block.character]
        : undefined;

      const spokenText =
        block.type === 'parenthetical'
          ? block.text.replace(/^\(|\)$/g, '')
          : block.text;

      const outcome = await getController().speak(spokenText, {
        voiceURI: voiceCfg?.voiceURI,
        pitch: voiceCfg?.pitch ?? 1,
        rate: (voiceCfg?.rate ?? 1) * currentWorkspace.prefs.globalRate,
        onNotice: (notice) => {
          if (sessionToken === sessionTokenRef.current) {
            setAudioNotice(notice);
          }
        },
      });

      if (outcome === 'cancelled' || sessionToken !== sessionTokenRef.current) {
        return;
      }

      const list = rehearsableRef.current;
      const nextIdx = list.find((idx) => idx > blockIndex);
      if (nextIdx !== undefined) {
        void processBlockRef.current(nextIdx, sessionToken);
      } else {
        setStatus('idle');
        setActiveBlockIndex(null);
        setIsPeeking(false);
      }
    },
    [clearAutoAdvance, getController, isUserLine, scrollToBlock, stop]
  );

  useEffect(() => {
    processBlockRef.current = processBlockAt;
  }, [processBlockAt]);

  const start = useCallback(
    (fromBlockIndex = 0, overrideSceneId?: string | null) => {
      onRefreshVoicesRef.current?.();

      const list =
        overrideSceneId !== undefined
          ? computeRehearsableIndices(
              scriptRef.current.blocks,
              workspaceRef.current.prefs,
              workspaceRef.current.selectedCharacter,
              overrideSceneId
            )
          : rehearsableRef.current;

      if (overrideSceneId !== undefined) {
        rehearsableRef.current = list;
      }

      if (list.length === 0) return;

      const targetIndex =
        list.find((idx) => idx >= fromBlockIndex) ?? list[0];
      sessionTokenRef.current += 1;
      const token = sessionTokenRef.current;
      void processBlockAt(targetIndex, token);
    },
    [processBlockAt]
  );

  const nextCue = useCallback(() => {
    const list = rehearsableRef.current;
    if (list.length === 0) return;

    if (activeBlockIndex === null) {
      start(0);
      return;
    }

    const nextIdx = list.find((idx) => idx > activeBlockIndex);
    if (nextIdx === undefined) {
      stop();
      return;
    }

    sessionTokenRef.current += 1;
    const token = sessionTokenRef.current;
    void processBlockAt(nextIdx, token);
  }, [activeBlockIndex, processBlockAt, start, stop]);

  const prevCue = useCallback(() => {
    const list = rehearsableRef.current;
    if (list.length === 0) return;

    if (activeBlockIndex === null) {
      start(0);
      return;
    }

    let prevIdx: number | undefined;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i] < activeBlockIndex) {
        prevIdx = list[i];
        break;
      }
    }

    const target = prevIdx ?? list[0];
    sessionTokenRef.current += 1;
    const token = sessionTokenRef.current;
    void processBlockAt(target, token);
  }, [activeBlockIndex, processBlockAt, start]);

  const togglePlayPause = useCallback(() => {
    if (status === 'idle') {
      start(0);
      return;
    }
    if (status === 'waiting_for_user') {
      nextCue();
      return;
    }
    if (status === 'speaking') {
      sessionTokenRef.current += 1;
      clearAutoAdvance();
      controllerRef.current?.cancel();
      setStatus('paused');
      return;
    }
    if (status === 'paused') {
      const target =
        activeBlockIndex !== null
          ? activeBlockIndex
          : rehearsableRef.current[0];
      if (target !== undefined) {
        sessionTokenRef.current += 1;
        const token = sessionTokenRef.current;
        void processBlockAt(target, token);
      }
    }
  }, [activeBlockIndex, clearAutoAdvance, nextCue, processBlockAt, start, status]);

  const speakCurrentLineOnce = useCallback(async () => {
    if (activeBlockIndex === null) return;
    const block = scriptRef.current.blocks[activeBlockIndex];
    if (!block) return;

    onRefreshVoicesRef.current?.();
    clearAutoAdvance();
    const voiceCfg = block.character
      ? workspaceRef.current.voiceConfigs[block.character]
      : undefined;

    await getController().speak(block.text, {
      voiceURI: voiceCfg?.voiceURI,
      pitch: voiceCfg?.pitch ?? 1,
      rate: (voiceCfg?.rate ?? 1) * workspaceRef.current.prefs.globalRate,
      onNotice: setAudioNotice,
    });
  }, [activeBlockIndex, clearAutoAdvance, getController]);

  const togglePeek = useCallback(() => {
    setIsPeeking((prev) => !prev);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isOverlayOpen) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'ArrowRight':
        case 'KeyJ':
          if (status !== 'idle') {
            e.preventDefault();
            nextCue();
          }
          break;
        case 'ArrowLeft':
        case 'KeyK':
          if (status !== 'idle') {
            e.preventDefault();
            prevCue();
          }
          break;
        case 'KeyH':
          if (workspaceRef.current.selectedCharacter) {
            e.preventDefault();
            onCycleHideMode();
          }
          break;
        case 'KeyP':
          if (workspaceRef.current.selectedCharacter) {
            e.preventDefault();
            togglePeek();
          }
          break;
        case 'KeyB':
          if (activeBlockIndex !== null) {
            e.preventDefault();
            onToggleBookmark(activeBlockIndex);
          }
          break;
        case 'Escape':
          if (status !== 'idle') {
            e.preventDefault();
            stop();
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeBlockIndex,
    isOverlayOpen,
    nextCue,
    onCycleHideMode,
    onToggleBookmark,
    prevCue,
    status,
    stop,
    togglePeek,
    togglePlayPause,
  ]);

  return {
    status,
    activeBlockIndex,
    isPeeking,
    audioNotice,
    rehearsableCount: rehearsableIndices.length,
    start,
    stop,
    togglePlayPause,
    nextCue,
    prevCue,
    speakCurrentLineOnce,
    togglePeek,
  };
}
