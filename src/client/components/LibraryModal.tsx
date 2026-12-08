import React, { useEffect, useState } from 'react';
import {
  ArrowUp,
  Database,
  File as FileIcon,
  Folder,
  FolderOpen,
  HardDrive,
  Home,
  Plus,
  X,
} from 'lucide-react';
import type { FsListResponse, LibraryInfo, RecentLibrary } from '../../shared/types';
import { api } from '../api';

interface LibraryModalProps {
  isOpen: boolean;
  canDismiss: boolean;
  currentLibrary: LibraryInfo | null;
  recentLibraries: RecentLibrary[];
  onOpenLibrary: (libPath: string) => Promise<void>;
  onCreateLibrary: (libPath: string, name?: string, seedSample?: boolean) => Promise<void>;
  onClose: () => void;
}

export const LibraryModal: React.FC<LibraryModalProps> = ({
  isOpen,
  canDismiss,
  currentLibrary,
  recentLibraries,
  onOpenLibrary,
  onCreateLibrary,
  onClose,
}) => {
  const [tab, setTab] = useState<'open' | 'create'>(recentLibraries.length > 0 ? 'open' : 'create');
  const [pathInput, setPathInput] = useState('');
  const [newName, setNewName] = useState('Personal');
  const [seedSample, setSeedSample] = useState(true);
  const [fsData, setFsData] = useState<FsListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadDir = async (dirPath?: string) => {
    try {
      const res = await api.listFs(dirPath);
      setFsData(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    void loadDir();
    void api.getDefaultLibraryPath().then((r) => {
      setPathInput(r.path);
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const handleBrowseNative = async (mode: 'open-file' | 'save-file') => {
    setError(null);
    const res = await api.pickNativePath(mode);
    if (res.path) {
      setPathInput(res.path);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pathInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      if (tab === 'create') {
        await onCreateLibrary(pathInput.trim(), newName.trim() || undefined, seedSample);
      } else {
        await onOpenLibrary(pathInput.trim());
      }
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickOpenRecent = async (libPath: string) => {
    setBusy(true);
    setError(null);
    try {
      await onOpenLibrary(libPath);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => canDismiss && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-logo">
              <Database size={14} />
            </div>
            <div>
              <h3 className="modal-title">Sheaf SQLite Libraries</h3>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Each library is a self-contained SQLite file (.sheaf)
              </div>
            </div>
          </div>
          {canDismiss && (
            <button type="button" className="icon-btn" onClick={onClose}>
              <X size={16} />
            </button>
          )}
        </div>

        <div className="modal-body">
          {/* Recent Libraries */}
          {recentLibraries.length > 0 && (
            <div className="form-field">
              <label className="form-label">Recent Libraries</label>
              <div className="fs-browser" style={{ maxHeight: 140 }}>
                {recentLibraries.map((rec) => {
                  const isCurrent = currentLibrary?.isOpen && currentLibrary.path === rec.path;
                  return (
                    <button
                      key={rec.path}
                      type="button"
                      className="fs-row"
                      disabled={busy || rec.exists === false}
                      style={{ opacity: rec.exists === false ? 0.5 : 1 }}
                      onClick={() => void handleQuickOpenRecent(rec.path)}
                    >
                      <Database size={14} color="var(--accent)" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>
                          {rec.name} {isCurrent && <span style={{ color: 'var(--accent)', fontSize: 11 }}>(Open)</span>}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {rec.path} {rec.exists === false ? '— Missing' : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Switch between Create and Open */}
          <div style={{ marginBottom: 14 }}>
            <div className="segmented-control">
              <button
                type="button"
                className={`segmented-btn ${tab === 'create' ? 'active' : ''}`}
                onClick={() => setTab('create')}
              >
                <Plus size={13} /> New Library
              </button>
              <button
                type="button"
                className={`segmented-btn ${tab === 'open' ? 'active' : ''}`}
                onClick={() => setTab('open')}
              >
                <FolderOpen size={13} /> Open Existing
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            {tab === 'create' && (
              <div className="form-field">
                <label className="form-label">Library Name</label>
                <input
                  type="text"
                  className="text-input"
                  value={newName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setNewName(nextName);
                    if (fsData && nextName.trim()) {
                      const slug = nextName.trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
                      const baseDir = pathInput.includes('/')
                        ? pathInput.slice(0, pathInput.lastIndexOf('/'))
                        : fsData.currentPath;
                      setPathInput(`${baseDir}/${slug}.sheaf`);
                    }
                  }}
                  placeholder="Personal, Work, Research..."
                />
              </div>
            )}

            <div className="form-field">
              <label className="form-label">SQLite File Path</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="text-input"
                  value={pathInput}
                  onChange={(e) => setPathInput(e.target.value)}
                  placeholder="/path/to/MyLibrary.sheaf"
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void handleBrowseNative(tab === 'create' ? 'save-file' : 'open-file')
                  }
                  title="Choose using OS native file dialog"
                >
                  <HardDrive size={14} /> Browse
                </button>
              </div>
            </div>

            {tab === 'create' && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  marginBottom: 12,
                }}
              >
                <input
                  type="checkbox"
                  checked={seedSample}
                  onChange={(e) => setSeedSample(e.target.checked)}
                />
                Include starter "Getting Started" book with PlainTasks & cell examples
              </label>
            )}

            {/* Built-in Cross-Platform Filesystem Browser */}
            {fsData && (
              <div className="form-field">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 4,
                  }}
                >
                  <span className="form-label" style={{ margin: 0 }}>
                    Browse Folder: <code style={{ fontWeight: 400 }}>{fsData.currentPath}</code>
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void loadDir(fsData.homePath)}
                      title="Home folder"
                    >
                      <Home size={13} />
                    </button>
                    {fsData.parentPath && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => void loadDir(fsData.parentPath!)}
                        title="Up one folder"
                      >
                        <ArrowUp size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="fs-browser">
                  {fsData.entries.map((entry) => {
                    const isSqliteFile =
                      !entry.isDirectory && /\.(sheaf|sqlite|sqlite3|db)$/i.test(entry.name);
                    return (
                      <button
                        key={entry.path}
                        type="button"
                        className="fs-row"
                        onClick={() => {
                          if (entry.isDirectory) {
                            void loadDir(entry.path);
                            if (tab === 'create') {
                              const slug = (newName.trim() || 'Library').replace(
                                /[^a-zA-Z0-9_-]+/g,
                                '_'
                              );
                              setPathInput(`${entry.path}/${slug}.sheaf`);
                            }
                          } else {
                            setPathInput(entry.path);
                          }
                        }}
                      >
                        {entry.isDirectory ? (
                          <Folder size={14} color="var(--warning)" />
                        ) : isSqliteFile ? (
                          <Database size={14} color="var(--accent)" />
                        ) : (
                          <FileIcon size={14} color="var(--text-faint)" />
                        )}
                        <span
                          style={{
                            flex: 1,
                            fontWeight: isSqliteFile ? 600 : 400,
                            color: isSqliteFile ? 'var(--accent-text)' : undefined,
                          }}
                        >
                          {entry.name}
                        </span>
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
                  marginBottom: 8,
                }}
              >
                {error}
              </div>
            )}

            <div className="modal-footer" style={{ padding: '12px 0 0', borderTop: '1px solid var(--border)' }}>
              {canDismiss && (
                <button type="button" className="btn" onClick={onClose}>
                  Cancel
                </button>
              )}
              <button type="submit" className="btn btn-primary" disabled={busy || !pathInput.trim()}>
                {busy
                  ? 'Working...'
                  : tab === 'create'
                  ? 'Create & Open Library'
                  : 'Open Library'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
