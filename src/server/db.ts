import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  parseTodoDocument,
  toggleTaskCancelled,
  toggleTaskDone,
} from '../shared/plaintasks.js';
import type {
  AttachmentMeta,
  Book,
  Cell,
  CellType,
  LibraryInfo,
  LibraryTaskItem,
  PageDetail,
  PageSummary,
  SmartView,
  SmartViewCounts,
  SortDirection,
  SortField,
  TagInfo,
} from '../shared/types.js';

export const SCHEMA_VERSION = 1;

function newId(): string {
  return crypto.randomUUID();
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildExcerpt(cells: { type: string; content: string }[]): string {
  for (const cell of cells) {
    const raw = cell.type === 'text' ? stripHtml(cell.content) : cell.content;
    const cleaned = raw.replace(/\s+/g, ' ').trim();
    if (cleaned) {
      return cleaned.length > 160 ? `${cleaned.slice(0, 157)}...` : cleaned;
    }
  }
  return '';
}

function buildFtsQuery(input: string): string | null {
  const tokens = input
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/["'*^():-]/g, ''))
    .filter(Boolean);
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(' ');
}

export interface ListPagesFilter {
  view?: SmartView;
  bookId?: string;
  tag?: string;
  search?: string;
  sortBy?: SortField;
  sortDir?: SortDirection;
}

export interface ListTasksFilter {
  status?: 'all' | 'pending' | 'done' | 'cancelled';
  tag?: string;
  bookId?: string;
  priority?: 'critical' | 'high' | 'low';
  onlyOverdue?: boolean;
  onlyToday?: boolean;
  includeArchive?: boolean;
  search?: string;
}

export class SheafDatabase {
  public readonly filePath: string;
  private db: DatabaseSync;
  private closed = false;

  constructor(filePath: string, options?: { name?: string; seedSample?: boolean }) {
    const isMemory = filePath === ':memory:';
    this.filePath = isMemory ? ':memory:' : path.resolve(filePath);
    const existed = !isMemory && fs.existsSync(this.filePath);

    if (!isMemory) {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    }

    this.db = new DatabaseSync(this.filePath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (!isMemory) {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }

    this.initSchema(options?.name);

    if ((!existed || this.getBookCount() === 0) && options?.seedSample) {
      this.seedStarterContent();
    }
  }

  private getBookCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM books').get() as { cnt: number };
    return Number(row?.cnt ?? 0);
  }

  private initSchema(initialName?: string): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS library_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS books (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_inbox INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pages (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        title TEXT NOT NULL DEFAULT 'Untitled Page',
        is_favorite INTEGER NOT NULL DEFAULT 0,
        is_trashed INTEGER NOT NULL DEFAULT 0,
        trashed_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_viewed_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cells (
        id TEXT PRIMARY KEY,
        page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK(type IN ('text', 'code', 'markdown', 'latex', 'diagram', 'todo')),
        content TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT 'javascript',
        meta_json TEXT NOT NULL DEFAULT '{}',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS page_tags (
        page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
        tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (page_id, tag_id)
      );

      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        page_id TEXT REFERENCES pages(id) ON DELETE SET NULL,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        data BLOB NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(
        page_id UNINDEXED,
        title,
        content,
        tags,
        tokenize = 'unicode61'
      );

      CREATE INDEX IF NOT EXISTS idx_pages_book_id ON pages(book_id);
      CREATE INDEX IF NOT EXISTS idx_pages_updated_at ON pages(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_pages_last_viewed ON pages(last_viewed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_cells_page_order ON cells(page_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_attachments_page ON attachments(page_id);
    `);

    const defaultName =
      initialName ||
      (this.filePath === ':memory:'
        ? 'Memory Library'
        : path.basename(this.filePath, path.extname(this.filePath)));

    const upsertMeta = this.db.prepare(
      'INSERT OR IGNORE INTO library_meta (key, value) VALUES (?, ?)'
    );
    upsertMeta.run('app', 'sheaf');
    upsertMeta.run('schema_version', String(SCHEMA_VERSION));
    upsertMeta.run('library_name', defaultName);
    upsertMeta.run('created_at', String(Date.now()));

    // Guarantee an Inbox book exists
    const inbox = this.db
      .prepare('SELECT id FROM books WHERE is_inbox = 1 LIMIT 1')
      .get() as { id: string } | undefined;
    if (!inbox) {
      const now = Date.now();
      this.db
        .prepare(
          `INSERT INTO books (id, name, description, icon, sort_order, is_inbox, created_at, updated_at)
           VALUES (?, 'Inbox', 'Quick capture and unfiled pages', 'inbox', -1, 1, ?, ?)`
        )
        .run('inbox', now, now);
    }
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      if (this.filePath !== ':memory:') {
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      }
    } catch {
      // Ignore checkpoint error on read-only / closed handles
    }
    this.db.close();
  }

  public getLibraryInfo(): LibraryInfo {
    const metaRows = this.db.prepare('SELECT key, value FROM library_meta').all() as {
      key: string;
      value: string;
    }[];
    const meta = new Map(metaRows.map((r) => [r.key, r.value]));

    const pageCount = Number(
      (
        this.db
          .prepare('SELECT COUNT(*) AS cnt FROM pages WHERE is_trashed = 0')
          .get() as { cnt: number }
      ).cnt
    );
    const bookCount = Number(
      (
        this.db
          .prepare('SELECT COUNT(*) AS cnt FROM books WHERE is_inbox = 0')
          .get() as { cnt: number }
      ).cnt
    );
    const attachmentCount = Number(
      (this.db.prepare('SELECT COUNT(*) AS cnt FROM attachments').get() as { cnt: number }).cnt
    );

    let sizeBytes = 0;
    if (this.filePath !== ':memory:' && fs.existsSync(this.filePath)) {
      sizeBytes = fs.statSync(this.filePath).size;
    }

    return {
      isOpen: !this.closed,
      path: this.filePath,
      name: meta.get('library_name') ?? 'Sheaf Library',
      schemaVersion: Number(meta.get('schema_version') ?? SCHEMA_VERSION),
      pageCount,
      bookCount,
      attachmentCount,
      sizeBytes,
    };
  }

  public setLibraryName(name: string): LibraryInfo {
    this.db
      .prepare('INSERT OR REPLACE INTO library_meta (key, value) VALUES (?, ?)')
      .run('library_name', name.trim() || 'Sheaf Library');
    return this.getLibraryInfo();
  }

  // ==================== BOOKS ====================

  public getInboxBookId(): string {
    const row = this.db
      .prepare('SELECT id FROM books WHERE is_inbox = 1 LIMIT 1')
      .get() as { id: string };
    return row.id;
  }

  public listBooks(): Book[] {
    const rows = this.db
      .prepare(
        `SELECT b.*,
          (SELECT COUNT(*) FROM pages p WHERE p.book_id = b.id AND p.is_trashed = 0) AS page_count
         FROM books b
         ORDER BY b.is_inbox DESC, b.sort_order ASC, b.name COLLATE NOCASE ASC`
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description ?? ''),
      icon: String(r.icon ?? ''),
      sortOrder: Number(r.sort_order ?? 0),
      isInbox: Boolean(r.is_inbox),
      pageCount: Number(r.page_count ?? 0),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
    }));
  }

  public getBook(id: string): Book | null {
    const r = this.db
      .prepare(
        `SELECT b.*,
          (SELECT COUNT(*) FROM pages p WHERE p.book_id = b.id AND p.is_trashed = 0) AS page_count
         FROM books b WHERE b.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      name: String(r.name),
      description: String(r.description ?? ''),
      icon: String(r.icon ?? ''),
      sortOrder: Number(r.sort_order ?? 0),
      isInbox: Boolean(r.is_inbox),
      pageCount: Number(r.page_count ?? 0),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
    };
  }

  public createBook(input: { name: string; description?: string; icon?: string }): Book {
    const id = newId();
    const now = Date.now();
    const maxOrder = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM books WHERE is_inbox = 0')
      .get() as { m: number };
    this.db
      .prepare(
        `INSERT INTO books (id, name, description, icon, sort_order, is_inbox, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(
        id,
        input.name.trim() || 'Untitled Book',
        input.description ?? '',
        input.icon ?? '',
        Number(maxOrder.m) + 1,
        now,
        now
      );
    return this.getBook(id)!;
  }

  public updateBook(
    id: string,
    patch: { name?: string; description?: string; icon?: string; sortOrder?: number }
  ): Book | null {
    const existing = this.getBook(id);
    if (!existing) return null;
    const now = Date.now();
    this.db
      .prepare(
        `UPDATE books SET name = ?, description = ?, icon = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
        patch.description !== undefined ? patch.description : existing.description,
        patch.icon !== undefined ? patch.icon : existing.icon,
        patch.sortOrder !== undefined ? patch.sortOrder : existing.sortOrder,
        now,
        id
      );
    return this.getBook(id);
  }

  public deleteBook(id: string): boolean {
    const existing = this.getBook(id);
    if (!existing || existing.isInbox) return false;
    const inboxId = this.getInboxBookId();
    const now = Date.now();
    // Move pages to Inbox & trash them so no data is silently lost
    this.db
      .prepare(
        `UPDATE pages SET book_id = ?, is_trashed = 1, trashed_at = ?, updated_at = ?
         WHERE book_id = ?`
      )
      .run(inboxId, now, now, id);
    this.db.prepare('DELETE FROM books WHERE id = ?').run(id);
    return true;
  }

  // ==================== FTS5 INDEXING ====================

  public reindexPage(pageId: string): void {
    this.db.prepare('DELETE FROM pages_fts WHERE page_id = ?').run(pageId);
    const page = this.db
      .prepare('SELECT id, title, is_trashed FROM pages WHERE id = ?')
      .get(pageId) as { id: string; title: string; is_trashed: number } | undefined;
    if (!page) return;

    const cells = this.db
      .prepare('SELECT type, content FROM cells WHERE page_id = ? ORDER BY sort_order ASC')
      .all(pageId) as { type: string; content: string }[];
    const tags = this.db
      .prepare(
        `SELECT t.name FROM tags t
         JOIN page_tags pt ON pt.tag_id = t.id
         WHERE pt.page_id = ?`
      )
      .all(pageId) as { name: string }[];

    const combinedContent = cells
      .map((c) => (c.type === 'text' ? stripHtml(c.content) : c.content))
      .join('\n');
    const combinedTags = tags.map((t) => t.name).join(' ');

    this.db
      .prepare('INSERT INTO pages_fts (page_id, title, content, tags) VALUES (?, ?, ?, ?)')
      .run(page.id, page.title, combinedContent, combinedTags);
  }

  // ==================== PAGES ====================

  private hydratePageSummary(row: Record<string, unknown>): PageSummary {
    const pageId = String(row.id);
    const cells = this.db
      .prepare('SELECT type, content FROM cells WHERE page_id = ? ORDER BY sort_order ASC')
      .all(pageId) as { type: CellType; content: string }[];
    const tags = this.db
      .prepare(
        `SELECT t.name FROM tags t
         JOIN page_tags pt ON pt.tag_id = t.id
         WHERE pt.page_id = ?
         ORDER BY t.name COLLATE NOCASE ASC`
      )
      .all(pageId) as { name: string }[];

    const cellTypes = Array.from(new Set(cells.map((c) => c.type)));

    return {
      id: pageId,
      bookId: String(row.book_id),
      bookName: String(row.book_name ?? 'Inbox'),
      title: String(row.title ?? 'Untitled Page'),
      excerpt: buildExcerpt(cells),
      cellTypes,
      tags: tags.map((t) => t.name),
      isFavorite: Boolean(row.is_favorite),
      isTrashed: Boolean(row.is_trashed),
      trashedAt: row.trashed_at != null ? Number(row.trashed_at) : null,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      lastViewedAt: Number(row.last_viewed_at),
    };
  }

  public listPages(filter: ListPagesFilter = {}): PageSummary[] {
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (filter.view === 'trash') {
      conditions.push('p.is_trashed = 1');
    } else {
      conditions.push('p.is_trashed = 0');
    }

    if (filter.view === 'inbox') {
      conditions.push('b.is_inbox = 1');
    } else if (filter.view === 'favorites') {
      conditions.push('p.is_favorite = 1');
    }

    if (filter.bookId) {
      conditions.push('p.book_id = ?');
      params.push(filter.bookId);
    }

    if (filter.tag) {
      conditions.push(
        `EXISTS (
          SELECT 1 FROM page_tags pt
          JOIN tags t ON t.id = pt.tag_id
          WHERE pt.page_id = p.id AND t.name = ? COLLATE NOCASE
        )`
      );
      params.push(filter.tag);
    }

    const searchTrimmed = filter.search?.trim();
    if (searchTrimmed) {
      const ftsQuery = buildFtsQuery(searchTrimmed);
      if (ftsQuery) {
        conditions.push(
          `p.id IN (SELECT page_id FROM pages_fts WHERE pages_fts MATCH ?)`
        );
        params.push(ftsQuery);
      } else {
        conditions.push(
          `(p.title LIKE ? OR EXISTS (SELECT 1 FROM cells c WHERE c.page_id = p.id AND c.content LIKE ?))`
        );
        const like = `%${searchTrimmed}%`;
        params.push(like, like);
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderColumn = 'p.updated_at';
    let dir = filter.sortDir === 'asc' ? 'ASC' : 'DESC';
    if (filter.view === 'recents' && !filter.sortBy) {
      orderColumn = 'p.last_viewed_at';
      dir = 'DESC';
    } else if (filter.sortBy === 'created_at') {
      orderColumn = 'p.created_at';
    } else if (filter.sortBy === 'title') {
      orderColumn = 'p.title COLLATE NOCASE';
    }

    const limitClause = filter.view === 'recents' ? 'LIMIT 30' : '';

    const sql = `
      SELECT p.*, b.name AS book_name
      FROM pages p
      JOIN books b ON b.id = p.book_id
      ${whereClause}
      ORDER BY ${orderColumn} ${dir}
      ${limitClause}
    `;

    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.hydratePageSummary(r));
  }

  public getPage(id: string, touchViewed = false): PageDetail | null {
    const row = this.db
      .prepare(
        `SELECT p.*, b.name AS book_name
         FROM pages p
         JOIN books b ON b.id = p.book_id
         WHERE p.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;

    if (touchViewed) {
      const now = Date.now();
      this.db.prepare('UPDATE pages SET last_viewed_at = ? WHERE id = ?').run(now, id);
      row.last_viewed_at = now;
    }

    const summary = this.hydratePageSummary(row);
    const cellRows = this.db
      .prepare('SELECT * FROM cells WHERE page_id = ? ORDER BY sort_order ASC, created_at ASC')
      .all(id) as Record<string, unknown>[];

    const cells: Cell[] = cellRows.map((c) => {
      let meta: Record<string, unknown> = {};
      try {
        meta = JSON.parse(String(c.meta_json ?? '{}')) as Record<string, unknown>;
      } catch {
        meta = {};
      }
      return {
        id: String(c.id),
        pageId: String(c.page_id),
        type: String(c.type) as CellType,
        content: String(c.content ?? ''),
        language: String(c.language ?? 'javascript'),
        meta,
        sortOrder: Number(c.sort_order ?? 0),
        createdAt: Number(c.created_at),
        updatedAt: Number(c.updated_at),
      };
    });

    return {
      ...summary,
      cells,
    };
  }

  public createPage(input: {
    bookId?: string;
    title?: string;
    isFavorite?: boolean;
    tags?: string[];
    cells?: {
      type: CellType;
      content?: string;
      language?: string;
      meta?: Record<string, unknown>;
    }[];
    createdAt?: number;
    updatedAt?: number;
  }): PageDetail {
    const id = newId();
    const now = Date.now();
    const createdAt = input.createdAt ?? now;
    const updatedAt = input.updatedAt ?? now;
    const targetBookId =
      input.bookId && this.getBook(input.bookId) ? input.bookId : this.getInboxBookId();

    this.db
      .prepare(
        `INSERT INTO pages (id, book_id, title, is_favorite, is_trashed, trashed_at, created_at, updated_at, last_viewed_at)
         VALUES (?, ?, ?, ?, 0, NULL, ?, ?, ?)`
      )
      .run(
        id,
        targetBookId,
        input.title?.trim() || 'Untitled Page',
        input.isFavorite ? 1 : 0,
        createdAt,
        updatedAt,
        now
      );

    const initialCells =
      input.cells && input.cells.length > 0
        ? input.cells
        : [{ type: 'markdown' as CellType, content: '', language: 'markdown' }];

    const insertCell = this.db.prepare(
      `INSERT INTO cells (id, page_id, type, content, language, meta_json, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    initialCells.forEach((cell, idx) => {
      insertCell.run(
        newId(),
        id,
        cell.type,
        cell.content ?? '',
        cell.language ?? (cell.type === 'code' ? 'javascript' : cell.type === 'diagram' ? 'mermaid' : ''),
        JSON.stringify(cell.meta ?? {}),
        idx,
        createdAt,
        updatedAt
      );
    });

    if (input.tags && input.tags.length > 0) {
      this.setPageTags(id, input.tags, false);
    }

    this.reindexPage(id);
    return this.getPage(id)!;
  }

  public updatePage(
    id: string,
    patch: {
      title?: string;
      bookId?: string;
      isFavorite?: boolean;
      tags?: string[];
    }
  ): PageDetail | null {
    const existing = this.getPage(id);
    if (!existing) return null;

    const now = Date.now();
    const nextBookId =
      patch.bookId && this.getBook(patch.bookId) ? patch.bookId : existing.bookId;

    this.db
      .prepare(
        `UPDATE pages SET title = ?, book_id = ?, is_favorite = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.title !== undefined ? patch.title : existing.title,
        nextBookId,
        patch.isFavorite !== undefined ? (patch.isFavorite ? 1 : 0) : existing.isFavorite ? 1 : 0,
        now,
        id
      );

    if (patch.tags !== undefined) {
      this.setPageTags(id, patch.tags, false);
    }

    this.reindexPage(id);
    return this.getPage(id);
  }

  public duplicatePage(id: string): PageDetail | null {
    const src = this.getPage(id);
    if (!src) return null;
    return this.createPage({
      bookId: src.bookId,
      title: `${src.title} (Copy)`,
      isFavorite: false,
      tags: src.tags,
      cells: src.cells.map((c) => ({
        type: c.type,
        content: c.content,
        language: c.language,
        meta: c.meta,
      })),
    });
  }

  public trashPage(id: string): boolean {
    const now = Date.now();
    const res = this.db
      .prepare('UPDATE pages SET is_trashed = 1, trashed_at = ?, updated_at = ? WHERE id = ?')
      .run(now, now, id);
    return Number(res.changes) > 0;
  }

  public restorePage(id: string): boolean {
    const now = Date.now();
    const res = this.db
      .prepare('UPDATE pages SET is_trashed = 0, trashed_at = NULL, updated_at = ? WHERE id = ?')
      .run(now, id);
    return Number(res.changes) > 0;
  }

  public deletePagePermanently(id: string): boolean {
    this.db.prepare('DELETE FROM pages_fts WHERE page_id = ?').run(id);
    this.db.prepare('DELETE FROM attachments WHERE page_id = ?').run(id);
    const res = this.db.prepare('DELETE FROM pages WHERE id = ?').run(id);
    this.pruneOrphanTags();
    return Number(res.changes) > 0;
  }

  public emptyTrash(): number {
    const trashed = this.db
      .prepare('SELECT id FROM pages WHERE is_trashed = 1')
      .all() as { id: string }[];
    for (const row of trashed) {
      this.deletePagePermanently(row.id);
    }
    return trashed.length;
  }

  // ==================== CELLS ====================

  public createCell(
    pageId: string,
    input: {
      type: CellType;
      content?: string;
      language?: string;
      meta?: Record<string, unknown>;
      insertAt?: number;
    }
  ): Cell | null {
    const page = this.getPage(pageId);
    if (!page) return null;

    const now = Date.now();
    const id = newId();
    const existingCells = page.cells;
    const insertAt =
      input.insertAt !== undefined
        ? Math.max(0, Math.min(input.insertAt, existingCells.length))
        : existingCells.length;

    // Shift sort orders at or after insertAt
    this.db
      .prepare('UPDATE cells SET sort_order = sort_order + 1 WHERE page_id = ? AND sort_order >= ?')
      .run(pageId, insertAt);

    const defaultLang =
      input.language ??
      (input.type === 'code'
        ? 'javascript'
        : input.type === 'diagram'
        ? 'mermaid'
        : input.type);

    this.db
      .prepare(
        `INSERT INTO cells (id, page_id, type, content, language, meta_json, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        pageId,
        input.type,
        input.content ?? '',
        defaultLang,
        JSON.stringify(input.meta ?? {}),
        insertAt,
        now,
        now
      );

    this.db.prepare('UPDATE pages SET updated_at = ? WHERE id = ?').run(now, pageId);
    this.reindexPage(pageId);

    const updated = this.getPage(pageId);
    return updated?.cells.find((c) => c.id === id) ?? null;
  }

  public updateCell(
    cellId: string,
    patch: {
      type?: CellType;
      content?: string;
      language?: string;
      meta?: Record<string, unknown>;
    }
  ): Cell | null {
    const existing = this.db
      .prepare('SELECT * FROM cells WHERE id = ?')
      .get(cellId) as Record<string, unknown> | undefined;
    if (!existing) return null;

    const now = Date.now();
    const pageId = String(existing.page_id);
    const nextType = (patch.type ?? existing.type) as CellType;
    const nextContent = patch.content !== undefined ? patch.content : String(existing.content ?? '');
    const nextLanguage =
      patch.language !== undefined ? patch.language : String(existing.language ?? 'javascript');
    const nextMetaJson =
      patch.meta !== undefined ? JSON.stringify(patch.meta) : String(existing.meta_json ?? '{}');

    this.db
      .prepare(
        `UPDATE cells SET type = ?, content = ?, language = ?, meta_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextType, nextContent, nextLanguage, nextMetaJson, now, cellId);

    this.db.prepare('UPDATE pages SET updated_at = ? WHERE id = ?').run(now, pageId);
    this.reindexPage(pageId);

    let parsedMeta: Record<string, unknown> = {};
    try {
      parsedMeta = JSON.parse(nextMetaJson) as Record<string, unknown>;
    } catch {
      parsedMeta = {};
    }

    return {
      id: cellId,
      pageId,
      type: nextType,
      content: nextContent,
      language: nextLanguage,
      meta: parsedMeta,
      sortOrder: Number(existing.sort_order ?? 0),
      createdAt: Number(existing.created_at),
      updatedAt: now,
    };
  }

  public deleteCell(cellId: string): boolean {
    const existing = this.db
      .prepare('SELECT page_id FROM cells WHERE id = ?')
      .get(cellId) as { page_id: string } | undefined;
    if (!existing) return false;

    const pageId = existing.page_id;
    this.db.prepare('DELETE FROM cells WHERE id = ?').run(cellId);

    // Re-pack sort_order
    const remaining = this.db
      .prepare('SELECT id FROM cells WHERE page_id = ? ORDER BY sort_order ASC')
      .all(pageId) as { id: string }[];
    const upd = this.db.prepare('UPDATE cells SET sort_order = ? WHERE id = ?');
    remaining.forEach((c, idx) => upd.run(idx, c.id));

    this.db.prepare('UPDATE pages SET updated_at = ? WHERE id = ?').run(Date.now(), pageId);
    this.reindexPage(pageId);
    return true;
  }

  public reorderCells(pageId: string, cellIds: string[]): PageDetail | null {
    const page = this.getPage(pageId);
    if (!page) return null;

    const upd = this.db.prepare('UPDATE cells SET sort_order = ? WHERE id = ? AND page_id = ?');
    cellIds.forEach((cid, idx) => {
      upd.run(idx, cid, pageId);
    });
    this.db.prepare('UPDATE pages SET updated_at = ? WHERE id = ?').run(Date.now(), pageId);
    this.reindexPage(pageId);
    return this.getPage(pageId);
  }

  // ==================== TAGS ====================

  public listTags(): TagInfo[] {
    const rows = this.db
      .prepare(
        `SELECT t.id, t.name,
          COUNT(CASE WHEN p.is_trashed = 0 THEN 1 END) AS page_count
         FROM tags t
         LEFT JOIN page_tags pt ON pt.tag_id = t.id
         LEFT JOIN pages p ON p.id = pt.page_id
         GROUP BY t.id
         HAVING page_count > 0
         ORDER BY page_count DESC, t.name COLLATE NOCASE ASC`
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      pageCount: Number(r.page_count ?? 0),
    }));
  }

  public setPageTags(pageId: string, rawTags: string[], reindex = true): string[] {
    const normalized = Array.from(
      new Set(
        rawTags
          .map((t) => t.trim())
          .filter(Boolean)
      )
    );

    this.db.prepare('DELETE FROM page_tags WHERE page_id = ?').run(pageId);

    const findTag = this.db.prepare('SELECT id, name FROM tags WHERE name = ? COLLATE NOCASE');
    const insertTag = this.db.prepare('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)');
    const linkTag = this.db.prepare(
      'INSERT OR IGNORE INTO page_tags (page_id, tag_id) VALUES (?, ?)'
    );

    const now = Date.now();
    for (const tagName of normalized) {
      let tag = findTag.get(tagName) as { id: string; name: string } | undefined;
      if (!tag) {
        const tagId = newId();
        insertTag.run(tagId, tagName, now);
        tag = { id: tagId, name: tagName };
      }
      linkTag.run(pageId, tag.id);
    }

    this.pruneOrphanTags();
    if (reindex) {
      this.db.prepare('UPDATE pages SET updated_at = ? WHERE id = ?').run(now, pageId);
      this.reindexPage(pageId);
    }
    return normalized;
  }

  private pruneOrphanTags(): void {
    this.db.exec(
      'DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM page_tags)'
    );
  }

  // ==================== ATTACHMENTS (STORED INSIDE SQLITE) ====================

  public createAttachment(input: {
    pageId?: string | null;
    filename: string;
    mimeType: string;
    data: Uint8Array;
  }): AttachmentMeta {
    const id = newId();
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO attachments (id, page_id, filename, mime_type, size_bytes, data, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.pageId ?? null,
        input.filename || 'attachment',
        input.mimeType || 'application/octet-stream',
        input.data.byteLength,
        input.data,
        now
      );
    return {
      id,
      pageId: input.pageId ?? null,
      filename: input.filename || 'attachment',
      mimeType: input.mimeType || 'application/octet-stream',
      sizeBytes: input.data.byteLength,
      createdAt: now,
      url: `/api/attachments/${id}`,
    };
  }

  public getAttachment(id: string): {
    meta: AttachmentMeta;
    data: Uint8Array;
  } | null {
    const row = this.db
      .prepare('SELECT * FROM attachments WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const rawData = row.data as Uint8Array;
    return {
      meta: {
        id: String(row.id),
        pageId: row.page_id != null ? String(row.page_id) : null,
        filename: String(row.filename),
        mimeType: String(row.mime_type),
        sizeBytes: Number(row.size_bytes),
        createdAt: Number(row.created_at),
        url: `/api/attachments/${String(row.id)}`,
      },
      data: rawData instanceof Uint8Array ? rawData : new Uint8Array(rawData as ArrayBuffer),
    };
  }

  public listAttachments(pageId?: string): AttachmentMeta[] {
    const rows = (
      pageId
        ? this.db
            .prepare(
              `SELECT id, page_id, filename, mime_type, size_bytes, created_at
               FROM attachments WHERE page_id = ? ORDER BY created_at DESC`
            )
            .all(pageId)
        : this.db
            .prepare(
              `SELECT id, page_id, filename, mime_type, size_bytes, created_at
               FROM attachments ORDER BY created_at DESC`
            )
            .all()
    ) as Record<string, unknown>[];

    return rows.map((row) => ({
      id: String(row.id),
      pageId: row.page_id != null ? String(row.page_id) : null,
      filename: String(row.filename),
      mimeType: String(row.mime_type),
      sizeBytes: Number(row.size_bytes),
      createdAt: Number(row.created_at),
      url: `/api/attachments/${String(row.id)}`,
    }));
  }

  public deleteAttachment(id: string): boolean {
    const res = this.db.prepare('DELETE FROM attachments WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // ==================== LIBRARY-WIDE TASKS ====================

  public listLibraryTasks(filter: ListTasksFilter = {}, now: Date = new Date()): LibraryTaskItem[] {
    const rows = this.db
      .prepare(
        `SELECT c.id AS cell_id, c.content, c.updated_at,
                p.id AS page_id, p.title AS page_title, p.book_id,
                b.name AS book_name
         FROM cells c
         JOIN pages p ON p.id = c.page_id
         JOIN books b ON b.id = p.book_id
         WHERE c.type = 'todo' AND p.is_trashed = 0
         ORDER BY p.updated_at DESC, c.sort_order ASC`
      )
      .all() as Record<string, unknown>[];

    const results: LibraryTaskItem[] = [];
    const searchLower = filter.search?.trim().toLowerCase();
    const tagLower = filter.tag?.trim().toLowerCase();

    for (const row of rows) {
      if (filter.bookId && String(row.book_id) !== filter.bookId) continue;

      const content = String(row.content ?? '');
      const parsed = parseTodoDocument(content, now);

      for (const line of parsed) {
        if (line.kind !== 'task' || !line.status) continue;
        if (!filter.includeArchive && line.inArchive) continue;
        if (filter.status && filter.status !== 'all' && line.status !== filter.status) continue;
        if (filter.onlyOverdue && !line.isOverdue) continue;
        if (filter.onlyToday && !line.isToday) continue;
        if (filter.priority && line.priority !== filter.priority) continue;
        if (tagLower && !line.tags.some((t) => t.name === tagLower)) continue;
        if (searchLower) {
          const hay = `${line.text} ${String(row.page_title)} ${line.projectPath.join(' ')}`.toLowerCase();
          if (!hay.includes(searchLower)) continue;
        }

        results.push({
          id: `${String(row.cell_id)}:${line.lineIndex}`,
          pageId: String(row.page_id),
          pageTitle: String(row.page_title),
          bookId: String(row.book_id),
          bookName: String(row.book_name),
          cellId: String(row.cell_id),
          lineIndex: line.lineIndex,
          status: line.status,
          text: line.text,
          raw: line.raw,
          projectPath: line.projectPath,
          tags: line.tags,
          dueDate: line.dueDate,
          isOverdue: Boolean(line.isOverdue),
          isDueToday: Boolean(line.isDueToday),
          priority: line.priority,
          isToday: Boolean(line.isToday),
          inArchive: line.inArchive,
          updatedAt: Number(row.updated_at),
        });
      }
    }

    // Sort: overdue first, then critical/high priority, then due date, then recent
    const priorityRank = (p?: string): number =>
      p === 'critical' ? 0 : p === 'high' ? 1 : p === 'low' ? 3 : 2;
    const statusRank = (s: string): number => (s === 'pending' ? 0 : s === 'done' ? 1 : 2);

    results.sort((a, b) => {
      const sr = statusRank(a.status) - statusRank(b.status);
      if (sr !== 0) return sr;
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      const pr = priorityRank(a.priority) - priorityRank(b.priority);
      if (pr !== 0) return pr;
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      return b.updatedAt - a.updatedAt;
    });

    return results;
  }

  public toggleLibraryTask(
    cellId: string,
    lineIndex: number,
    action: 'done' | 'cancelled' = 'done',
    autoTimestamp = true
  ): Cell | null {
    const existing = this.db
      .prepare('SELECT content, type FROM cells WHERE id = ?')
      .get(cellId) as { content: string; type: string } | undefined;
    if (!existing || existing.type !== 'todo') return null;

    const updatedContent =
      action === 'cancelled'
        ? toggleTaskCancelled(existing.content, lineIndex, { autoTimestamp })
        : toggleTaskDone(existing.content, lineIndex, { autoTimestamp });

    return this.updateCell(cellId, { content: updatedContent });
  }

  // ==================== SMART VIEW COUNTS ====================

  public getSmartViewCounts(): SmartViewCounts {
    const inbox = Number(
      (
        this.db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM pages p
             JOIN books b ON b.id = p.book_id
             WHERE b.is_inbox = 1 AND p.is_trashed = 0`
          )
          .get() as { cnt: number }
      ).cnt
    );
    const favorites = Number(
      (
        this.db
          .prepare('SELECT COUNT(*) AS cnt FROM pages WHERE is_favorite = 1 AND is_trashed = 0')
          .get() as { cnt: number }
      ).cnt
    );
    const all = Number(
      (
        this.db
          .prepare('SELECT COUNT(*) AS cnt FROM pages WHERE is_trashed = 0')
          .get() as { cnt: number }
      ).cnt
    );
    const trash = Number(
      (
        this.db
          .prepare('SELECT COUNT(*) AS cnt FROM pages WHERE is_trashed = 1')
          .get() as { cnt: number }
      ).cnt
    );
    const openTasks = this.listLibraryTasks({ status: 'pending', includeArchive: false }).length;

    return {
      inbox,
      favorites,
      recents: Math.min(all, 30),
      all,
      tasks: openTasks,
      trash,
    };
  }

  // ==================== STARTER CONTENT ====================

  public seedStarterContent(): void {
    const guideBook = this.createBook({
      name: 'Getting Started',
      description: 'A tour of Sheaf books, pages, cells, and PlainTasks To Do lists.',
      icon: 'book-open',
    });

    const welcomePage = this.createPage({
      bookId: guideBook.id,
      title: 'Welcome to Sheaf',
      isFavorite: true,
      tags: ['welcome', 'guide', 'sheaf'],
      cells: [
        {
          type: 'markdown',
          content: `# Welcome to Sheaf

**Sheaf** is a local, SQLite-backed programmer's notebook inspired by **Quiver**.

Every library is a single self-contained \`.sheaf\` SQLite file storing your **Books**, **Pages**, **Cells**, **Tags**, full-text search index, and embedded **Attachments**.

- Switch between **Editor**, **Split Preview**, and **Preview** modes in the top bar.
- Launch **Presentation Mode** to present any page cleanly full-screen.
- Mix **Rich Text**, **Code**, **Markdown**, **LaTeX**, **Diagram**, and **To Do** cells in the same page.`,
        },
        {
          type: 'todo',
          content: `Explore Sheaf:
  ☐ Try checking off this task with Cmd/Ctrl+D @today @high
  ☐ Press Cmd/Ctrl+Enter on a line to create a new task
  ☐ Type @due(+3) and press Enter or Tab to expand relative dates @due(+3)
  ☐ Press Cmd/Ctrl+Shift+A to archive completed tasks into Archive:
  ✔ Created your first SQLite library @done(2026-12-07 09:00)

Shortcuts Reference:
  ☐ Cancel a task with Alt+C (or Ctrl+C on macOS) @low
  ☐ Open the Library-Wide Tasks view in the left sidebar @tasks`,
        },
        {
          type: 'code',
          language: 'typescript',
          content: `// Code cells support syntax highlighting, multiple themes, and clean copy
interface Library {
  path: string;
  books: number;
  pages: number;
}

export function summarize(lib: Library): string {
  return \`\${lib.path}: \${lib.books} books, \${lib.pages} pages\`;
}`,
        },
        {
          type: 'latex',
          content: `\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi} \\qquad \\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}`,
        },
        {
          type: 'diagram',
          language: 'mermaid',
          content: `flowchart LR
  L["SQLite Library (.sheaf)"] --> B["Books"]
  B --> P["Pages"]
  P --> C1["Markdown / Text"]
  P --> C2["Code / LaTeX / Diagram"]
  P --> C3["To Do (PlainTasks)"]`,
        },
      ],
    });

    this.createPage({
      bookId: guideBook.id,
      title: 'PlainTasks To Do Cell Guide',
      tags: ['plaintasks', 'todo', 'guide'],
      cells: [
        {
          type: 'markdown',
          content: `## PlainTasks Syntax & Shortcuts

Sheaf's **To Do** cell implements Sublime Text's **PlainTasks** workflow:

| Shortcut | Action |
|---|---|
| \`⌘/Ctrl + Enter\` or \`⌘/Ctrl + I\` | Create new task (or convert line to task) |
| \`⌘/Ctrl + D\` | Toggle task done (\`✔\`) with \`@done(YYYY-MM-DD HH:MM)\` |
| \`Alt + C\` (or \`Ctrl + C\` on macOS) | Toggle task cancelled (\`✘\`) with \`@cancelled(...)\` |
| \`⌘/Ctrl + Shift + A\` | Archive done & cancelled tasks into \`Archive:\` |
| \`d\` then \`Tab\` | Insert \`@due()\` snippet |
| \`⌘/Ctrl + Shift + U\` | Open URL under cursor |

Link back to [[Welcome to Sheaf]] using wiki links or \`sheaf://page/${welcomePage.id}\`!`,
        },
        {
          type: 'todo',
          content: `Backend Tasks:
  ☐ Benchmark SQLite FTS5 query latency @high @perf @due(+2)
  ☐ Verify Quiver .qvlibrary attachment import @critical @today
  Sub-project:
    ☐ Test nested project completion stats @due(+1w)
    ✔ Design self-contained BLOB attachment storage @done(2026-12-06 16:40)

Notes:
  Plain text lines can sit anywhere without breaking task counts.
  Reference docs: https://github.com/aziz/PlainTasks`,
        },
      ],
    });
  }
}
