import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppSettings, RecentLibrary } from '../shared/types.js';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  codeTheme: 'auto',
  codeThemeExplicit: false,
  fontSize: 15,
  codeFontSize: 13,
  plainTasksDateFormat: 'YYYY-MM-DD HH:MM',
  plainTasksAutoTimestamp: true,
  recentLibraries: [],
  lastLibraryPath: null,
};

export function getConfigDir(): string {
  const customDir = process.env.SHEAF_CONFIG_DIR;
  if (customDir) return customDir;
  return path.join(os.homedir(), '.sheaf');
}

export function getConfigPath(): string {
  return path.join(getConfigDir(), 'config.json');
}

export function getDefaultLibraryPath(): string {
  return path.join(os.homedir(), 'Documents', 'Sheaf', 'Personal.sheaf');
}

export function loadSettings(): AppSettings {
  const configPath = getConfigPath();
  try {
    if (!fs.existsSync(configPath)) {
      return { ...DEFAULT_SETTINGS, recentLibraries: [] };
    }
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const recentLibraries: RecentLibrary[] = Array.isArray(parsed.recentLibraries)
      ? parsed.recentLibraries.map((r) => ({
          ...r,
          exists: fs.existsSync(r.path),
        }))
      : [];
    const merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      recentLibraries,
    };
    // Migrate legacy implicit 'one-dark' default so code cells follow app light/dark theme automatically
    if (!parsed.codeThemeExplicit && parsed.codeTheme === 'one-dark') {
      merged.codeTheme = 'auto';
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS, recentLibraries: [] };
  }
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const current = loadSettings();
  const next: AppSettings = {
    ...current,
    ...partial,
  };
  const dir = getConfigDir();
  fs.mkdirSync(dir, { recursive: true });
  const toWrite = {
    ...next,
    recentLibraries: next.recentLibraries.map(({ exists: _e, ...rest }) => rest),
  };
  fs.writeFileSync(getConfigPath(), JSON.stringify(toWrite, null, 2), 'utf8');
  return loadSettings();
}

export function recordRecentLibrary(libPath: string, name: string): AppSettings {
  const resolved = path.resolve(libPath);
  const current = loadSettings();
  const filtered = current.recentLibraries.filter((r) => path.resolve(r.path) !== resolved);
  const updated: RecentLibrary[] = [
    { path: resolved, name, lastOpenedAt: Date.now() },
    ...filtered,
  ].slice(0, 15);
  return saveSettings({
    recentLibraries: updated,
    lastLibraryPath: resolved,
  });
}

export function clearLastLibrary(): AppSettings {
  return saveSettings({ lastLibraryPath: null });
}
