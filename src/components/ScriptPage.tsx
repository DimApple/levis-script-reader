import { useMemo, useState } from 'react';
import {
  Bookmark,
  Eye,
  Play,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type { RehearsalStatus } from '../hooks/useRehearsalEngine';
import type {
  HideMode,
  ScriptBlock,
  ScriptBookmark,
  ScriptDocument,
  ScriptNote,
} from '../types/script';

interface ScriptPageProps {
  script: ScriptDocument;
  selectedCharacter: string | null;
  hideMode: HideMode;
  sceneFilterId: string | null;
  rehearsalStatus: RehearsalStatus;
  activeBlockIndex: number | null;
  isPeekingActiveLine: boolean;
  bookmarks: ScriptBookmark[];
  notes: ScriptNote[];
  onStartRehearsalFrom: (blockIndex: number) => void;
  onToggleBookmark: (blockIndex: number) => void;
  onSaveNote: (blockIndex: number, text: string) => void;
  onDeleteNote: (blockId: string) => void;
  onClearSceneFilter: () => void;
}

function renderMaskedWords(text: string): { visible: string; masked: string } {
  const words = text.trim().split(/\s+/);
  const revealCount = words.length <= 3 ? 1 : 2;
  const visible = words.slice(0, revealCount).join(' ');
  const masked = words
    .slice(revealCount)
    .map((w) => '•'.repeat(Math.max(2, Math.min(8, w.length))))
    .join(' ');
  return { visible, masked };
}

export function ScriptPage({
  script,
  selectedCharacter,
  hideMode,
  sceneFilterId,
  rehearsalStatus,
  activeBlockIndex,
  isPeekingActiveLine,
  bookmarks,
  notes,
  onStartRehearsalFrom,
  onToggleBookmark,
  onSaveNote,
  onDeleteNote,
  onClearSceneFilter,
}: ScriptPageProps) {
  const [editingState, setEditingState] = useState<{
    scriptId: string;
    blockId: string | null;
    draft: string;
  }>({ scriptId: script.id, blockId: null, draft: '' });

  const [peekState, setPeekState] = useState<{
    scopeKey: string;
    ids: Record<string, boolean>;
  }>({ scopeKey: `${script.id}:${hideMode}`, ids: {} });

  const currentScopeKey = `${script.id}:${hideMode}`;
  const manualPeekIds =
    peekState.scopeKey === currentScopeKey ? peekState.ids : {};
  const editingBlockId =
    editingState.scriptId === script.id ? editingState.blockId : null;
  const noteDraft =
    editingState.scriptId === script.id ? editingState.draft : '';

  const bookmarkSet = useMemo(
    () => new Set(bookmarks.map((b) => b.blockId)),
    [bookmarks]
  );

  const noteByBlockId = useMemo(() => {
    const map = new Map<string, ScriptNote>();
    for (const n of notes) {
      map.set(n.blockId, n);
    }
    return map;
  }, [notes]);

  const sceneByStartBlock = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of script.scenes) {
      map.set(s.startBlockIndex, s.number);
    }
    return map;
  }, [script.scenes]);

  const pageDividerIndices = useMemo(() => {
    const indices = new Set<number>();
    let maxPage = 1;
    for (const b of script.blocks) {
      if (b.index > 0 && b.pageNumber > maxPage) {
        indices.add(b.index);
        maxPage = b.pageNumber;
      }
    }
    return indices;
  }, [script.blocks]);

  const filteredScene = sceneFilterId
    ? script.scenes.find((s) => s.id === sceneFilterId) ?? null
    : null;

  const toggleManualPeek = (blockId: string) => {
    setPeekState((prev) => {
      const baseIds = prev.scopeKey === currentScopeKey ? prev.ids : {};
      return {
        scopeKey: currentScopeKey,
        ids: { ...baseIds, [blockId]: !baseIds[blockId] },
      };
    });
  };

  const openNoteEditor = (block: ScriptBlock) => {
    const existing = noteByBlockId.get(block.id);
    setEditingState({
      scriptId: script.id,
      blockId: block.id,
      draft: existing?.text ?? '',
    });
  };

  return (
    <main className="script-desk" id="script-reading-desk">
      <article className="script-sheet">
        <header className="script-header">
          <div className="script-header-top">
            <div>
              <h1 className="script-title">{script.title}</h1>
              {script.author && (
                <p className="script-author">by {script.author}</p>
              )}
            </div>

            <button
              id="start-rehearsal-header-btn"
              type="button"
              className="btn btn-primary"
              onClick={() =>
                onStartRehearsalFrom(filteredScene?.startBlockIndex ?? 0)
              }
            >
              <Play size={15} />
              <span>
                {filteredScene
                  ? `Rehearse Scene ${filteredScene.number}`
                  : 'Start Rehearsal'}
              </span>
            </button>
          </div>

          <div className="script-stats-row">
            <span>{script.scenes.length} scenes</span>
            <span>{script.characters.length} characters</span>
            <span>
              {script.pageCount} {script.pageCount === 1 ? 'page' : 'pages'}
            </span>
            {selectedCharacter && (
              <span>
                Highlighting: <strong>{selectedCharacter}</strong>
              </span>
            )}
          </div>

          {filteredScene && (
            <div className="script-filter-banner">
              <span>
                Rehearsing Scene #{filteredScene.number}:{' '}
                <strong>{filteredScene.heading}</strong>
              </span>
              <button
                id="clear-scene-filter-header-btn"
                type="button"
                className="btn btn-sm"
                onClick={onClearSceneFilter}
              >
                <X size={13} />
                <span>Full Script</span>
              </button>
            </div>
          )}
        </header>

        <div className="script-blocks">
          {script.blocks.map((block) => {
            const showPageDivider = pageDividerIndices.has(block.index);

            const isMyCharacterBlock =
              selectedCharacter !== null &&
              block.character === selectedCharacter &&
              (block.type === 'character' ||
                block.type === 'parenthetical' ||
                block.type === 'dialogue');

            const isMyDialogue =
              selectedCharacter !== null &&
              block.type === 'dialogue' &&
              block.character === selectedCharacter;

            const isActiveBlock = activeBlockIndex === block.index;
            const isSpeakingThis =
              isActiveBlock && rehearsalStatus === 'speaking';
            const isWaitingForUser =
              isActiveBlock && rehearsalStatus === 'waiting_for_user';
            const isPausedThis = isActiveBlock && rehearsalStatus === 'paused';

            const isBookmarked = bookmarkSet.has(block.id);
            const note = noteByBlockId.get(block.id);
            const isEditingNote = editingBlockId === block.id;
            const sceneNumber =
              block.type === 'scene_heading'
                ? sceneByStartBlock.get(block.index)
                : undefined;

            const isLinePeeking =
              Boolean(manualPeekIds[block.id]) ||
              (isActiveBlock && isPeekingActiveLine);

            const shouldMaskDialogue =
              isMyDialogue && hideMode !== 'off' && !isLinePeeking;

            const rowClasses = [
              'script-block-row',
              `block-${block.type}`,
              isMyCharacterBlock ? 'is-my-role' : '',
              isSpeakingThis || isPausedThis ? 'is-active-speaking' : '',
              isWaitingForUser ? 'is-active-user' : '',
              isBookmarked ? 'is-bookmarked' : '',
            ]
              .filter(Boolean)
              .join(' ');

            const wordCount = block.text.trim().split(/\s+/).filter(Boolean).length;
            const maskedParts =
              shouldMaskDialogue && hideMode === 'first_words'
                ? renderMaskedWords(block.text)
                : null;

            return (
              <div key={block.id}>
                {showPageDivider && (
                  <div className="page-divider" aria-label={`Page ${block.pageNumber}`}>
                    <span>Page {block.pageNumber}</span>
                  </div>
                )}

                <div id={`script-block-${block.index}`} className={rowClasses}>
                  {sceneNumber !== undefined && (
                    <span className="scene-number-margin">{sceneNumber}</span>
                  )}

                  {(isSpeakingThis || isWaitingForUser || isPausedThis) && (
                    <div
                      className={`cue-status-tag ${
                        isWaitingForUser ? 'is-user' : 'is-speaking'
                      }`}
                    >
                      {isSpeakingThis && (
                        <>
                          <span className="cue-dot-pulse" aria-hidden="true" />
                          <span>
                            Speaking
                            {block.character ? `: ${block.character}` : ''}
                          </span>
                        </>
                      )}
                      {isPausedThis && <span>Paused on cue</span>}
                      {isWaitingForUser && (
                        <span>
                          YOUR LINE — Press Space or Next when ready
                        </span>
                      )}
                    </div>
                  )}

                  {block.type === 'character' ? (
                    <div>
                      <span>{block.text}</span>
                      {block.modifier && (
                        <span className="character-modifier">
                          {' '}
                          {block.modifier}
                        </span>
                      )}
                    </div>
                  ) : block.type === 'dialogue' ? (
                    isMyDialogue && hideMode !== 'off' ? (
                      <div
                        className={`dialogue-hidden-wrap ${
                          isLinePeeking ? 'is-peeking' : ''
                        }`}
                        onClick={() => toggleManualPeek(block.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            toggleManualPeek(block.id);
                          }
                        }}
                        aria-label={
                          isLinePeeking
                            ? 'Hide line again'
                            : 'Click to peek hidden line'
                        }
                      >
                        {isLinePeeking ? (
                          <span>
                            {block.text}
                            <span className="peek-hint-inline">
                              (peeking — click to hide)
                            </span>
                          </span>
                        ) : hideMode === 'blur' ? (
                          <span className="dialogue-blur">{block.text}</span>
                        ) : hideMode === 'first_words' && maskedParts ? (
                          <span>
                            <span>{maskedParts.visible} </span>
                            <span className="dialogue-masked-words">
                              {maskedParts.masked}
                            </span>
                          </span>
                        ) : (
                          <span className="dialogue-blank-cue">
                            <Eye size={13} />
                            <span>
                              Hidden line ({wordCount} words) — click or press P
                              to peek
                            </span>
                          </span>
                        )}
                      </div>
                    ) : (
                      <div>{block.text}</div>
                    )
                  ) : (
                    <div>{block.text}</div>
                  )}

                  {(block.type === 'dialogue' ||
                    block.type === 'scene_heading' ||
                    block.type === 'action') && (
                    <div className="block-actions">
                      <button
                        id={`rehearse-from-${block.id}`}
                        type="button"
                        className="block-action-btn"
                        onClick={() => onStartRehearsalFrom(block.index)}
                        title="Rehearse from here"
                        aria-label="Rehearse from here"
                      >
                        <Play size={13} />
                      </button>
                      <button
                        id={`bookmark-btn-${block.id}`}
                        type="button"
                        className={`block-action-btn ${isBookmarked ? 'is-on' : ''}`}
                        onClick={() => onToggleBookmark(block.index)}
                        title={isBookmarked ? 'Remove bookmark' : 'Bookmark line'}
                        aria-label={
                          isBookmarked ? 'Remove bookmark' : 'Bookmark line'
                        }
                        aria-pressed={isBookmarked}
                      >
                        <Bookmark size={13} />
                      </button>
                      <button
                        id={`note-btn-${block.id}`}
                        type="button"
                        className={`block-action-btn ${note ? 'is-on' : ''}`}
                        onClick={() => openNoteEditor(block)}
                        title={note ? 'Edit note' : 'Add note'}
                        aria-label={note ? 'Edit note' : 'Add note'}
                      >
                        <StickyNote size={13} />
                      </button>
                    </div>
                  )}

                  {isEditingNote ? (
                    <div className="inline-note-card">
                      <div className="inline-note-header">
                        <span>Rehearsal Note</span>
                      </div>
                      <textarea
                        id={`note-textarea-${block.id}`}
                        className="inline-note-textarea"
                        value={noteDraft}
                        onChange={(e) =>
                          setEditingState({
                            scriptId: script.id,
                            blockId: block.id,
                            draft: e.target.value,
                          })
                        }
                        placeholder="Beat note, blocking cue, vocal intention..."
                        autoFocus
                      />
                      <div className="inline-note-editor-footer">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setEditingState({
                              scriptId: script.id,
                              blockId: null,
                              draft: '',
                            })
                          }
                        >
                          Cancel
                        </button>
                        <button
                          id={`save-note-${block.id}`}
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => {
                            const cleaned = noteDraft.trim();
                            if (cleaned) {
                              onSaveNote(block.index, cleaned);
                            } else if (note) {
                              onDeleteNote(block.id);
                            }
                            setEditingState({
                              scriptId: script.id,
                              blockId: null,
                              draft: '',
                            });
                          }}
                        >
                          Save Note
                        </button>
                      </div>
                    </div>
                  ) : (
                    note && (
                      <div className="inline-note-card">
                        <div className="inline-note-header">
                          <span>Note</span>
                          <div className="inline-note-actions">
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              onClick={() => openNoteEditor(block)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="block-action-btn"
                              onClick={() => onDeleteNote(block.id)}
                              aria-label="Delete note"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div>{note.text}</div>
                      </div>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </article>
    </main>
  );
}
