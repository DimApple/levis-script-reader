import { useState } from 'react';
import {
  Bookmark,
  FileText,
  Play,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ScriptBookmark,
  ScriptDocument,
  ScriptNote,
} from '../types/script';

type SidebarTab = 'scenes' | 'annotations' | 'library';

interface SidebarProps {
  isOpen: boolean;
  scripts: ScriptDocument[];
  activeScript: ScriptDocument;
  selectedCharacter: string | null;
  sceneFilterId: string | null;
  activeSceneId: string | null;
  bookmarks: ScriptBookmark[];
  notes: ScriptNote[];
  onCloseMobile: () => void;
  onCloseSidebar: () => void;
  onJumpToBlock: (blockIndex: number) => void;
  onRehearseScene: (sceneId: string) => void;
  onRemoveBookmark: (blockId: string) => void;
  onRemoveNote: (blockId: string) => void;
  onSelectScript: (scriptId: string) => void;
  onDeleteScript: (scriptId: string) => void;
  onOpenImport: () => void;
}

export function Sidebar({
  isOpen,
  scripts,
  activeScript,
  selectedCharacter,
  sceneFilterId,
  activeSceneId,
  bookmarks,
  notes,
  onCloseMobile,
  onCloseSidebar,
  onJumpToBlock,
  onRehearseScene,
  onRemoveBookmark,
  onRemoveNote,
  onSelectScript,
  onDeleteScript,
  onOpenImport,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<SidebarTab>('scenes');
  const [myScenesOnly, setMyScenesOnly] = useState(false);

  const visibleScenes =
    myScenesOnly && selectedCharacter
      ? activeScript.scenes.filter((s) =>
          s.characters.includes(selectedCharacter)
        )
      : activeScript.scenes;

  const annotationCount = bookmarks.length + notes.length;

  return (
    <>
      <div
        className={`mobile-sidebar-backdrop ${isOpen ? 'is-open' : ''}`}
        onClick={onCloseSidebar}
        aria-hidden="true"
      />
      <aside
        id="workspace-sidebar"
        className={`sidebar ${isOpen ? '' : 'is-collapsed'}`}
        aria-label="Script navigation and library"
      >
        <div className="sidebar-mobile-head">
          <span className="control-label" style={{ fontWeight: 600 }}>
            Script Workspace
          </span>
          <button
            id="close-mobile-sidebar-btn"
            type="button"
            className="btn btn-icon btn-sm btn-ghost"
            onClick={onCloseSidebar}
            aria-label="Close sidebar"
          >
            <X size={16} />
          </button>
        </div>

        <div className="sidebar-tabs" role="tablist">
          <button
            id="sidebar-tab-scenes"
            type="button"
            role="tab"
            aria-selected={activeTab === 'scenes'}
            className={`sidebar-tab ${activeTab === 'scenes' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('scenes')}
          >
            <span>Scenes</span>
            <span className="tab-count">{activeScript.scenes.length}</span>
          </button>

          <button
            id="sidebar-tab-annotations"
            type="button"
            role="tab"
            aria-selected={activeTab === 'annotations'}
            className={`sidebar-tab ${activeTab === 'annotations' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('annotations')}
          >
            <span>Notes</span>
            <span className="tab-count">{annotationCount}</span>
          </button>

          <button
            id="sidebar-tab-library"
            type="button"
            role="tab"
            aria-selected={activeTab === 'library'}
            className={`sidebar-tab ${activeTab === 'library' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('library')}
          >
            <span>Library</span>
            <span className="tab-count">{scripts.length}</span>
          </button>
        </div>

        <div className="sidebar-panel">
          {activeTab === 'scenes' && (
            <div>
              <div className="sidebar-toolbar">
                <label className="toggle-chip" htmlFor="filter-my-scenes-checkbox">
                  <input
                    id="filter-my-scenes-checkbox"
                    type="checkbox"
                    checked={myScenesOnly && Boolean(selectedCharacter)}
                    disabled={!selectedCharacter}
                    onChange={(e) => setMyScenesOnly(e.target.checked)}
                  />
                  <span>
                    {selectedCharacter
                      ? `${selectedCharacter}'s scenes only`
                      : 'Select a character to filter'}
                  </span>
                </label>
              </div>

              {visibleScenes.length === 0 ? (
                <p className="empty-hint">
                  {selectedCharacter} has no speaking lines in this script.
                </p>
              ) : (
                <div className="sidebar-list">
                  {visibleScenes.map((scene) => {
                    const hasRole =
                      selectedCharacter !== null &&
                      scene.characters.includes(selectedCharacter);
                    const isActive =
                      sceneFilterId === scene.id || activeSceneId === scene.id;

                    return (
                      <div
                        key={scene.id}
                        className={`scene-item ${isActive ? 'is-active' : ''}`}
                      >
                        <button
                          id={`scene-jump-${scene.number}`}
                          type="button"
                          className="scene-jump-btn"
                          onClick={() => {
                            onJumpToBlock(scene.startBlockIndex);
                            onCloseMobile();
                          }}
                        >
                          <span className="scene-meta-row">
                            <span className="scene-num">#{scene.number}</span>
                            <span>p.{scene.pageNumber}</span>
                            {hasRole && (
                              <span
                                className="role-dot"
                                title={`${selectedCharacter} appears in this scene`}
                              />
                            )}
                          </span>
                          <span className="scene-heading-text">
                            {scene.heading}
                          </span>
                        </button>

                        <button
                          id={`scene-rehearse-${scene.number}`}
                          type="button"
                          className={`scene-rehearse-btn ${
                            sceneFilterId === scene.id ? 'is-filtering' : ''
                          }`}
                          onClick={() => {
                            onRehearseScene(scene.id);
                            onCloseMobile();
                          }}
                          title={`Rehearse Scene ${scene.number}`}
                          aria-label={`Rehearse Scene ${scene.number}`}
                        >
                          <Play size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'annotations' && (
            <div className="sidebar-list">
              {annotationCount === 0 ? (
                <p className="empty-hint">
                  Hover or tap any line on the script page to add a bookmark or
                  rehearsal note.
                </p>
              ) : (
                <>
                  {bookmarks.map((bm) => (
                    <div key={bm.id} className="annotation-card">
                      <div className="annotation-head">
                        <span className="annotation-badge">
                          <Bookmark size={11} />
                          <span>Bookmark</span>
                        </span>
                        <button
                          id={`remove-bookmark-${bm.blockId}`}
                          type="button"
                          className="block-action-btn"
                          onClick={() => onRemoveBookmark(bm.blockId)}
                          aria-label="Remove bookmark"
                          title="Remove bookmark"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="annotation-jump"
                        onClick={() => {
                          onJumpToBlock(bm.blockIndex);
                          onCloseMobile();
                        }}
                      >
                        {bm.excerpt}
                      </button>
                      <span className="annotation-sub">{bm.sceneHeading}</span>
                    </div>
                  ))}

                  {notes.map((note) => {
                    const block = activeScript.blocks[note.blockIndex];
                    return (
                      <div key={note.id} className="annotation-card">
                        <div className="annotation-head">
                          <span className="annotation-badge">
                            <StickyNote size={11} />
                            <span>Note</span>
                          </span>
                          <button
                            id={`remove-note-${note.blockId}`}
                            type="button"
                            className="block-action-btn"
                            onClick={() => onRemoveNote(note.blockId)}
                            aria-label="Delete note"
                            title="Delete note"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <button
                          type="button"
                          className="annotation-jump"
                          onClick={() => {
                            onJumpToBlock(note.blockIndex);
                            onCloseMobile();
                          }}
                        >
                          {note.text}
                        </button>
                        {block && (
                          <span className="annotation-sub">
                            {block.character ? `${block.character}: ` : ''}
                            {block.text.slice(0, 56)}
                            {block.text.length > 56 ? '…' : ''}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          {activeTab === 'library' && (
            <div className="sidebar-list">
              <div className="sidebar-toolbar">
                <span className="control-label">Saved scripts</span>
                <button
                  id="sidebar-import-btn"
                  type="button"
                  className="btn btn-sm"
                  onClick={onOpenImport}
                >
                  <Plus size={13} />
                  <span>Import</span>
                </button>
              </div>

              {scripts.map((s) => {
                const isCurrent = s.id === activeScript.id;
                return (
                  <div
                    key={s.id}
                    className={`library-card ${isCurrent ? 'is-current' : ''}`}
                  >
                    <div className="library-card-top">
                      <button
                        id={`library-open-${s.id}`}
                        type="button"
                        className="library-open-btn"
                        onClick={() => {
                          onSelectScript(s.id);
                          onCloseMobile();
                        }}
                      >
                        <div className="library-title">{s.title}</div>
                        <div className="library-meta">
                          <span className="format-tag">{s.format}</span>
                          <span>{s.scenes.length} scenes</span>
                          <span>{s.characters.length} roles</span>
                        </div>
                      </button>

                      {scripts.length > 1 && (
                        <button
                          id={`delete-script-${s.id}`}
                          type="button"
                          className="block-action-btn"
                          onClick={() => onDeleteScript(s.id)}
                          aria-label={`Delete ${s.title}`}
                          title="Delete script"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                    {s.author && (
                      <div className="library-meta">
                        <FileText size={12} />
                        <span>{s.author}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
