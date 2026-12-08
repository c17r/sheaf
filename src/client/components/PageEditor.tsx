import React, { useRef, useState } from 'react';
import {
  CheckSquare,
  Code2,
  Columns,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCode,
  FileText,
  GitBranch,
  Link2,
  MoreHorizontal,
  PanelLeft,
  Presentation,
  Printer,
  RotateCcw,
  Sigma,
  Star,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { SAMPLE_TODO_TEMPLATE } from '../../shared/plaintasks';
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
import { LanguagePicker } from './cells/LanguagePicker';
import { CellWrapper } from './cells/CellWrapper';
import { CodeCell } from './cells/CodeCell';
import { DiagramCell, DIAGRAM_TEMPLATES } from './cells/DiagramCell';
import { LatexCell } from './cells/LatexCell';
import { MarkdownCell } from './cells/MarkdownCell';
import { RichTextCell } from './cells/RichTextCell';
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
  onDuplicatePage: () => void;
  onTrashPage: () => void;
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
  onDuplicatePage,
  onTrashPage,
  onRestorePage,
  onDeletePagePermanently,
  onNavigatePage,
  onNotify,
}) => {
  const [tagDraft, setTagDraft] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const dragIdxRef = useRef<number | null>(null);
  const editorBodyRef = useRef<HTMLDivElement | null>(null);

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
    // Ensure preview is visible for @media print
    if (viewMode === 'editor') {
      onChangeViewMode('preview');
      window.setTimeout(() => window.print(), 250);
    } else {
      window.print();
    }
  };

  const renderCellBody = (cell: Cell) => {
    switch (cell.type) {
      case 'text':
        return (
          <RichTextCell
            pageId={page.id}
            value={cell.content}
            onChange={(html) => onUpdateCell(cell.id, { content: html })}
            onNotify={onNotify}
          />
        );
      case 'code':
        return (
          <CodeCell
            value={cell.content}
            language={cell.language}
            codeTheme={codeTheme}
            onChange={(content) => onUpdateCell(cell.id, { content })}
          />
        );
      case 'markdown':
        return (
          <MarkdownCell
            pageId={page.id}
            value={cell.content}
            codeTheme={codeTheme}
            allPages={allPages}
            onChange={(content) => onUpdateCell(cell.id, { content })}
            onNavigatePage={onNavigatePage}
            onNotify={onNotify}
          />
        );
      case 'latex':
        return (
          <LatexCell
            value={cell.content}
            codeTheme={codeTheme}
            onChange={(content) => onUpdateCell(cell.id, { content })}
          />
        );
      case 'diagram':
        return (
          <DiagramCell
            value={cell.content}
            codeTheme={codeTheme}
            isDark={isDark}
            onChange={(content) => onUpdateCell(cell.id, { content })}
          />
        );
      case 'todo':
        return (
          <TodoCell
            value={cell.content}
            meta={cell.meta}
            autoTimestamp={autoTimestamp}
            onChange={(content) => onUpdateCell(cell.id, { content })}
            onChangeMeta={(meta) => onUpdateCell(cell.id, { meta })}
            onNotify={onNotify}
          />
        );
    }
  };

  const renderCellHeaderExtra = (cell: Cell) => {
    if (cell.type === 'code') {
      return (
        <>
          <LanguagePicker
            value={cell.language || 'javascript'}
            onChange={(lang) => onUpdateCell(cell.id, { language: lang })}
          />
          <button
            type="button"
            className="icon-btn"
            style={{ padding: '2px 5px' }}
            title="Copy code"
            onClick={async () => {
              await navigator.clipboard.writeText(cell.content);
              onNotify('Code copied');
            }}
          >
            <Copy size={12} />
          </button>
        </>
      );
    }
    return null;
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
              onClick={() => {
                setExportMenuOpen((v) => !v);
                setMoreMenuOpen(false);
              }}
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

          {/* More Actions Dropdown */}
          <div className="dropdown-wrap">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setMoreMenuOpen((v) => !v);
                setExportMenuOpen(false);
              }}
              title="More page actions"
            >
              <MoreHorizontal size={15} />
            </button>
            {moreMenuOpen && (
              <div className="dropdown-menu">
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onDuplicatePage();
                  }}
                >
                  <Copy size={14} /> Duplicate Page
                </button>
                <div className="dropdown-divider" />
                {page.isTrashed ? (
                  <>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onRestorePage();
                      }}
                    >
                      <RotateCcw size={14} /> Restore Page
                    </button>
                    <button
                      type="button"
                      className="dropdown-item danger"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        if (window.confirm('Permanently delete this page?')) {
                          onDeletePagePermanently();
                        }
                      }}
                    >
                      <Trash2 size={14} /> Delete Permanently
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="dropdown-item danger"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onTrashPage();
                    }}
                  >
                    <Trash2 size={14} /> Move to Trash
                  </button>
                )}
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
            {/* Page Header: Title & Tags */}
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

            {/* Modular Cells Stack */}
            <div className="cells-stack">
              {page.cells.map((cell, idx) => (
                <CellWrapper
                  key={cell.id}
                  cell={cell}
                  index={idx}
                  total={page.cells.length}
                  headerExtra={renderCellHeaderExtra(cell)}
                  onChangeType={(nextType) => onUpdateCell(cell.id, { type: nextType })}
                  onMoveUp={() => moveCell(idx, idx - 1)}
                  onMoveDown={() => moveCell(idx, idx + 1)}
                  onDuplicate={() =>
                    onAddCell(cell.type, idx + 1, cell.content, cell.language)
                  }
                  onInsertBelow={() => onAddCell('markdown', idx + 1)}
                  onDelete={() => onDeleteCell(cell.id)}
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
                  {renderCellBody(cell)}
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
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAddCell('todo', undefined, SAMPLE_TODO_TEMPLATE)}
              >
                <CheckSquare size={13} /> To Do
              </button>
              <button type="button" className="btn btn-sm" onClick={() => onAddCell('text')}>
                <Type size={13} /> Rich Text
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAddCell('latex', undefined, 'E = mc^2')}
              >
                <Sigma size={13} /> LaTeX
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAddCell('diagram', undefined, DIAGRAM_TEMPLATES[0].code, 'mermaid')}
              >
                <GitBranch size={13} /> Diagram
              </button>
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
              onNavigatePage={onNavigatePage}
            />
          </div>
        )}
      </div>
    </main>
  );
};
