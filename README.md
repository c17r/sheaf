# Sheaf

A local, cross-platform programmer's notebook inspired by **Quiver**, backed by self-contained **SQLite** libraries (`.sheaf`) and featuring a **PlainTasks** To Do cell.

## Quick Start

Requires **Node.js 22.5+** (uses built-in `node:sqlite`, zero native compilation required).

```bash
pnpm install

# Development (hot-reloading UI at http://localhost:5173 + API server at http://127.0.0.1:4173)
pnpm dev

# Production build & start (serves everything at http://127.0.0.1:4173)
pnpm build
pnpm start

# Optional: pass a library file path directly on startup
pnpm start /path/to/MyLibrary.sheaf
```

## Features

- **SQLite Library Storage:** Open, create, switch, and cleanly close `.sheaf` SQLite databases. Books, Pages, Cells, Tags, FTS5 full-text search index, and embedded Attachments (BLOBs) all live inside the single database file.
- **6 Modular Cell Types:**
  - **Rich Text** (WYSIWYG formatting, tables, paste/upload attachments into SQLite)
  - **Code** (CodeMirror 6, 143 lazy-loaded languages with searchable picker, 5 selectable themes, copy button)
  - **Markdown** (GFM, inline `$LaTeX$`, `[[Internal Page Links]]`, attachments, inline & split preview)
  - **LaTeX** (KaTeX live display math rendering)
  - **Diagram** (Mermaid flowcharts, sequence, state, ER diagrams with templates)
  - **To Do (PlainTasks)** (full Sublime PlainTasks workflow)
- **PlainTasks Shortcuts & Capabilities:**
  - `⌘/Ctrl + Enter` or `⌘/Ctrl + I` — New task / convert line to task
  - `⌘/Ctrl + D` — Toggle task done (`✔`) with `@done(YYYY-MM-DD HH:MM)`
  - `Alt + C` (or `Ctrl + C` on macOS) — Toggle task cancelled (`✘`) with `@cancelled(...)`
  - `⌘/Ctrl + Shift + A` — Archive done & cancelled tasks into `Archive:` with `@project(...)` breadcrumbs
  - `d` then `Tab` — Insert `@due()` snippet
  - Relative dates (`@due(+3)`, `@due(+2w)`, `@due(+1m)`, `@due(15)`, `@due(tomorrow)`) expand automatically
  - Priority & status tag highlighting (`@critical`, `@high`, `@low`, `@today`, `@due(...)`), collapsible `Project:` headers, completion progress stats, in-cell `@tag` filtering, and clickable URLs (`⌘/Ctrl + Shift + U`)
- **Library-Wide Tasks View:** Dedicated sidebar view aggregating open, `@today`, overdue, done, and cancelled tasks across the entire library, with inline toggling synced directly back to SQLite.
- **Quiver Feature Set:** Inbox / Favorites / Recents / All Pages / Trash, Page-level Tags, SQLite FTS5 full-text search, Editor / Split / Preview modes, Presentation Mode (Continuous & Cell Slides), Internal page links, Quiver `.qvlibrary` / `.qvnotebook` / `.qvnote` importer, and Export to Markdown, Standalone HTML (with base64-inlined attachments), and Print/PDF.

## Testing

```bash
pnpm typecheck
pnpm test
```
