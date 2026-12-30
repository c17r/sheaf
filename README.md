# Sheaf

A local programmer's notebook inspired by **Quiver**. It is a native desktop app written in
[Blood](https://github.com/anomalyco/blood) and backed by self-contained **SQLite** libraries
(`.sheaf`). It includes a **PlainTasks** To Do cell.

There is no browser and no server: one binary draws its own window and reads and writes the
library file directly through the system SQLite (WAL, FTS5).

## Build and run

Requires Blood 0.0.28 (the version `package.lock` pins) and the system SQLite. Builds on macOS,
Linux and Windows.

- **macOS:** Xcode Command Line Tools 16.3 or newer; SQLite ships with the system.
- **Linux** (package names for Ubuntu/Debian): `clang` (19 or newer) and `libsqlite3-dev` build
  the app and run the tests. Opening its window also needs `libwayland-dev libxkbcommon-dev
  libxcb1-dev libxcb-randr0-dev libfreetype-dev libharfbuzz-dev libfontconfig-dev libdbus-1-dev`,
  a Vulkan driver (`libvulkan1 mesa-vulkan-drivers`), and
  [wgpu-native](https://github.com/gfx-rs/wgpu-native/releases) v29 with its headers in
  `/usr/local/include/webgpu/` and `libwgpu_native.so` in `/usr/local/lib/`. Attaching files uses
  `zenity` (or `kdialog`) for the file chooser and `wl-paste` (Wayland, from `wl-clipboard`) or
  `xclip` (X11) to read copied files and screenshots; links and files open with `xdg-open`.
- **Windows** (10 or 11, x86-64): Clang 16 or newer with `lld-link`, the MSVC C++ Build Tools and
  the Windows SDK. SQLite is the `winsqlite3` that ships with Windows, so
  there is nothing else to install.

```bash
blood build -o bin/sheaf

bin/sheaf                       # reopen the last library, or create ~/Documents/Sheaf/Personal.sheaf
bin/sheaf ~/Notes/Work.sheaf    # open (or create) a specific library
```

Settings live in `~/.sheaf/config.json` (or `$SHEAF_CONFIG_DIR/config.json`). The file format
matches the earlier TypeScript build, so existing settings, recent libraries and `.sheaf` files
carry over unchanged.

## Features

- **SQLite library storage:** books, pages, cells, tags, an FTS5 full-text index and embedded
  attachments (BLOBs) all live in the single `.sheaf` file. Open, create and switch libraries
  under Settings, or from the recent list.
- **Six cell types:** Text, Code (with a language field), Markdown, LaTeX, Diagram and To Do.
  Click a cell's type badge to change its type. ↑ ↓ reorder cells, + adds a cell below, ✕ deletes.
- **Line editor:** each cell is edited line by line. Enter splits a line (keeping the indent in
  Code and To Do cells). Backspace at the start of a line joins it to the line above, and Delete at
  the end joins the next one. ↑ ↓ move between lines and cells, Tab and ⇧Tab indent and outdent,
  and ⌘V pastes multi-line text. Every edit is saved immediately.
- **PlainTasks (To Do cells):**
  - `⌘↩` or `⌘I`: new task, or convert the line to a task
  - `⌘D`: toggle done (`✔`) with `@done(YYYY-MM-DD HH:MM)`
  - `⌥C` (or `⌃C` with no selection): toggle cancelled (`✘`) with `@cancelled(...)`
  - `⌘⇧A`: archive done and cancelled tasks under `Archive:` with `@project(...)` breadcrumbs
  - `⌘⇧U`: open the first link on the line
  - `Tab` completes snippets (`t` → `@today`, `d` → `@due()`, `c` → `@critical`, …), else indents
  - Relative dates (`@due(+3)`, `@due(+2w)`, `@due(+1m)`, `@due(15)`, `@due(tomorrow)`) expand
    automatically
  - Projects, notes and finished tasks are coloured. Each cell shows a pending/done count, and in
    Preview you can filter lines by `@tag` and click a task to toggle it.
- **Tasks view:** every task across the library (pending, all, or done), grouped by page. Toggle
  tasks in place, or jump to the page.
- **Quiver-style navigation:** Inbox, Favorites, Recents, All Pages, Trash, books and tags in the
  sidebar. The page list has full-text search and sorts by updated, created or title. Pages can be
  favorited, duplicated, trashed, restored or deleted permanently.
- **Editor, Split and Preview modes** (`⌘1`, `⌘2`, `⌘3`). The preview draws everything natively:
  GitHub-flavoured Markdown (tables, task lists, `[[page links]]`), syntax-highlighted code with the
  editor themes (One Dark, GitHub Light, Dracula, Solarized), typeset LaTeX, and Mermaid flowcharts.
  Presentation mode shows the whole page, or one cell at a time.
- **Resizable panes:** drag the dividers between the sidebar, the page list and the workspace,
  and between the editor and the preview in Split mode. Double-click a divider to reset it; with
  a divider focused, ← → move it 16 points and Home resets it. Widths are kept in the settings
  file (`paneLayout`), within the browser build's limits.
- **Look:** the layout, palette, fonts (SF Pro and JetBrains Mono when installed, Menlo otherwise)
  and light and dark themes follow the browser build closely. On Linux the window uses the
  desktop's sans-serif font, JetBrains Mono or DejaVu Sans Mono for code, Unicode stand-ins for the
  SF Symbols icons, and Ctrl in place of ⌘; the System theme follows the desktop's dark-mode
  setting (the freedesktop portal, else GNOME's). On Windows it uses Segoe UI, JetBrains Mono or
  Consolas for code, Cambria for math, the same icon stand-ins and Ctrl; the System theme follows
  the Windows app mode.
- **Attachments:** **Attach** (Markdown cells) and the photo button (Text cells) store any file
  inside the library, and ⌘V does the same for files copied in the Finder (or Explorer, or a Linux file manager)
  or a copied screenshot.
  Images show in the preview; clicking a file link opens it in its default app.
  Files that can run code (programs, scripts, installers, shortcuts) ask for confirmation first.
- **Import and export:** import a Quiver `.qvlibrary`, `.qvnotebook` or `.qvnote` folder,
  attachments included. Export a page to Markdown or to standalone HTML (attachments inlined as
  base64), or a whole book to Markdown. Exports go to `~/Downloads`.

Other shortcuts: `⌘N` new page, `⌘⇧T` Tasks view.

### Differences from the browser build

- **Editing:** cells are edited line by line rather than in CodeMirror or a WYSIWYG editor. Text
  cells are edited as plain lines and saved back as simple paragraphs.
- **Images from the web:** the preview shows attached images, but not images linked by URL
  (`![](https://…)`); those show their alt text.
- **Diagrams and math:** Mermaid flowcharts and LaTeX are drawn by a native approximation, not by
  Mermaid or KaTeX, so complex diagrams and rare commands can look different.
- **Other:** printing is replaced by **Export Book**. Library paths are typed rather than picked in
  a file browser, and the settings sliders are set by clicking.
- **Linux and Windows:** attached images decode in Blood (PNG, JPEG, GIF, WebP, BMP, QOI), so HEIC and TIFF
  show as file links and photos ignore their EXIF rotation. On Linux the window does not
  redraw while the file chooser is open.

## Layout

| Path | What it is |
| --- | --- |
| `src/main.blood` | Entry point: opens the library and runs the window |
| `src/app.blood` | UI state, messages and the line editor |
| `src/draw.blood`, `src/editor.blood`, `src/views.blood`, `src/prose.blood` | Drawing: sidebar and page list, editor and preview, other views and modals, Markdown/code/math/diagram rendering |
| `src/look.blood` | Palettes, fonts and shared styles |
| `src/store.blood`, `src/seed.blood`, `src/model.blood` | Library schema, queries and starter content |
| `src/sql.blood`, `native/sheaf_sqlite.c` | Thin FFI binding to the system SQLite |
| `src/attach.blood`, `src/native.blood`, `native/sheaf_mac.m`, `native/sheaf_win.c` | Attachments and the clipboard: the open panel, pasteboard and image decoding (AppKit/ImageIO on macOS; the open dialog and clipboard on Windows) |
| `src/linux.blood` | The Linux side: file chooser, clipboard files and images, image decoding (`pkg/image`), fonts and icons |
| `src/tasks.blood` | PlainTasks parsing, toggling, archiving, dates and completion |
| `src/export.blood`, `src/quiver.blood`, `src/render.blood` | Export, Quiver import, Markdown parsing for the preview |
| `src/config.blood` | Settings file |

## Testing

```bash
blood test     # unit tests plus headless UI tests driving the real draw/update loop
blood lint
```
