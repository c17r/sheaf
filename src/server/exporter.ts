import { marked } from 'marked';
import { parseTodoDocument } from '../shared/plaintasks.js';
import type { Cell, PageDetail } from '../shared/types.js';
import type { SheafDatabase } from './db.js';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

export function exportPageToMarkdown(page: PageDetail): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push(`title: "${page.title.replace(/"/g, '\\"')}"`);
  lines.push(`book: "${page.bookName.replace(/"/g, '\\"')}"`);
  if (page.tags.length > 0) {
    lines.push(`tags: [${page.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`);
  }
  lines.push(`created: ${new Date(page.createdAt).toISOString()}`);
  lines.push(`updated: ${new Date(page.updatedAt).toISOString()}`);
  lines.push('---', '');
  lines.push(`# ${page.title}`, '');

  for (const cell of page.cells) {
    switch (cell.type) {
      case 'markdown':
        lines.push(cell.content.trim(), '');
        break;
      case 'text':
        lines.push(htmlToPlainText(cell.content), '');
        break;
      case 'code':
        lines.push(`\`\`\`${cell.language || ''}`);
        lines.push(cell.content);
        lines.push('```', '');
        break;
      case 'latex':
        lines.push('$$');
        lines.push(cell.content.trim());
        lines.push('$$', '');
        break;
      case 'diagram':
        lines.push('```mermaid');
        lines.push(cell.content.trim());
        lines.push('```', '');
        break;
      case 'todo':
        lines.push('```todo');
        lines.push(cell.content);
        lines.push('```', '');
        break;
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

function inlineAttachmentsAsDataUris(html: string, db: SheafDatabase): string {
  return html.replace(/\/api\/attachments\/([a-zA-Z0-9-]+)/g, (full, id: string) => {
    const att = db.getAttachment(id);
    if (!att) return full;
    const base64 = Buffer.from(att.data).toString('base64');
    return `data:${att.meta.mimeType};base64,${base64}`;
  });
}

function renderTodoCellHtml(content: string): string {
  const parsed = parseTodoDocument(content);
  const rows = parsed.map((line) => {
    const indentPx = line.indent * 10;
    if (line.kind === 'blank') return '<div class="todo-blank"></div>';
    if (line.kind === 'project' || line.kind === 'archive_header') {
      return `<div class="todo-project" style="padding-left:${indentPx}px">${escapeHtml(line.text)}:</div>`;
    }
    if (line.kind === 'task') {
      const sym = line.status === 'done' ? '✔' : line.status === 'cancelled' ? '✘' : '☐';
      const cls = `todo-task todo-${line.status}`;
      return `<div class="${cls}" style="padding-left:${indentPx}px"><span class="todo-sym">${sym}</span> <span>${escapeHtml(line.text)}</span></div>`;
    }
    return `<div class="todo-note" style="padding-left:${indentPx}px">${escapeHtml(line.text)}</div>`;
  });
  return `<div class="cell cell-todo">${rows.join('\n')}</div>`;
}

function renderCellHtml(cell: Cell): string {
  switch (cell.type) {
    case 'text':
      return `<div class="cell cell-text">${cell.content}</div>`;
    case 'markdown': {
      const rendered = marked.parse(cell.content, { async: false }) as string;
      return `<div class="cell cell-markdown">${rendered}</div>`;
    }
    case 'code':
      return `<div class="cell cell-code"><div class="cell-badge">${escapeHtml(
        cell.language || 'text'
      )}</div><pre><code>${escapeHtml(cell.content)}</code></pre></div>`;
    case 'latex':
      return `<div class="cell cell-latex"><div class="cell-badge">LaTeX</div><pre class="latex-block">${escapeHtml(
        cell.content
      )}</pre></div>`;
    case 'diagram':
      return `<div class="cell cell-diagram"><div class="cell-badge">Diagram (${escapeHtml(
        cell.language || 'mermaid'
      )})</div><pre class="mermaid">${escapeHtml(cell.content)}</pre></div>`;
    case 'todo':
      return renderTodoCellHtml(cell.content);
  }
}

export function exportPageToHtml(page: PageDetail, db: SheafDatabase): string {
  const bodyHtml = page.cells.map(renderCellHtml).join('\n');
  const tagsHtml =
    page.tags.length > 0
      ? `<div class="meta-tags">${page.tags
          .map((t) => `<span class="tag">#${escapeHtml(t)}</span>`)
          .join('')}</div>`
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(page.title)} — Sheaf Export</title>
  <style>
    :root { color-scheme: light; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      max-width: 820px;
      margin: 40px auto;
      padding: 0 24px 64px;
      color: #1e293b;
      line-height: 1.65;
    }
    header { border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 28px; }
    h1 { margin: 0 0 8px; font-size: 2rem; color: #0f172a; }
    .meta-sub { font-size: 0.85rem; color: #64748b; }
    .meta-tags { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 6px; }
    .tag { background: #eff6ff; color: #1d4ed8; padding: 2px 8px; border-radius: 999px; font-size: 0.78rem; }
    .cell { margin: 20px 0; }
    .cell-code pre, .cell-latex pre, .cell-diagram pre {
      background: #0f172a; color: #e2e8f0; padding: 14px 16px; border-radius: 8px; overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.9rem;
    }
    .cell-badge {
      font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em;
      color: #64748b; margin-bottom: 4px; font-weight: 600;
    }
    .cell-todo {
      background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9rem;
    }
    .todo-project { font-weight: 700; color: #0f172a; margin-top: 8px; }
    .todo-task { padding: 2px 0; }
    .todo-done { color: #16a34a; text-decoration: line-through; opacity: 0.8; }
    .todo-cancelled { color: #dc2626; text-decoration: line-through; opacity: 0.75; }
    .todo-note { color: #64748b; font-style: italic; }
    .todo-blank { height: 8px; }
    img { max-width: 100%; border-radius: 6px; }
    table { border-collapse: collapse; width: 100%; margin: 12px 0; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }
    blockquote { border-left: 3px solid #3b82f6; margin: 12px 0; padding: 4px 14px; color: #475569; }
    @media print {
      body { margin: 0; max-width: none; }
      .cell { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(page.title)}</h1>
    <div class="meta-sub">Book: ${escapeHtml(page.bookName)} · Updated ${new Date(
      page.updatedAt
    ).toLocaleString()}</div>
    ${tagsHtml}
  </header>
  <main>
    ${bodyHtml}
  </main>
</body>
</html>`;

  return inlineAttachmentsAsDataUris(html, db);
}

export function exportBookToMarkdown(bookId: string, db: SheafDatabase): {
  filename: string;
  content: string;
} {
  const book = db.getBook(bookId);
  if (!book) throw new Error('Book not found');

  const summaries = db.listPages({ bookId, sortBy: 'title', sortDir: 'asc' });
  const parts: string[] = [`# Book: ${book.name}`, ''];
  for (const s of summaries) {
    const detail = db.getPage(s.id);
    if (!detail) continue;
    parts.push('---', '', exportPageToMarkdown(detail));
  }
  const safeName = book.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'book';
  return {
    filename: `${safeName}.md`,
    content: parts.join('\n'),
  };
}
