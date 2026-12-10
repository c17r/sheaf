import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorView } from '@codemirror/view';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Bold,
  CalendarClock,
  CheckSquare,
  Code,
  Code2,
  Columns,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileCode,
  FileText,
  GitBranch,
  Heading2,
  HelpCircle,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  Link2,
  List,
  ListOrdered,
  PanelLeft,
  Plus,
  Presentation,
  Printer,
  Quote,
  RotateCcw,
  Sigma,
  Star,
  Strikethrough,
  Table,
  Trash2,
  Type,
  Underline,
  X,
} from 'lucide-react';
import {
  archiveCompletedTasks,
  expandDatesInText,
  getTodoDocumentStats,
} from '../../shared/plaintasks';
import type {
  Book,
  Cell,
  CellType,
  CodeTheme,
  EditorViewMode,
  PageDetail,
  PageSummary,
  TagInfo,
} from '../../shared/types';
import { api } from '../api';
import { CELL_TYPE_LABELS, CellWrapper } from './cells/CellWrapper';
import { CodeCell } from './cells/CodeCell';
import { DiagramCell, DIAGRAM_TEMPLATES } from './cells/DiagramCell';
import { LanguagePicker } from './cells/LanguagePicker';
import { LatexCell } from './cells/LatexCell';
import { MarkdownCell } from './cells/MarkdownCell';
import { RichTextCell, type RichTextCellHandle } from './cells/RichTextCell';
import { TodoCell } from './cells/TodoCell';
import { PagePreview } from './PagePreview';
import { PaneResizer } from './PaneResizer';

interface PageEditorProps {
  page: PageDetail;
  books: Book[];
  allPages: PageSummary[];
  allTags: TagInfo[];
  viewMode: EditorViewMode;
  splitRatio: number;
  codeTheme: CodeTheme;
  isDark: boolean;
  autoTimestamp: boolean;
  showSidebar: boolean;
  onToggleSidebar: () => void;
  onChangeViewMode: (mode: EditorViewMode) => void;
  onChangeSplitRatio: (updater: number | ((prev: number) => number)) => void;
  onOpenPresentation: () => void;
  onUpdatePage: (patch: {
    title?: string;
    bookId?: string;
    isFavorite?: boolean;
    tags?: string[];
  }) => void;
  onAddCell: (type: CellType, insertAt?: number, initialContent?: string, language?: string) => void;
  onUpdateCell: (
    cellId: string,
    patch: { type?: CellType; content?: string; language?: string; meta?: Record<string, unknown> }
  ) => void;
  onDeleteCell: (cellId: string) => void;
  onReorderCells: (cellIds: string[]) => void;
  onRestorePage: () => void;
  onDeletePagePermanently: () => void;
  onNavigatePage: (pageIdOrTitle: string, byTitle?: boolean) => void;
  onNotify: (msg: string) => void;
}

const MIN_EDITOR_PANE_PX = 440;
const MIN_PREVIEW_PANE_PX = 280;

