import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Sheaf HTTP API', () => {
  it('supports library lifecycle, CRUD, binary attachments, tasks toggle, and exports', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheaf-api-test-'));
    tempDirs.push(dir);
    process.env.SHEAF_CONFIG_DIR = path.join(dir, 'cfg');

    const { app, libraryManager } = createApp();
    const libPath = path.join(dir, 'TestLib.sheaf');

    // Before opening a library -> 409 on data routes
    const preBooks = await app.request('/api/books');
    expect(preBooks.status).toBe(409);

    // Create & open library
    const createRes = await app.request('/api/library/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: libPath, name: 'API Test Lib', seedSample: false }),
    });
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as { library: { isOpen: boolean; name: string } };
    expect(created.library.isOpen).toBe(true);
    expect(created.library.name).toBe('API Test Lib');

    // Create Book & Page
    const bookRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Notes' }),
    });
    const { book } = (await bookRes.json()) as { book: { id: string } };

    // Upload attachment as base64 into SQLite
    const attRes = await app.request('/api/attachments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'pixel.png',
        mimeType: 'image/png',
        base64: Buffer.from([137, 80, 78, 71]).toString('base64'),
      }),
    });
    expect(attRes.status).toBe(201);
    const { attachment } = (await attRes.json()) as { attachment: { id: string; url: string } };

    // Retrieve attachment bytes
    const binRes = await app.request(attachment.url);
    expect(binRes.status).toBe(200);
    expect(binRes.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await binRes.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));

    // Create page referencing attachment + To Do cell
    const pageRes = await app.request('/api/pages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: book.id,
        title: 'Sprint Plan',
        tags: ['sprint'],
        cells: [
          { type: 'markdown', content: `![pixel](${attachment.url})` },
          { type: 'todo', content: 'Sprint:\n  ☐ Deploy Sheaf @today @high' },
        ],
      }),
    });
    expect(pageRes.status).toBe(201);
    const { page } = (await pageRes.json()) as { page: { id: string } };

    // Query library-wide tasks & toggle
    const tasksRes = await app.request('/api/tasks?status=pending');
    const { tasks } = (await tasksRes.json()) as {
      tasks: { cellId: string; lineIndex: number; text: string }[];
    };
    expect(tasks).toHaveLength(1);
    expect(tasks[0].text).toContain('Deploy Sheaf');

    const toggleRes = await app.request('/api/tasks/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cellId: tasks[0].cellId, lineIndex: tasks[0].lineIndex }),
    });
    expect(toggleRes.status).toBe(200);

    // Export Markdown
    const mdRes = await app.request(`/api/pages/${page.id}/export?format=markdown`);
    expect(mdRes.status).toBe(200);
    const mdText = await mdRes.text();
    expect(mdText).toContain('# Sprint Plan');
    expect(mdText).toContain('✔ Deploy Sheaf');

    // Export Standalone HTML -> attachment should be inlined as base64 data URI!
    const htmlRes = await app.request(`/api/pages/${page.id}/export?format=html`);
    expect(htmlRes.status).toBe(200);
    const htmlText = await htmlRes.text();
    expect(htmlText).toContain('data:image/png;base64,iVBORw==');

    // Close library cleanly
    const closeRes = await app.request('/api/library/close', { method: 'POST' });
    expect(closeRes.status).toBe(200);
    const closed = (await closeRes.json()) as { library: { isOpen: boolean } };
    expect(closed.library.isOpen).toBe(false);

    libraryManager.closeAll();
  });
});
