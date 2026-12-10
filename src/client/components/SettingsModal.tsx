import React from 'react';
import { X } from 'lucide-react';
import type { AppSettings, AppTheme, CodeTheme, LibraryInfo } from '../../shared/types';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  library: LibraryInfo | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onRenameLibrary: (name: string) => Promise<void>;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  library,
  onUpdateSettings,
  onRenameLibrary,
  onClose,
}) => {
  const [libName, setLibName] = React.useState(library?.name || '');

  React.useEffect(() => {
    setLibName(library?.name || '');
  }, [library?.name, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Preferences & Appearance</h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {library?.isOpen && (
            <div className="form-field">
              <label className="form-label">Active Library Name</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="text-input"
                  value={libName}
                  onChange={(e) => setLibName(e.target.value)}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => libName.trim() && void onRenameLibrary(libName.trim())}
                >
                  Save
                </button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                File: {library.path} ({Math.round(library.sizeBytes / 1024)} KB)
              </div>
            </div>
          )}

          <div className="form-field">
            <label className="form-label">App Theme</label>
            <select
              className="text-input"
              value={settings.theme}
              onChange={(e) => void onUpdateSettings({ theme: e.target.value as AppTheme })}
            >
              <option value="system">System Default</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label">Code Editor Theme</label>
            <select
              className="text-input"
              value={settings.codeTheme}
              onChange={(e) => {
                const next = e.target.value as CodeTheme;
                void onUpdateSettings({
                  codeTheme: next,
                  codeThemeExplicit: next !== 'auto',
                });
              }}
            >
              <option value="auto">Match App Theme (Auto)</option>
              <option value="github-light">GitHub Light</option>
              <option value="one-dark">One Dark</option>
              <option value="dracula">Dracula</option>
              <option value="solarized-light">Solarized Light</option>
              <option value="solarized-dark">Solarized Dark</option>
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="form-field">
              <label className="form-label">Prose Font Size ({settings.fontSize}px)</label>
              <input
                type="range"
                min={13}
                max={20}
                value={settings.fontSize}
                onChange={(e) => void onUpdateSettings({ fontSize: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Code Font Size ({settings.codeFontSize}px)</label>
              <input
                type="range"
                min={11}
                max={18}
                value={settings.codeFontSize}
                onChange={(e) => void onUpdateSettings({ codeFontSize: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div className="form-field" style={{ marginTop: 6 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={settings.plainTasksAutoTimestamp}
                onChange={(e) =>
                  void onUpdateSettings({ plainTasksAutoTimestamp: e.target.checked })
                }
              />
              PlainTasks: automatically add <code>@done(...)</code> &{' '}
              <code>@cancelled(...)</code> timestamps
            </label>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