export const PageEditor: React.FC<PageEditorProps> = ({
  page,
  books,
  allPages,
  allTags,
  viewMode,
  splitRatio,
  codeTheme,
  isDark,
  autoTimestamp,
  showSidebar,
  onToggleSidebar,
  onChangeViewMode,
  onChangeSplitRatio,
  onOpenPresentation,
  onUpdatePage,
  onAddCell,
  onUpdateCell,
  onDeleteCell,
  onReorderCells,
  onRestorePage,
  onDeletePagePermanently,
  onNavigatePage,
  onNotify,
}) => {
  const [tagDraft, setTagDraft] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Active cell & per-cell toolbar state lifted into the sticky header
  const [activeCellId, setActiveCellId] = useState<string | null>(page.cells[0]?.id ?? null);
  const [mdInlinePreview, setMdInlinePreview] = useState<Record<string, boolean>>({});
  const [mdLinkPickerOpen, setMdLinkPickerOpen] = useState(false);
  const [todoHelpOpen, setTodoHelpOpen] = useState(false);

  const dragIdxRef = useRef<number | null>(null);
  const editorBodyRef = useRef<HTMLDivElement | null>(null);
  const mdFileInputRef = useRef<HTMLInputElement | null>(null);
  const richTextHandlesRef = useRef<Map<string, RichTextCellHandle>>(new Map());
  const prevCellIdsRef = useRef<string[]>(page.cells.map((c) => c.id));
  const prevPageIdRef = useRef<string>(page.id);

  const focusCell = useCallback((cellId: string, edge: 'start' | 'end' = 'start') => {
    setActiveCellId(cellId);
    setMdLinkPickerOpen(false);
    window.requestAnimationFrame(() => {
      const card = document.querySelector(`[data-cell-id="${cellId}"]`);
      if (!card) return;
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      const cmEl = card.querySelector<HTMLElement>('.cm-editor');
      if (cmEl) {
        const view = EditorView.findFromDOM(cmEl);
        if (view) {
          const pos = edge === 'end' ? view.state.doc.length : 0;
          view.dispatch({ selection: { anchor: pos } });
          view.focus();
          return;
        }
      }

      const ta = card.querySelector<HTMLTextAreaElement>('textarea');
      if (ta) {
        ta.focus();
        const pos = edge === 'end' ? ta.value.length : 0;
        ta.setSelectionRange(pos, pos);
        return;
      }

      const ce = card.querySelector<HTMLElement>('[contenteditable="true"]');
      if (ce) {
        ce.focus();
        const range = document.createRange();
        range.selectNodeContents(ce);
        range.collapse(edge === 'start');
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    });
  }, []);

  const handleNavigateCellEdge = useCallback(
    (index: number, direction: 'up' | 'down') => {
      if (direction === 'up' && index > 0) {
        focusCell(page.cells[index - 1].id, 'end');
      } else if (direction === 'down' && index < page.cells.length - 1) {
        focusCell(page.cells[index + 1].id, 'start');
      }
    },
    [page.cells, focusCell]
  );

  // Sync activeCellId when switching pages, adding a cell, or deleting the active cell
  useEffect(() => {
    const currentIds = page.cells.map((c) => c.id);
    if (prevPageIdRef.current !== page.id) {
      prevPageIdRef.current = page.id;
      prevCellIdsRef.current = currentIds;
      setActiveCellId(currentIds[0] ?? null);
      setMdLinkPickerOpen(false);
      setTodoHelpOpen(false);
      return;
    }

    const prevSet = new Set(prevCellIdsRef.current);
    const newlyAdded = currentIds.find((id) => !prevSet.has(id));
    prevCellIdsRef.current = currentIds;

    if (newlyAdded) {
      focusCell(newlyAdded, 'start');
    } else if (!activeCellId || !currentIds.includes(activeCellId)) {
      setActiveCellId(currentIds[0] ?? null);
    }
  }, [page.id, page.cells, activeCellId, focusCell]);

  const activeCellIndex = useMemo(() => {
    if (!activeCellId) return page.cells.length > 0 ? 0 : -1;
    const idx = page.cells.findIndex((c) => c.id === activeCellId);
    return idx >= 0 ? idx : page.cells.length > 0 ? 0 : -1;
  }, [page.cells, activeCellId]);

  const activeCell: Cell | null = activeCellIndex >= 0 ? page.cells[activeCellIndex] : null;

  const activeTodoStats = useMemo(() => {
    if (!activeCell || activeCell.type !== 'todo') return null;
    return getTodoDocumentStats(activeCell.content);
  }, [activeCell]);

  const commitTag = (raw: string) => {
    const cleaned = raw.trim().replace(/^#/, '');
    if (!cleaned) return;
    if (!page.tags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      onUpdatePage({ tags: [...page.tags, cleaned] });
    }
    setTagDraft('');
  };

  const removeTag = (tagToRemove: string) => {
    onUpdatePage({ tags: page.tags.filter((t) => t !== tagToRemove) });
  };

  const moveCell = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= page.cells.length || fromIdx === toIdx) return;
    const ids = page.cells.map((c) => c.id);
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    onReorderCells(ids);
  };

  const handleCopyInternalLink = async () => {
    const linkText = `[[${page.title}]] (sheaf://page/${page.id})`;
    try {
      await navigator.clipboard.writeText(linkText);
      onNotify('Copied internal page link to clipboard');
    } catch {
      onNotify(`Link: sheaf://page/${page.id}`);
    }
  };

  const handlePrintPdf = () => {
    setExportMenuOpen(false);
    if (viewMode === 'editor') {
      onChangeViewMode('preview');
      window.setTimeout(() => window.print(), 250);
    } else {
      window.print();
    }
  };

  const handleMarkdownAttach = async (cell: Cell, file: File) => {
    try {
      const att = await api.uploadAttachment(file, page.id);
      const mdSnippet = file.type.startsWith('image/')
        ? `\n![${att.filename}](${att.url})\n`
        : `\n[${att.filename}](${att.url})\n`;
      onUpdateCell(cell.id, { content: `${cell.content}${mdSnippet}` });
      onNotify(`Attached "${att.filename}" within Library`);
    } catch (err) {
      onNotify(`Upload failed: ${(err as Error).message}`);
    }
  };

  const renderStickyCellControls = () => {
    if (!activeCell) {
      return (
        <div className="sticky-cell-section">
          <div className="sticky-cell-row sticky-cell-shared">
            <div className="sticky-cell-bar">
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                No cells yet — add a cell below to start writing.
              </span>
            </div>
          </div>
          <div className="sticky-cell-row sticky-cell-specific">
            <div className="sticky-cell-bar" />
          </div>
        </div>
      );
    }

    const richHandle = () => richTextHandlesRef.current.get(activeCell.id);
    const keepSelection = (e: React.MouseEvent) => e.preventDefault();

    const todoActiveCount = activeTodoStats
      ? activeTodoStats.pending + activeTodoStats.done
      : 0;
    const todoPct =
      activeTodoStats && todoActiveCount > 0
        ? Math.round((activeTodoStats.done / todoActiveCount) * 100)
        : 0;

    return (
      <div className="sticky-cell-section">
        {/* Line 1: Shared cell controls (always fixed at top) */}
        <div className="sticky-cell-row sticky-cell-shared">
          <div className="sticky-cell-bar">
            <div className="sticky-cell-left">
              <select
                className="cell-type-select"
                value={activeCell.type}
                onChange={(e) => onUpdateCell(activeCell.id, { type: e.target.value as CellType })}
                aria-label="Active cell type"
              >
                {(Object.keys(CELL_TYPE_LABELS) as CellType[]).map((t) => (
                  <option key={t} value={t}>
                    {CELL_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div className="sticky-cell-right">
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--text-faint)',
                  marginRight: 2,
                  whiteSpace: 'nowrap',
                }}
              >
                {activeCellIndex + 1}/{page.cells.length}
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => moveCell(activeCellIndex, activeCellIndex - 1)}
                disabled={activeCellIndex === 0}
                title="Move cell up"
                style={{ opacity: activeCellIndex === 0 ? 0.35 : 1 }}
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => moveCell(activeCellIndex, activeCellIndex + 1)}
                disabled={activeCellIndex === page.cells.length - 1}
                title="Move cell down"
                style={{ opacity: activeCellIndex === page.cells.length - 1 ? 0.35 : 1 }}
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => onAddCell('markdown', activeCellIndex + 1)}
                title="Insert cell below"
              >
                <Plus size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() =>
                  onAddCell(
                    activeCell.type,
                    activeCellIndex + 1,
                    activeCell.content,
                    activeCell.language
                  )
                }
                title="Duplicate cell"
              >
                <Copy size={13} />
              </button>
              <button
                type="button"
                className="icon-btn danger"
                onClick={() => onDeleteCell(activeCell.id)}
                title="Delete cell"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* Line 2: Cell-type-specific controls (always present on bottom) */}
        <div className="sticky-cell-row sticky-cell-specific">
          <div className="sticky-cell-bar">
            {/* Code cell tools */}
            {activeCell.type === 'code' && (
              <div className="sticky-inline-tools">
                <LanguagePicker
                  value={activeCell.language || 'javascript'}
                  onChange={(lang) => onUpdateCell(activeCell.id, { language: lang })}
                />
                <button
                  type="button"
                  className="icon-btn"
                  title="Copy code"
                  onClick={async () => {
                    await navigator.clipboard.writeText(activeCell.content);
                    onNotify('Code copied');
                  }}
                >
                  <Copy size={13} />
                  <span>Copy</span>
                </button>
              </div>
            )}

            {/* Rich Text formatting tools */}
            {activeCell.type === 'text' && (
              <div className="sticky-inline-tools">
                <button
                  type="button"
                  className="icon-btn"
                  title="Bold"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.exec('bold')}
                >
                  <Bold size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Italic"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.exec('italic')}
                >
                  <Italic size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Underline"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.exec('underline')}
                >
                  <Underline size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Strikethrough"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.exec('strikeThrough')}
                >
                  <Strikethrough size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Heading"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.exec('formatBlock', '<h2>')}
                >
                  <Heading2 size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Bulleted List"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.exec('insertUnorderedList')}
                >
                  <List size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Numbered List"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.exec('insertOrderedList')}
                >
                  <ListOrdered size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Blockquote"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.exec('formatBlock', '<blockquote>')}
                >
                  <Quote size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Inline Code"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.insertInlineCode()}
                >
                  <Code size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Insert Link"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.insertLink()}
                >
                  <LinkIcon size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Insert Table"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.insertTable()}
                >
                  <Table size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Attach image or file (stored within Library)"
                  onMouseDown={keepSelection}
                  onClick={() => richHandle()?.triggerAttach()}
                >
                  <ImageIcon size={13} />
                </button>
              </div>
            )}

            {/* Markdown cell tools */}
            {activeCell.type === 'markdown' && (
              <div className="sticky-inline-tools">
                <button
                  type="button"
                  className="icon-btn"
                  title="Attach image or file (stored within Library)"
                  onClick={() => mdFileInputRef.current?.click()}
                >
                  <ImageIcon size={13} />
                  <span>Attach</span>
                </button>
                <input
                  ref={mdFileInputRef}
                  type="file"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f && activeCell.type === 'markdown') {
                      await handleMarkdownAttach(activeCell, f);
                    }
                    e.target.value = '';
                  }}
                />
                <div className="dropdown-wrap">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Insert internal link to another page"
                    onClick={() => setMdLinkPickerOpen((v) => !v)}
                  >
                    <Link2 size={13} />
                    <span>Link Page</span>
                  </button>
                  {mdLinkPickerOpen && (
                    <div className="dropdown-menu left" style={{ maxHeight: 240, overflowY: 'auto' }}>
                      {allPages
                        .filter((p) => p.id !== page.id)
                        .slice(0, 20)
                        .map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="dropdown-item"
                            onClick={() => {
                              const sep =
                                activeCell.content && !activeCell.content.endsWith(' ') ? ' ' : '';
                              onUpdateCell(activeCell.id, {
                                content: `${activeCell.content}${sep}[[${p.title}]]`,
                              });
                              setMdLinkPickerOpen(false);
                            }}
                          >
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {p.title}
                            </span>
                          </button>
                        ))}
                      {allPages.filter((p) => p.id !== page.id).length === 0 && (
                        <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
                          No other pages yet
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className={`icon-btn ${mdInlinePreview[activeCell.id] ? 'active' : ''}`}
                  onClick={() =>
                    setMdInlinePreview((prev) => ({
                      ...prev,
                      [activeCell.id]: !prev[activeCell.id],
                    }))
                  }
                  title="Toggle inline Markdown preview"
                >
                  {mdInlinePreview[activeCell.id] ? <EyeOff size={13} /> : <Eye size={13} />}
                  <span>{mdInlinePreview[activeCell.id] ? 'Hide Preview' : 'Preview'}</span>
                </button>
              </div>
            )}

            {/* LaTeX cell info */}
            {activeCell.type === 'latex' && (
              <div className="sticky-inline-tools">
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  LaTeX math syntax (rendered with KaTeX in Preview)
                </span>
              </div>
            )}

            {/* Diagram templates */}
            {activeCell.type === 'diagram' && (
              <div className="sticky-inline-tools">
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
                  Templates:
                </span>
                {DIAGRAM_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '2px 7px', fontSize: 11.5 }}
                    onClick={() => onUpdateCell(activeCell.id, { content: tpl.code })}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            )}

            {/* PlainTasks To Do cell tools */}
            {activeCell.type === 'todo' && activeTodoStats && (
              <div className="sticky-inline-tools">
                <div className="todo-stats-bar" style={{ gap: 6 }}>
                  <div className="todo-progress-track" style={{ width: 52 }} title={`${todoPct}% completed`}>
                    <div className="todo-progress-fill" style={{ width: `${todoPct}%` }} />
                  </div>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                    {activeTodoStats.done}/{todoActiveCount}
                  </span>
                  {activeTodoStats.overdue > 0 && (
                    <span className="pt-tag pt-tag-overdue">{activeTodoStats.overdue} overdue</span>
                  )}
                  {activeTodoStats.today > 0 && (
                    <span className="pt-tag pt-tag-today">{activeTodoStats.today} today</span>
                  )}
                </div>

                <button
                  type="button"
                  className="icon-btn"
                  title="Expand shorthand dates like @due(+3), @due(+2w), @due(tomorrow)"
                  onClick={() => {
                    const expanded = expandDatesInText(activeCell.content);
                    if (expanded !== activeCell.content) {
                      onUpdateCell(activeCell.id, { content: expanded });
                      onNotify('Expanded relative dates');
                    }
                  }}
                >
                  <CalendarClock size={13} />
                  <span>Dates</span>
                </button>

                <button
                  type="button"
                  className="icon-btn"
                  title="Archive done & cancelled tasks (Cmd/Ctrl+Shift+A)"
                  onClick={() => {
                    const res = archiveCompletedTasks(activeCell.content);
                    if (res.archivedCount > 0) {
                      onUpdateCell(activeCell.id, { content: res.content });
                      onNotify(
                        `Archived ${res.archivedCount} task${res.archivedCount === 1 ? '' : 's'} to Archive:`
                      );
                    } else {
                      onNotify('No completed or cancelled tasks to archive');
                    }
                  }}
                >
                  <Archive size={13} />
                  <span>Archive</span>
                </button>

                <button
                  type="button"
                  className={`icon-btn ${todoHelpOpen ? 'active' : ''}`}
                  onClick={() => setTodoHelpOpen((v) => !v)}
                  title="PlainTasks keyboard shortcuts"
                >
                  <HelpCircle size={13} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* PlainTasks shortcuts help strip inside sticky header */}
        {activeCell.type === 'todo' && todoHelpOpen && (
          <div
            style={{
              padding: '6px 12px',
              background: 'var(--accent-soft)',
              borderTop: '1px solid var(--border)',
              fontSize: 11.5,
              color: 'var(--text-secondary)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px 14px',
            }}
          >
            <span><strong>⌘/Ctrl+Enter</strong> or <strong>⌘/Ctrl+I</strong>: New task</span>
            <span><strong>⌘/Ctrl+D</strong>: Toggle done</span>
            <span><strong>Alt+C</strong> / <strong>Ctrl+C</strong>: Cancel task</span>
            <span><strong>⌘/Ctrl+Shift+A</strong>: Archive done</span>
            <span><strong>t / c / h / l + Tab</strong>: <code>@today</code> / <code>@critical</code> / <code>@high</code> / <code>@low</code></span>
            <span><strong>d / s / cr / tg / est + Tab</strong>: <code>@due()</code> / <code>@started()</code> / <code>@created()</code> / <code>@toggle()</code> / <code>@est()</code> (Tab again fills timestamp)</span>
            <span><strong>-- + Tab</strong>: Section divider</span>
            <span><strong>⌘/Ctrl+Shift+U</strong>: Open URL</span>
          </div>
        )}
      </div>
    );
  };

  const renderCellBody = (cell: Cell, index: number) => {
    const onNavigateEdge = (direction: 'up' | 'down') => handleNavigateCellEdge(index, direction);

    switch (cell.type) {
      case 'text':
        return (
          <RichTextCell
            ref={(handle) => {
              if (handle) richTextHandlesRef.current.set(cell.id, handle);
              else richTextHandlesRef.current.delete(cell.id);
            }}
            pageId={page.id}
            value={cell.content}
            onChange={(html) => onUpdateCell(cell.id, { content: html })}
            onNotify={onNotify}
            onNavigateEdge={onNavigateEdge}
          />
        );
      case 'code':
        return (
          <CodeCell
            value={cell.content}
            language={cell.language}
            codeTheme={codeTheme}
            onChange={(content) => onUpdateCell(cell.id, { content })}
            onNavigateEdge={onNavigateEdge}
          />
        );
      case 'markdown':
        return (
          <MarkdownCell
            value={cell.content}
            codeTheme={isDark ? 'one-dark' : 'github-light'}
            showPreview={Boolean(mdInlinePreview[cell.id])}
            onChange={(content) => onUpdateCell(cell.id, { content })}
            onNavigatePage={onNavigatePage}
            onNavigateEdge={onNavigateEdge}
          />
        );
      case 'latex':
        return (
          <LatexCell
            value={cell.content}
            codeTheme={isDark ? 'one-dark' : 'github-light'}
            onChange={(content) => onUpdateCell(cell.id, { content })}
            onNavigateEdge={onNavigateEdge}
          />
        );
      case 'diagram':
        return (
          <DiagramCell
            value={cell.content}
            codeTheme={isDark ? 'one-dark' : 'github-light'}
            onChange={(content) => onUpdateCell(cell.id, { content })}
            onNavigateEdge={onNavigateEdge}
          />
        );
      case 'todo':
        return (
          <TodoCell
            value={cell.content}
            autoTimestamp={autoTimestamp}
            onChange={(content) => onUpdateCell(cell.id, { content })}
            onNotify={onNotify}
            onNavigateEdge={onNavigateEdge}
          />
        );
    }
  };

  const suggestedTags = allTags.filter(
    (t) =>
      tagDraft.trim() &&
      t.name.toLowerCase().includes(tagDraft.trim().toLowerCase()) &&
      !page.tags.some((pt) => pt.toLowerCase() === t.name.toLowerCase())
  );

  return (
    <main className="sheaf-workspace">
      {/* Top Toolbar */}
      <div className="editor-toolbar">
        <div className="toolbar-group">
          <button
            type="button"
            className={`icon-btn ${showSidebar ? 'active' : ''}`}
            onClick={onToggleSidebar}
            title="Toggle sidebar & page list (Cmd/Ctrl+\)"
          >
            <PanelLeft size={16} />
          </button>

          <select
            className="book-picker-select"
            value={page.bookId}
            onChange={(e) => onUpdatePage({ bookId: e.target.value })}
            title="Move page to Book"
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="icon-btn"
            onClick={() => onUpdatePage({ isFavorite: !page.isFavorite })}
            title={page.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
          >
            <Star
              size={15}
              fill={page.isFavorite ? '#f59e0b' : 'none'}
              color={page.isFavorite ? '#f59e0b' : 'currentColor'}
            />
          </button>
        </div>

        {/* Classic Quiver View Mode Switcher */}
        <div className="segmented-control">
          <button
            type="button"
            className={`segmented-btn ${viewMode === 'editor' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('editor')}
            title="Editor only"
          >
            <Edit3 size={13} /> Editor
          </button>
          <button
            type="button"
            className={`segmented-btn ${viewMode === 'split' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('split')}
            title="Side-by-side live preview"
          >
            <Columns size={13} /> Split
          </button>
          <button
            type="button"
            className={`segmented-btn ${viewMode === 'preview' ? 'active' : ''}`}
            onClick={() => onChangeViewMode('preview')}
            title="Rendered preview"
          >
            <Eye size={13} /> Preview
          </button>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenPresentation}
            title="Presentation Mode"
          >
            <Presentation size={15} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={handleCopyInternalLink}
            title="Copy internal page link"
          >
            <Link2 size={15} />
          </button>

          {/* Export Dropdown */}
          <div className="dropdown-wrap">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setExportMenuOpen((v) => !v)}
              title="Export Page"
            >
              <Download size={15} />
            </button>
            {exportMenuOpen && (
              <div className="dropdown-menu">
                <a
                  href={`/api/pages/${encodeURIComponent(page.id)}/export?format=markdown`}
                  className="dropdown-item"
                  onClick={() => setExportMenuOpen(false)}
                >
                  <FileText size={14} /> Export Markdown (.md)
                </a>
                <a
                  href={`/api/pages/${encodeURIComponent(page.id)}/export?format=html`}
                  className="dropdown-item"
                  onClick={() => setExportMenuOpen(false)}
                >
                  <FileCode size={14} /> Export Standalone HTML
                </a>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handlePrintPdf}
                >
                  <Printer size={14} /> Print / Save as PDF
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Trashed Banner */}
      {page.isTrashed && (
        <div
          className="no-print"
          style={{
            padding: '8px 18px',
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12.5,
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span>This page is in the Trash.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={onRestorePage}>
              <RotateCcw size={12} /> Restore
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => {
                if (window.confirm('Permanently delete this page?')) {
                  onDeletePagePermanently();
                }
              }}
            >
              Delete Forever
            </button>
          </div>
        </div>
      )}

      {/* Editor + Optional Split/Full Preview */}
      <div ref={editorBodyRef} className={`editor-body ${viewMode}`}>
        {(viewMode === 'editor' || viewMode === 'split') && (
          <div
            className="editor-pane"
            style={
              viewMode === 'split'
                ? { flex: `0 0 ${splitRatio}%` }
                : undefined
            }
          >
            {/* Sticky Page Header: Title, Tags & Active Cell Menu Bar */}
            <div className="editor-sticky-header">
              <div className="page-header-block">
                <input
                  type="text"
                  className="page-title-input"
                  value={page.title}
                  onChange={(e) => onUpdatePage({ title: e.target.value })}
                  placeholder="Page Title"
                />

                <div className="page-tags-row">
                  {page.tags.map((tag) => (
                    <span key={tag} className="tag-pill">
                      #{tag}
                      <button
                        type="button"
                        onClick={() => removeTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}

                  <div className="dropdown-wrap">
                    <input
                      type="text"
                      className="tag-input"
                      placeholder="+ Add tag..."
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          commitTag(tagDraft);
                        } else if (e.key === 'Backspace' && !tagDraft && page.tags.length > 0) {
                          removeTag(page.tags[page.tags.length - 1]);
                        }
                      }}
                      onBlur={() => {
                        if (tagDraft.trim()) commitTag(tagDraft);
                      }}
                    />
                    {suggestedTags.length > 0 && (
                      <div className="dropdown-menu left" style={{ minWidth: 150 }}>
                        {suggestedTags.slice(0, 8).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            className="dropdown-item"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              commitTag(st.name);
                            }}
                          >
                            #{st.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {renderStickyCellControls()}
            </div>

            {/* Scrollable Modular Cells Stack */}
            <div className="editor-cells-scroll">
              <div className="cells-stack">
                {page.cells.map((cell, idx) => (
                  <CellWrapper
                    key={cell.id}
                    cell={cell}
                    index={idx}
                    isActive={activeCell?.id === cell.id}
                    onActivate={() => {
                      if (activeCellId !== cell.id) {
                        setActiveCellId(cell.id);
                        setMdLinkPickerOpen(false);
                      }
                    }}
                    onInsertBelow={() => onAddCell('markdown', idx + 1)}
                    onDragStart={(fromIdx) => {
                      dragIdxRef.current = fromIdx;
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(toIdx) => {
                      if (dragIdxRef.current !== null && dragIdxRef.current !== toIdx) {
                        moveCell(dragIdxRef.current, toIdx);
                      }
                      dragIdxRef.current = null;
                    }}
                  >
                    {renderCellBody(cell, idx)}
                  </CellWrapper>
                ))}
              </div>

              {/* Quick Add Cell Bar */}
              <div className="add-cell-bar">
                <span className="add-cell-label">Add Cell:</span>
                <button type="button" className="btn btn-sm" onClick={() => onAddCell('markdown')}>
                  <FileText size={13} /> Markdown
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onAddCell('code')}>
                  <Code2 size={13} /> Code
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onAddCell('todo')}>
                  <CheckSquare size={13} /> To Do
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onAddCell('text')}>
                  <Type size={13} /> Rich Text
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onAddCell('latex')}>
                  <Sigma size={13} /> LaTeX
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onAddCell('diagram', undefined, '', 'mermaid')}
                >
                  <GitBranch size={13} /> Diagram
                </button>
              </div>
            </div>
          </div>
        )}

        {viewMode === 'split' && (
          <PaneResizer
            label="Resize editor and preview panes"
            onDragDelta={(dx) => {
              const containerWidth = editorBodyRef.current?.clientWidth || 1000;
              const minPct = Math.min(75, Math.max(25, (MIN_EDITOR_PANE_PX / containerWidth) * 100));
              const maxPct = Math.max(minPct, Math.min(80, 100 - (MIN_PREVIEW_PANE_PX / containerWidth) * 100));
              const deltaPct = (dx / containerWidth) * 100;
              onChangeSplitRatio((prev) => Math.max(minPct, Math.min(maxPct, prev + deltaPct)));
            }}
            onReset={() => onChangeSplitRatio(50)}
          />
        )}

        {(viewMode === 'split' || viewMode === 'preview') && (
          <div className="preview-pane">
            <PagePreview
              page={page}
              codeTheme={codeTheme}
              isDark={isDark}
              autoTimestamp={autoTimestamp}
              onUpdateCellContent={(cellId, nextContent) =>
                onUpdateCell(cellId, { content: nextContent })
              }
              onUpdateCellMeta={(cellId, nextMeta) =>
                onUpdateCell(cellId, { meta: nextMeta })
              }
              onNavigatePage={onNavigatePage}
            />
          </div>
        )}
      </div>
    </main>
  );
};
