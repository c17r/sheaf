import fs from 'node:fs';
import path from 'node:path';
import type { CellType, QuiverImportResult } from '../shared/types.js';
import type { SheafDatabase } from './db.js';

interface QuiverNotebookMeta {
  name?: string;
  uuid?: string;
}

interface QuiverNoteMeta {
  title?: string;
  uuid?: string;
  created_at?: number;
  updated_at?: number;
  tags?: string[];
}

interface QuiverCell {
  type?: string;
  data?: string;
  language?: string;
  diagramType?: string;
}

interface QuiverNoteContent {
  title?: string;
  cells?: QuiverCell[];
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.zip': 'application/zip',
};

function guessMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

function normalizeTimestamp(ts?: number): number {
  if (!ts || !Number.isFinite(ts)) return Date.now();
  // Quiver stores Unix epoch in seconds; convert to ms if < 1e12
  return ts < 1e12 ? Math.round(ts * 1000) : Math.round(ts);
}

function mapCellType(raw?: string): CellType {
  switch (raw?.toLowerCase()) {
    case 'text':
      return 'text';
    case 'code':
      return 'code';
    case 'markdown':
      return 'markdown';
    case 'latex':
      return 'latex';
    case 'diagram':
      return 'diagram';
    case 'todo':
      return 'todo';
    default:
      return 'markdown';
  }
}

function safeReadJson<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function rewriteQuiverResourceUrls(
  content: string,
  resourceMap: Map<string, string>
): string {
  if (resourceMap.size === 0 || !content) return content;
  return content.replace(
    /quiver-(?:image|file)-url\/([^\s"')<>]+)/g,
    (full, encodedName: string) => {
      const decoded = decodeURIComponent(encodedName);
      const url = resourceMap.get(decoded) ?? resourceMap.get(encodedName);
      return url ?? full;
    }
  );
}

function importSingleNote(
  db: SheafDatabase,
  noteDir: string,
  bookId: string,
  isTrashNotebook: boolean,
  result: QuiverImportResult
): void {
  const meta = safeReadJson<QuiverNoteMeta>(path.join(noteDir, 'meta.json')) ?? {};
  const content = safeReadJson<QuiverNoteContent>(path.join(noteDir, 'content.json'));

  if (!content) {
    result.warnings.push(`Skipped ${path.basename(noteDir)}: missing or unreadable content.json`);
    return;
  }

  const title = (meta.title || content.title || path.basename(noteDir, '.qvnote')).trim() || 'Untitled Page';
  const tags = Array.isArray(meta.tags) ? meta.tags.map((t) => String(t)).filter(Boolean) : [];
  const createdAt = normalizeTimestamp(meta.created_at);
  const updatedAt = normalizeTimestamp(meta.updated_at);

  const rawCells = Array.isArray(content.cells) ? content.cells : [];

  // First create the page with placeholder cells so we have pageId for attachments
  const page = db.createPage({
    bookId,
    title,
    tags,
    createdAt,
    updatedAt,
    cells: rawCells.length > 0
      ? rawCells.map((c) => ({
          type: mapCellType(c.type),
          content: String(c.data ?? ''),
          language:
            c.type === 'code'
              ? String(c.language ?? 'javascript')
              : c.type === 'diagram'
              ? String(c.diagramType ?? 'mermaid')
              : '',
          meta: c.diagramType ? { quiverDiagramType: c.diagramType } : {},
        }))
      : [{ type: 'markdown', content: '' }],
  });

  // Import resources/ directory into SQLite attachments table
  const resourcesDir = path.join(noteDir, 'resources');
  const resourceMap = new Map<string, string>();
  if (fs.existsSync(resourcesDir) && fs.statSync(resourcesDir).isDirectory()) {
    const files = fs.readdirSync(resourcesDir);
    for (const file of files) {
      const fullPath = path.join(resourcesDir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      const buf = fs.readFileSync(fullPath);
      const attachment = db.createAttachment({
        pageId: page.id,
        filename: file,
        mimeType: guessMimeType(file),
        data: new Uint8Array(buf),
      });
      resourceMap.set(file, attachment.url);
      result.attachmentsImported++;
    }
  }

  // Rewrite quiver-image-url / quiver-file-url references inside imported cells
  if (resourceMap.size > 0) {
    for (const cell of page.cells) {
      const rewritten = rewriteQuiverResourceUrls(cell.content, resourceMap);
      if (rewritten !== cell.content) {
        db.updateCell(cell.id, { content: rewritten });
      }
    }
  }

  if (isTrashNotebook) {
    db.trashPage(page.id);
  }

  result.pagesImported++;
  result.cellsImported += page.cells.length;
}

function importSingleNotebook(
  db: SheafDatabase,
  notebookDir: string,
  result: QuiverImportResult
): void {
  const dirName = path.basename(notebookDir);
  const meta = safeReadJson<QuiverNotebookMeta>(path.join(notebookDir, 'meta.json'));
  const rawName = (meta?.name || dirName.replace(/\.qvnotebook$/i, '')).trim();
  const lowerDir = dirName.toLowerCase();
  const isTrash = lowerDir === 'trash.qvnotebook' || meta?.uuid === 'Trash';
  const isInbox = lowerDir === 'inbox.qvnotebook' || meta?.uuid === 'Inbox';

  let bookId: string;
  if (isInbox || isTrash) {
    bookId = db.getInboxBookId();
  } else {
    const existingBooks = db.listBooks();
    const match = existingBooks.find(
      (b) => !b.isInbox && b.name.toLowerCase() === rawName.toLowerCase()
    );
    if (match) {
      bookId = match.id;
    } else {
      const created = db.createBook({ name: rawName || 'Imported Book' });
      bookId = created.id;
      result.booksCreated++;
    }
  }

  const entries = fs.readdirSync(notebookDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.toLowerCase().endsWith('.qvnote')) {
      importSingleNote(db, path.join(notebookDir, entry.name), bookId, isTrash, result);
    }
  }
}

/**
 * Imports a Quiver `.qvlibrary`, `.qvnotebook`, or `.qvnote` folder into the active Sheaf SQLite library.
 */
export function importQuiverPath(db: SheafDatabase, sourcePath: string): QuiverImportResult {
  const resolved = path.resolve(sourcePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Path not found: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) {
    throw new Error(`Quiver import expects a .qvlibrary, .qvnotebook, or .qvnote folder: ${resolved}`);
  }

  const result: QuiverImportResult = {
    booksCreated: 0,
    pagesImported: 0,
    cellsImported: 0,
    attachmentsImported: 0,
    warnings: [],
  };

  const lower = resolved.toLowerCase();
  if (lower.endsWith('.qvnote')) {
    importSingleNote(db, resolved, db.getInboxBookId(), false, result);
    return result;
  }

  if (lower.endsWith('.qvnotebook')) {
    importSingleNotebook(db, resolved, result);
    return result;
  }

  // Treat as .qvlibrary (or any folder containing .qvnotebook / .qvnote folders)
  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  let foundAny = false;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const childPath = path.join(resolved, entry.name);
    const childLower = entry.name.toLowerCase();
    if (childLower.endsWith('.qvnotebook')) {
      foundAny = true;
      importSingleNotebook(db, childPath, result);
    } else if (childLower.endsWith('.qvnote')) {
      foundAny = true;
      importSingleNote(db, childPath, db.getInboxBookId(), false, result);
    }
  }

  if (!foundAny) {
    result.warnings.push('No .qvnotebook or .qvnote folders found at the selected path.');
  }

  return result;
}
