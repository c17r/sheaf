import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SheafDatabase } from '../src/server/db.js';

const tempDirs: string[] = [];

function makeTempDbPath(filename = 'test.sheaf'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheaf-db-test-'));
  tempDirs.push(dir);
  return path.join(dir, filename);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('SheafDatabase (SQLite library engine)', () => {
  it('persists books, pages, cells, tags, FTS5 search, and BLOB attachments inside a single SQLite file', () => {
    const dbPath = makeTempDbPath('work.sheaf');
    const db = new SheafDatabase(dbPath, { name: 'Work Library', seedSample: false });

    const book = db.createBook({ name: 'Architecture' });
    expect(book.name).toBe('Architecture');

    const page = db.createPage({
      bookId: book.id,
      title: 'SQLite Storage Design',
      tags: ['sqlite', 'design'],
      cells: [
        { type: 'markdown', content: 'All attachments are stored inside SQLite BLOBs.' },
        { type: 'code', language: 'sql', content: 'SELECT * FROM pages;' },
        {
          type: 'todo',
          content: 'Storage:\n  ☐ Verify WAL checkpoint @high @today\n  ☐ Add FTS5 index @backend',
        },
      ],
    });

    // Store binary attachment directly inside SQLite
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const att = db.createAttachment({
      pageId: page.id,
      filename: 'diagram.png',
      mimeType: 'image/png',
      data: fakePng,
    });

    // Full-text search across cell contents and tags
    const ftsByContent = db.listPages({ search: 'BLOBs' });
    expect(ftsByContent.map((p) => p.id)).toEqual([page.id]);

    const ftsByTag = db.listPages({ search: 'sqlite' });
    expect(ftsByTag.map((p) => p.id)).toEqual([page.id]);

    // Library-wide tasks & live toggle
    const openTasks = db.listLibraryTasks({ status: 'pending' });
    expect(openTasks).toHaveLength(2);
    expect(openTasks[0].priority).toBe('high');

    db.toggleLibraryTask(openTasks[0].cellId, openTasks[0].lineIndex, 'done', true);
    const remainingOpen = db.listLibraryTasks({ status: 'pending' });
    expect(remainingOpen).toHaveLength(1);
    expect(remainingOpen[0].text).toContain('FTS5');

    // Close cleanly and reopen from disk to verify single-file durability
    db.close();
    expect(fs.existsSync(dbPath)).toBe(true);

    const reopened = new SheafDatabase(dbPath);
    const info = reopened.getLibraryInfo();
    expect(info.name).toBe('Work Library');
    expect(info.pageCount).toBe(1);
    expect(info.bookCount).toBe(1);
    expect(info.attachmentCount).toBe(1);

    const loadedAtt = reopened.getAttachment(att.id);
    expect(loadedAtt).not.toBeNull();
    expect(Array.from(loadedAtt!.data)).toEqual(Array.from(fakePng));

    const loadedPage = reopened.getPage(page.id);
    expect(loadedPage?.cells).toHaveLength(3);
    expect(loadedPage?.cells[2].content).toContain('✔ Verify WAL checkpoint');
    reopened.close();
  });

  it('handles favorites, cell reordering, trash, restore, and empty trash', () => {
    const db = new SheafDatabase(':memory:', { seedSample: false });
    const page = db.createPage({
      title: 'Reorder Test',
      cells: [
        { type: 'markdown', content: 'First' },
        { type: 'code', content: 'Second' },
      ],
    });

    db.updatePage(page.id, { isFavorite: true });
    expect(db.listPages({ view: 'favorites' })).toHaveLength(1);

    const reversedIds = [page.cells[1].id, page.cells[0].id];
    const reordered = db.reorderCells(page.id, reversedIds);
    expect(reordered?.cells.map((c) => c.content)).toEqual(['Second', 'First']);

    db.trashPage(page.id);
    expect(db.listPages({ view: 'all' })).toHaveLength(0);
    expect(db.listPages({ view: 'trash' })).toHaveLength(1);

    db.restorePage(page.id);
    expect(db.listPages({ view: 'all' })).toHaveLength(1);

    db.trashPage(page.id);
    expect(db.emptyTrash()).toBe(1);
    expect(db.listPages({ view: 'trash' })).toHaveLength(0);
    db.close();
  });
});
