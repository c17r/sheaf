import React, { useEffect, useState } from 'react';
import { ArrowUp, CheckCircle2, Folder, HardDrive, Home, Upload, X } from 'lucide-react';
import type { FsListResponse, QuiverImportResult } from '../../shared/types';
import { api } from '../api';

interface QuiverImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}

export const QuiverImportModal: React.FC<QuiverImportModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const [sourcePath, setSourcePath] = useState('');
  const [fsData, setFsData] = useState<FsListResponse | null>(null);
  const [result, setResult] = useState<QuiverImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadDir = async (dirPath?: string) => {
    try {
      setFsData(await api.listFs(dirPath));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setResult(null);
    setError(null);
    void loadDir();
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePickFolder = async () => {
    const res = await api.pickNativePath('open-folder');
    if (res.path) setSourcePath(res.path);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourcePath.trim()) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.importQuiver(sourcePath.trim());
      setResult(res.result);
      await onImported();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Import Quiver Library / Notebook / Note</h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            Select a <code>.qvlibrary</code>, <code>.qvnotebook</code>, or <code>.qvnote</code>{' '}
            folder. Notebooks become Sheaf Books, notes become Pages with all cells & tags, and
            embedded <code>resources/</code> images/files are imported directly into the SQLite
            database.
          </p>

          <form onSubmit={handleImport}>
            <div className="form-field">
              <label className="form-label">Quiver Bundle Path</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="text-input"
                  value={sourcePath}
                  onChange={(e) => setSourcePath(e.target.value)}
                  placeholder="/path/to/Quiver.qvlibrary"
                />
                <button type="button" className="btn" onClick={() => void handlePickFolder()}>
                  <HardDrive size={14} /> Choose Folder
                </button>
              </div>
            </div>

            {fsData && (
              <div className="form-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="form-label" style={{ margin: 0 }}>
                    {fsData.currentPath}
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void loadDir(fsData.homePath)}
                    >
                      <Home size={13} />
                    </button>
                    {fsData.parentPath && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => void loadDir(fsData.parentPath!)}
                      >
                        <ArrowUp size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="fs-browser">
                  {fsData.entries
                    .filter((en) => en.isDirectory)
                    .map((en) => {
                      const isQuiver = /\.(qvlibrary|qvnotebook|qvnote)$/i.test(en.name);
                      return (
                        <button
                          key={en.path}
                          type="button"
                          className="fs-row"
                          onClick={() => {
                            if (isQuiver) {
                              setSourcePath(en.path);
                            } else {
                              void loadDir(en.path);
                            }
                          }}
                        >
                          <Folder size={14} color={isQuiver ? 'var(--accent)' : 'var(--warning)'} />
                          <span style={{ fontWeight: isQuiver ? 700 : 400 }}>{en.name}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {error && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  fontSize: 12.5,
                  marginBottom: 10,
                }}
              >
                {error}
              </div>
            )}

            {result && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--success-soft)',
                  color: 'var(--success)',
                  fontSize: 12.5,
                  marginBottom: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                  <CheckCircle2 size={15} /> Import Complete
                </div>
                <div style={{ marginTop: 4, color: 'var(--text-primary)' }}>
                  Books created: <strong>{result.booksCreated}</strong> · Pages imported:{' '}
                  <strong>{result.pagesImported}</strong> · Cells:{' '}
                  <strong>{result.cellsImported}</strong> · SQLite attachments:{' '}
                  <strong>{result.attachmentsImported}</strong>
                </div>
                {result.warnings.length > 0 && (
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: 'var(--warning)' }}>
                    {result.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="modal-footer" style={{ padding: '12px 0 0', borderTop: '1px solid var(--border)' }}>
              <button type="button" className="btn" onClick={onClose}>
                Close
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy || !sourcePath.trim()}>
                <Upload size={14} /> {busy ? 'Importing...' : 'Import into Current Library'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
