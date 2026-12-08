import fs from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import type {
  AppSettings,
  CellType,
  SmartView,
  SortDirection,
  SortField,
} from '../shared/types.js';
import { getDefaultLibraryPath, loadSettings, saveSettings } from './config.js';
import { exportBookToMarkdown, exportPageToHtml, exportPageToMarkdown } from './exporter.js';
import { listDirectory, pickNativePath } from './fsBrowser.js';
import { LibraryManager } from './libraryManager.js';
import { importQuiverPath } from './quiverImport.js';

export interface CreateAppOptions {
  libraryManager?: LibraryManager;
  staticDir?: string;
}

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.json': 'application/json; charset=utf-8',
};

export function createApp(options: CreateAppOptions = {}): {
  app: Hono;
  libraryManager: LibraryManager;
} {
  const libraryManager = options.libraryManager ?? new LibraryManager();
  const app = new Hono();

  app.onError((err, c) => {
    if (err.message === 'NO_LIBRARY_OPEN') {
      return c.json({ error: 'No library is currently open.' }, 409);
    }
    return c.json({ error: err.message || 'Internal server error' }, 400);
  });

  app.get('/api/health', (c) => c.json({ ok: true, app: 'sheaf' }));

  // ==================== SETTINGS & FS ====================

  app.get('/api/settings', (c) => c.json(loadSettings()));

  app.patch('/api/settings', async (c) => {
    const body = (await c.req.json()) as Partial<AppSettings>;
    return c.json(saveSettings(body));
  });

  app.get('/api/fs/default-library-path', (c) =>
    c.json({ path: getDefaultLibraryPath() })
  );

  app.get('/api/fs/list', (c) => {
    const dir = c.req.query('path') || undefined;
    return c.json(listDirectory(dir));
  });

  app.post('/api/fs/pick', async (c) => {
    const body = (await c.req.json()) as { mode?: 'open-file' | 'save-file' | 'open-folder' };
    const picked = await pickNativePath(body.mode ?? 'open-file');
    return c.json({ path: picked });
  });

  // ==================== LIBRARY LIFECYCLE ====================

  app.get('/api/library', (c) => {
    const info = libraryManager.getActiveInfo();
    const db = libraryManager.getActiveDb();
    const counts = db ? db.getSmartViewCounts() : null;
    return c.json({ library: info, counts });
  });

  app.post('/api/library/open', async (c) => {
    const body = (await c.req.json()) as { path: string };
    if (!body.path) return c.json({ error: 'path is required' }, 400);
    const info = libraryManager.openLibrary(body.path);
    const counts = libraryManager.requireActiveDb().getSmartViewCounts();
    return c.json({ library: info, counts });
  });

  app.post('/api/library/create', async (c) => {
    const body = (await c.req.json()) as {
      path: string;
      name?: string;
      seedSample?: boolean;
    };
    if (!body.path) return c.json({ error: 'path is required' }, 400);
    const info = libraryManager.createLibrary(body.path, {
      name: body.name,
      seedSample: body.seedSample ?? true,
    });
    const counts = libraryManager.requireActiveDb().getSmartViewCounts();
    return c.json({ library: info, counts });
  });

  app.post('/api/library/close', (c) => {
    const info = libraryManager.closeLibrary(true);
    return c.json({ library: info, counts: null });
  });

  app.patch('/api/library', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as { name?: string };
    if (!body.name) return c.json({ error: 'name is required' }, 400);
    const info = db.setLibraryName(body.name);
    return c.json({ library: info });
  });

  // ==================== BOOKS ====================

  app.get('/api/books', (c) => {
    const db = libraryManager.requireActiveDb();
    return c.json({ books: db.listBooks() });
  });

  app.post('/api/books', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as { name: string; description?: string; icon?: string };
    const book = db.createBook(body);
    return c.json({ book }, 201);
  });

  app.patch('/api/books/:id', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as {
      name?: string;
      description?: string;
      icon?: string;
      sortOrder?: number;
    };
    const book = db.updateBook(c.req.param('id'), body);
    if (!book) return c.json({ error: 'Book not found' }, 404);
    return c.json({ book });
  });

  app.delete('/api/books/:id', (c) => {
    const db = libraryManager.requireActiveDb();
    const deleted = db.deleteBook(c.req.param('id'));
    if (!deleted) return c.json({ error: 'Book not found or cannot delete Inbox' }, 400);
    return c.json({ ok: true });
  });

  app.get('/api/books/:id/export', (c) => {
    const db = libraryManager.requireActiveDb();
    const exported = exportBookToMarkdown(c.req.param('id'), db);
    return new Response(exported.content, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${exported.filename}"`,
      },
    });
  });

  // ==================== PAGES ====================

  app.get('/api/pages', (c) => {
    const db = libraryManager.requireActiveDb();
    const pages = db.listPages({
      view: (c.req.query('view') as SmartView) || undefined,
      bookId: c.req.query('bookId') || undefined,
      tag: c.req.query('tag') || undefined,
      search: c.req.query('search') || undefined,
      sortBy: (c.req.query('sortBy') as SortField) || undefined,
      sortDir: (c.req.query('sortDir') as SortDirection) || undefined,
    });
    return c.json({ pages });
  });

  app.post('/api/pages', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as {
      bookId?: string;
      title?: string;
      isFavorite?: boolean;
      tags?: string[];
      cells?: { type: CellType; content?: string; language?: string; meta?: Record<string, unknown> }[];
    };
    const page = db.createPage(body);
    return c.json({ page }, 201);
  });

  app.get('/api/pages/:id', (c) => {
    const db = libraryManager.requireActiveDb();
    const touch = c.req.query('touch') === '1';
    const page = db.getPage(c.req.param('id'), touch);
    if (!page) return c.json({ error: 'Page not found' }, 404);
    return c.json({ page });
  });

  app.patch('/api/pages/:id', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as {
      title?: string;
      bookId?: string;
      isFavorite?: boolean;
      tags?: string[];
    };
    const page = db.updatePage(c.req.param('id'), body);
    if (!page) return c.json({ error: 'Page not found' }, 404);
    return c.json({ page });
  });

  app.post('/api/pages/:id/duplicate', (c) => {
    const db = libraryManager.requireActiveDb();
    const page = db.duplicatePage(c.req.param('id'));
    if (!page) return c.json({ error: 'Page not found' }, 404);
    return c.json({ page }, 201);
  });

  app.post('/api/pages/:id/trash', (c) => {
    const db = libraryManager.requireActiveDb();
    const ok = db.trashPage(c.req.param('id'));
    if (!ok) return c.json({ error: 'Page not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/pages/:id/restore', (c) => {
    const db = libraryManager.requireActiveDb();
    const ok = db.restorePage(c.req.param('id'));
    if (!ok) return c.json({ error: 'Page not found' }, 404);
    return c.json({ ok: true });
  });

  app.delete('/api/pages/:id', (c) => {
    const db = libraryManager.requireActiveDb();
    const ok = db.deletePagePermanently(c.req.param('id'));
    if (!ok) return c.json({ error: 'Page not found' }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/trash/empty', (c) => {
    const db = libraryManager.requireActiveDb();
    const deleted = db.emptyTrash();
    return c.json({ deleted });
  });

  app.get('/api/pages/:id/export', (c) => {
    const db = libraryManager.requireActiveDb();
    const page = db.getPage(c.req.param('id'));
    if (!page) return c.json({ error: 'Page not found' }, 404);
    const format = c.req.query('format') || 'markdown';
    const safeName = page.title.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'page';

    if (format === 'html') {
      const html = exportPageToHtml(page, db);
      return new Response(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `attachment; filename="${safeName}.html"`,
        },
      });
    }

    const md = exportPageToMarkdown(page);
    return new Response(md, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeName}.md"`,
      },
    });
  });

  // ==================== CELLS ====================

  app.post('/api/pages/:pageId/cells', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as {
      type: CellType;
      content?: string;
      language?: string;
      meta?: Record<string, unknown>;
      insertAt?: number;
    };
    const cell = db.createCell(c.req.param('pageId'), body);
    if (!cell) return c.json({ error: 'Page not found' }, 404);
    return c.json({ cell }, 201);
  });

  app.patch('/api/cells/:id', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as {
      type?: CellType;
      content?: string;
      language?: string;
      meta?: Record<string, unknown>;
    };
    const cell = db.updateCell(c.req.param('id'), body);
    if (!cell) return c.json({ error: 'Cell not found' }, 404);
    return c.json({ cell });
  });

  app.delete('/api/cells/:id', (c) => {
    const db = libraryManager.requireActiveDb();
    const ok = db.deleteCell(c.req.param('id'));
    if (!ok) return c.json({ error: 'Cell not found' }, 404);
    return c.json({ ok: true });
  });

  app.put('/api/pages/:pageId/cells/reorder', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as { cellIds: string[] };
    const page = db.reorderCells(c.req.param('pageId'), body.cellIds ?? []);
    if (!page) return c.json({ error: 'Page not found' }, 404);
    return c.json({ page });
  });

  // ==================== TAGS ====================

  app.get('/api/tags', (c) => {
    const db = libraryManager.requireActiveDb();
    return c.json({ tags: db.listTags() });
  });

  // ==================== ATTACHMENTS (SQLITE BLOB) ====================

  app.get('/api/attachments', (c) => {
    const db = libraryManager.requireActiveDb();
    const pageId = c.req.query('pageId') || undefined;
    return c.json({ attachments: db.listAttachments(pageId) });
  });

  app.post('/api/attachments', async (c) => {
    const db = libraryManager.requireActiveDb();
    const contentType = c.req.header('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const form = await c.req.formData();
      const file = form.get('file');
      const pageId = form.get('pageId');
      if (!file || typeof file === 'string') {
        return c.json({ error: 'file field is required' }, 400);
      }
      const arrBuf = await file.arrayBuffer();
      const attachment = db.createAttachment({
        pageId: typeof pageId === 'string' && pageId ? pageId : null,
        filename: file.name || 'upload',
        mimeType: file.type || 'application/octet-stream',
        data: new Uint8Array(arrBuf),
      });
      return c.json({ attachment }, 201);
    }

    const body = (await c.req.json()) as {
      pageId?: string;
      filename: string;
      mimeType: string;
      base64: string;
    };
    const buf = Buffer.from(body.base64, 'base64');
    const attachment = db.createAttachment({
      pageId: body.pageId ?? null,
      filename: body.filename || 'upload',
      mimeType: body.mimeType || 'application/octet-stream',
      data: new Uint8Array(buf),
    });
    return c.json({ attachment }, 201);
  });

  app.get('/api/attachments/:id', (c) => {
    const db = libraryManager.requireActiveDb();
    const att = db.getAttachment(c.req.param('id'));
    if (!att) return c.json({ error: 'Attachment not found' }, 404);
    const bytes = new Uint8Array(att.data);
    return new Response(bytes, {
      headers: {
        'Content-Type': att.meta.mimeType,
        'Content-Length': String(att.meta.sizeBytes),
        'Content-Disposition': `inline; filename="${att.meta.filename.replace(/"/g, '')}"`,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  });

  app.delete('/api/attachments/:id', (c) => {
    const db = libraryManager.requireActiveDb();
    const ok = db.deleteAttachment(c.req.param('id'));
    if (!ok) return c.json({ error: 'Attachment not found' }, 404);
    return c.json({ ok: true });
  });

  // ==================== LIBRARY-WIDE TASKS ====================

  app.get('/api/tasks', (c) => {
    const db = libraryManager.requireActiveDb();
    const tasks = db.listLibraryTasks({
      status: (c.req.query('status') as 'all' | 'pending' | 'done' | 'cancelled') || undefined,
      tag: c.req.query('tag') || undefined,
      bookId: c.req.query('bookId') || undefined,
      priority: (c.req.query('priority') as 'critical' | 'high' | 'low') || undefined,
      onlyOverdue: c.req.query('onlyOverdue') === '1',
      onlyToday: c.req.query('onlyToday') === '1',
      includeArchive: c.req.query('includeArchive') === '1',
      search: c.req.query('search') || undefined,
    });
    return c.json({ tasks });
  });

  app.post('/api/tasks/toggle', async (c) => {
    const db = libraryManager.requireActiveDb();
    const settings = loadSettings();
    const body = (await c.req.json()) as {
      cellId: string;
      lineIndex: number;
      action?: 'done' | 'cancelled';
    };
    const cell = db.toggleLibraryTask(
      body.cellId,
      body.lineIndex,
      body.action ?? 'done',
      settings.plainTasksAutoTimestamp
    );
    if (!cell) return c.json({ error: 'Todo cell not found' }, 404);
    return c.json({ cell });
  });

  // ==================== QUIVER IMPORT ====================

  app.post('/api/import/quiver', async (c) => {
    const db = libraryManager.requireActiveDb();
    const body = (await c.req.json()) as { path: string };
    if (!body.path) return c.json({ error: 'path is required' }, 400);
    const result = importQuiverPath(db, body.path);
    return c.json({ result });
  });

  // ==================== STATIC PRODUCTION UI ====================

  if (options.staticDir && fs.existsSync(options.staticDir)) {
    const rootDir = path.resolve(options.staticDir);
    app.get('*', (c) => {
      const reqPath = c.req.path === '/' ? '/index.html' : c.req.path;
      const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(rootDir, safeRel);
      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_MAP[ext] ?? 'application/octet-stream';
      const content = fs.readFileSync(filePath);
      return new Response(content, {
        headers: { 'Content-Type': mime },
      });
    });
  }

  return { app, libraryManager };
}
