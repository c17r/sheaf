import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { FsEntry, FsListResponse } from '../shared/types.js';

const execFileAsync = promisify(execFile);

export function listDirectory(targetPath?: string): FsListResponse {
  const homePath = os.homedir();
  const resolved = targetPath ? path.resolve(targetPath) : homePath;

  if (!fs.existsSync(resolved)) {
    throw new Error(`Directory does not exist: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  const dirPath = stat.isDirectory() ? resolved : path.dirname(resolved);
  const parent = path.dirname(dirPath);
  const parentPath = parent !== dirPath ? parent : null;

  const rawEntries = fs.readdirSync(dirPath, { withFileTypes: true });
  const entries: FsEntry[] = [];

  for (const entry of rawEntries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, entry.name);
    try {
      const st = fs.statSync(fullPath);
      entries.push({
        name: entry.name,
        path: fullPath,
        isDirectory: st.isDirectory(),
        sizeBytes: st.isDirectory() ? undefined : st.size,
        modifiedAt: st.mtimeMs,
      });
    } catch {
      // Skip unreadable entries
    }
  }

  entries.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  return {
    currentPath: dirPath,
    parentPath,
    homePath,
    entries,
  };
}

/**
 * Optional native OS file/folder dialog helper (macOS osascript, Linux zenity/kdialog, Windows PowerShell).
 * Falls back gracefully to null if cancelled or unavailable (the UI also provides a full built-in browser).
 */
export async function pickNativePath(mode: 'open-file' | 'save-file' | 'open-folder'): Promise<string | null> {
  const platform = process.platform;
  try {
    if (platform === 'darwin') {
      let script = '';
      if (mode === 'open-file') {
        script = 'POSIX path of (choose file with prompt "Open Sheaf SQLite Library")';
      } else if (mode === 'save-file') {
        script =
          'POSIX path of (choose file name with prompt "Create Sheaf SQLite Library" default name "MyLibrary.sheaf")';
      } else {
        script = 'POSIX path of (choose folder with prompt "Select Quiver .qvlibrary / .qvnotebook / .qvnote")';
      }
      const { stdout } = await execFileAsync('osascript', ['-e', script]);
      return stdout.trim() || null;
    }

    if (platform === 'win32') {
      const psScript =
        mode === 'open-folder'
          ? `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; if ($d.ShowDialog() -eq 'OK') { $d.SelectedPath }`
          : mode === 'save-file'
          ? `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.SaveFileDialog; $d.Filter = 'Sheaf Library (*.sheaf;*.sqlite)|*.sheaf;*.sqlite|All Files (*.*)|*.*'; $d.FileName = 'MyLibrary.sheaf'; if ($d.ShowDialog() -eq 'OK') { $d.FileName }`
          : `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Filter = 'Sheaf Library (*.sheaf;*.sqlite;*.db)|*.sheaf;*.sqlite;*.db|All Files (*.*)|*.*'; if ($d.ShowDialog() -eq 'OK') { $d.FileName }`;
      const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', psScript]);
      return stdout.trim() || null;
    }

    if (platform === 'linux') {
      const args =
        mode === 'open-folder'
          ? ['--file-selection', '--directory', '--title=Select Quiver Bundle']
          : mode === 'save-file'
          ? ['--file-selection', '--save', '--filename=MyLibrary.sheaf', '--title=Create Sheaf Library']
          : ['--file-selection', '--title=Open Sheaf Library'];
      const { stdout } = await execFileAsync('zenity', args);
      return stdout.trim() || null;
    }
  } catch {
    return null;
  }
  return null;
}
