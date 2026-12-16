import { useRef, useState } from 'react';
import { FileUp, Upload, X } from 'lucide-react';
import { parsePastedScript, parseScriptFile } from '../parsers';
import type { ScriptDocument } from '../types/script';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportScript: (doc: ScriptDocument) => void;
}

type ImportTab = 'file' | 'paste';

export function ImportModal({
  isOpen,
  onClose,
  onImportScript,
}: ImportModalProps) {
  const [tab, setTab] = useState<ImportTab>('file');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ScriptDocument | null>(null);

  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setErrorMsg(null);
    setPreviewDoc(null);
    setIsLoading(false);
    onClose();
  };

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    setPreviewDoc(null);
    setIsLoading(true);
    try {
      const parsed = await parseScriptFile(file);
      if (parsed.blocks.length === 0) {
        throw new Error('This file appears empty or contained no script blocks.');
      }
      setPreviewDoc(parsed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to parse this file.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handlePastePreviewOrImport = () => {
    setErrorMsg(null);
    try {
      const parsed = parsePastedScript(
        pasteText,
        pasteTitle.trim() || undefined
      );
      if (parsed.blocks.length === 0) {
        throw new Error('Could not find any script lines in the pasted text.');
      }
      onImportScript(parsed);
      setPasteTitle('');
      setPasteText('');
      resetAndClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to parse pasted script.'
      );
    }
  };

  return (
    <div
      className="overlay-backdrop is-centered"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <section
        id="import-script-modal"
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
      >
        <header className="panel-header">
          <h2 id="import-modal-title" className="panel-title">
            Import Script
          </h2>
          <button
            id="close-import-modal-btn"
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={resetAndClose}
            aria-label="Close import modal"
          >
            <X size={18} />
          </button>
        </header>

        <div className="panel-body">
          <div className="segmented" role="tablist" style={{ alignSelf: 'flex-start' }}>
            <button
              id="import-tab-file"
              type="button"
              role="tab"
              aria-selected={tab === 'file'}
              className={`segmented-btn ${tab === 'file' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('file');
                setErrorMsg(null);
              }}
            >
              Upload File (.pdf, .fdx, .fountain, .txt)
            </button>
            <button
              id="import-tab-paste"
              type="button"
              role="tab"
              aria-selected={tab === 'paste'}
              className={`segmented-btn ${tab === 'paste' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('paste');
                setErrorMsg(null);
              }}
            >
              Paste Script Text
            </button>
          </div>

          {errorMsg && (
            <div id="import-error-banner" className="error-banner" role="alert">
              {errorMsg}
            </div>
          )}

          {tab === 'file' && (
            <>
              <input
                ref={fileInputRef}
                id="script-file-input"
                type="file"
                accept=".pdf,.fdx,.fountain,.txt,.md"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                  e.target.value = '';
                }}
              />

              <div
                id="script-file-dropzone"
                className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFile(file);
                }}
              >
                <Upload size={26} strokeWidth={1.6} />
                <div style={{ fontWeight: 600 }}>
                  {isLoading
                    ? 'Parsing screenplay…'
                    : 'Drop a script file here, or click to browse'}
                </div>
                <div className="control-label">
                  Supports PDF screenplays, Final Draft (.fdx), Fountain
                  (.fountain), and plain text (.txt)
                </div>
              </div>

              {previewDoc && (
                <div id="import-file-preview" className="preview-summary">
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>
                    <FileUp
                      size={14}
                      style={{ verticalAlign: '-2px', marginRight: 6 }}
                    />
                    {previewDoc.title}
                  </div>
                  <div className="control-label" style={{ marginBottom: 10 }}>
                    {previewDoc.scenes.length} scenes ·{' '}
                    {previewDoc.characters.length} characters ·{' '}
                    {previewDoc.pageCount}{' '}
                    {previewDoc.pageCount === 1 ? 'page' : 'pages'}
                  </div>
                  {previewDoc.characters.length > 0 && (
                    <div
                      className="control-label"
                      style={{ marginBottom: 12 }}
                    >
                      Roles:{' '}
                      {previewDoc.characters
                        .slice(0, 6)
                        .map((c) => `${c.name} (${c.lineCount})`)
                        .join(', ')}
                      {previewDoc.characters.length > 6 ? '…' : ''}
                    </div>
                  )}
                  <button
                    id="confirm-file-import-btn"
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onImportScript(previewDoc);
                      resetAndClose();
                    }}
                  >
                    Open Script
                  </button>
                </div>
              )}
            </>
          )}

          {tab === 'paste' && (
            <>
              <div className="field-group">
                <label htmlFor="paste-script-title" className="control-label">
                  Script Title (optional)
                </label>
                <input
                  id="paste-script-title"
                  type="text"
                  className="text-input"
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  placeholder="e.g. Callback Sides — Coffee Shop"
                />
              </div>

              <div className="field-group">
                <label htmlFor="paste-script-textarea" className="control-label">
                  Paste Fountain screenplay or CHARACTER: dialogue lines
                </label>
                <textarea
                  id="paste-script-textarea"
                  className="script-textarea"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`INT. COFFEE SHOP - DAY\n\nLEVI: You're twenty minutes late.\nMAYA (out of breath): The downtown train got stuck.`}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={resetAndClose}
                >
                  Cancel
                </button>
                <button
                  id="confirm-paste-import-btn"
                  type="button"
                  className="btn btn-primary"
                  disabled={!pasteText.trim()}
                  onClick={handlePastePreviewOrImport}
                >
                  Import &amp; Open
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
