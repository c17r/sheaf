import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SheafDatabase } from '../src/server/db.js';
import { importQuiverPath } from '../src/server/quiverImport.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Quiver .qvlibrary importer', () => {
  it('imports notebooks, notes, all cell types, tags, trash, and resources into SQLite', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sheaf-qv-test-'));
    tempDirs.push(root);

    const qvLib = path.join(root, 'MyNotes.qvlibrary');
    const engNb = path.join(qvLib, 'ENG-1.qvnotebook');
    const note1 = path.join(engNb, 'NOTE-1.qvnote');
    const note1Res = path.join(note1, 'resources');
    const trashNb = path.join(qvLib, 'Trash.qvnotebook');
    const trashNote = path.join(trashNb, 'TRASH-1.qvnote');

    fs.mkdirSync(note1Res, { recursive: true });
    fs.mkdirSync(trashNote, { recursive: true });

    fs.writeFileSync(
      path.join(engNb, 'meta.json'),
      JSON.stringify({ name: 'Engineering', uuid: 'ENG-1' })
    );
    fs.writeFileSync(
      path.join(note1, 'meta.json'),
      JSON.stringify({
        title: 'API Overview',
        uuid: 'NOTE-1',
        created_at: 1700000000,
        updated_at: 1700001000,
        tags: ['api', 'quiver'],
      })
    );
    fs.writeFileSync(
      path.join(note1, 'content.json'),
      JSON.stringify({
        title: 'API Overview',
        cells: [
          { type: 'markdown', data: 'Architecture diagram:\n![arch](quiver-image-url/arch.png)' },
          { type: 'code', language: 'python', data: 'print("hello")' },
          { type: 'latex', data: 'a^2 + b^2 = c^2' },
          { type: 'diagram', diagramType: 'sequence', data: 'A->B: ping' },
        ],
      })
    );
    fs.writeFileSync(path.join(note1Res, 'arch.png'), Buffer.from([137, 80, 78, 71, 9, 9]));

    fs.writeFileSync(
      path.join(trashNb, 'meta.json'),
      JSON.stringify({ name: 'Trash', uuid: 'Trash' })
    );
    fs.writeFileSync(
      path.join(trashNote, 'meta.json'),
      JSON.stringify({ title: 'Old Scratchpad', uuid: 'TRASH-1' })
    );
    fs.writeFileSync(
      path.join(trashNote, 'content.json'),
      JSON.stringify({ title: 'Old Scratchpad', cells: [{ type: 'text', data: '<p>Deleted</p>' }] })
    );

    const db = new SheafDatabase(':memory:', { seedSample: false });
    const res = importQuiverPath(db, qvLib);

    expect(res.booksCreated).toBe(1);
    expect(res.pagesImported).toBe(2);
    expect(res.cellsImported).toBe(5);
    expect(res.attachmentsImported).toBe(1);
    expect(res.warnings).toHaveLength(0);

    const activePages = db.listPages({ view: 'all' });
    expect(activePages).toHaveLength(1);
    expect(activePages[0].title).toBe('API Overview');
    expect(activePages[0].bookName).toBe('Engineering');
    expect(activePages[0].tags).toEqual(['api', 'quiver']);

    const detail = db.getPage(activePages[0].id)!;
    expect(detail.cells).toHaveLength(4);
    expect(detail.cells[0].content).toMatch(/\/api\/attachments\/[a-f0-9-]+/);
    expect(detail.cells[1].language).toBe('python');
    expect(detail.cells[2].type).toBe('latex');
    expect(detail.cells[3].type).toBe('diagram');

    // Trashed note landed in Trash
    const trashedPages = db.listPages({ view: 'trash' });
    expect(trashedPages).toHaveLength(1);
    expect(trashedPages[0].title).toBe('Old Scratchpad');

    db.close();
  });
});
