import React, { useMemo, useState } from 'react';
import katex from 'katex';
import { Check, ChevronDown, ChevronRight, Copy, Plus, XCircle } from 'lucide-react';
import {
  expandDatesInText,
  filterTodoLinesByTags,
  getTodoDocumentStats,
  isArchiveSeparator,
  parseTodoDocument,
  toggleTaskCancelled,
  toggleTaskDone,
} from '../../shared/plaintasks';
import type { Cell, CodeTheme, PageDetail } from '../../shared/types';
import { resolveLanguageOption } from '../utils/codemirrorThemes';
import { renderMarkdownToSafeHtml, sanitizeRichHtml } from '../utils/markdown';
import { CodeMirrorBox } from './cells/CodeMirrorBox';
import { MermaidSvg } from './cells/DiagramCell';
import { renderPlainTaskRichText } from './cells/TodoCell';

interface PagePreviewProps {
  page: PageDetail;
  codeTheme: CodeTheme;
  isDark: boolean;
  autoTimestamp: boolean;
  hideHeader?: boolean;
  singleCellIndex?: number;
  onUpdateCellContent?: (cellId: string, nextContent: string) => void;
  onUpdateCellMeta?: (cellId: string, nextMeta: Record<string, unknown>) => void;
  onNavigatePage?: (pageIdOrTitle: string, byTitle?: boolean) => void;
}

const PreviewCodeCell: React.FC<{
  content: string;
  language: string;
  codeTheme: CodeTheme;
}> = ({ content, language, codeTheme }) => {
  const [copied, setCopied] = useState(false);
  const langOpt = resolveLanguageOption(language || 'plaintext');

  return (
    <div
      style={{
        marginBottom: 9,
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '4px 10px',
          background: 'var(--bg-cell-header)',
          borderBottom: '1px solid var(--border)',
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--text-muted)',
          letterSpacing: '0.03em',
        }}
      >
        <span>{langOpt.label}</span>
        <button
          type="button"
          className="icon-btn no-print"
          style={{ padding: '2px 6px', fontSize: 11 }}
          onClick={async () => {
            await navigator.clipboard.writeText(content);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1400);
          }}
          title="Copy code"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <CodeMirrorBox
        value={content}
        language={language || 'plaintext'}
        theme={codeTheme}
        showLineNumbers
        readOnly
      />
    </div>
  );
};

const PreviewTodoCell: React.FC<{
  cell: Cell;
  autoTimestamp: boolean;
  onUpdateContent?: (nextContent: string) => void;
  onUpdateMeta?: (nextMeta: Record<string, unknown>) => void;
}> = ({ cell, autoTimestamp, onUpdateContent, onUpdateMeta }) => {
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [quickTask, setQuickTask] = useState('');

  const parsedLines = useMemo(() => parseTodoDocument(cell.content), [cell.content]);
  const stats = useMemo(() => getTodoDocumentStats(cell.content), [cell.content]);
  const tagMask = useMemo(
    () => filterTodoLinesByTags(parsedLines, activeTags),
    [parsedLines, activeTags]
  );

  const collapsedProjects = useMemo(() => {
    const raw = cell.meta?.collapsedProjects;
    return new Set<number>(Array.isArray(raw) ? (raw as number[]) : []);
  }, [cell.meta]);

  const projectByLine = useMemo(() => {
    const map = new Map<number, (typeof stats.projects)[number]>();
    for (const p of stats.projects) map.set(p.lineIndex, p);
    return map;
  }, [stats.projects]);

  const hiddenByCollapse = useMemo(() => {
    const hidden = new Set<number>();
    for (const proj of stats.projects) {
      if (collapsedProjects.has(proj.lineIndex)) {
        for (let k = proj.lineIndex + 1; k <= proj.endLineIndex; k++) {
          hidden.add(k);
        }
      }
    }
    return hidden;
  }, [stats.projects, collapsedProjects]);

  const toggleProjectCollapse = (lineIndex: number) => {
    const next = new Set(collapsedProjects);
    if (next.has(lineIndex)) next.delete(lineIndex);
    else next.add(lineIndex);
    onUpdateMeta?.({ ...cell.meta, collapsedProjects: Array.from(next) });
  };

  const toggleTagFilter = (tagName: string) => {
    setActiveTags((prev) =>
      prev.includes(tagName) ? prev.filter((t) => t !== tagName) : [...prev, tagName]
    );
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTask.trim();
    if (!trimmed || !onUpdateContent) return;
    const expanded = expandDatesInText(trimmed);
    const lines = cell.content.split('\n');
    const archiveIdx = lines.findIndex(
      (l) => /^Archive:\s*$/i.test(l.trim()) || isArchiveSeparator(l)
    );
    const taskLine = `  ☐ ${expanded}`;
    if (archiveIdx > 0) {
      lines.splice(archiveIdx, 0, taskLine);
    } else if (cell.content.trim() === '') {
      lines[0] = `☐ ${expanded}`;
    } else {
      lines.push(taskLine);
    }
    onUpdateContent(lines.join('\n'));
    setQuickTask('');
  };

  const activeTaskCount = stats.pending + stats.done;
  const pct = activeTaskCount > 0 ? Math.round((stats.done / activeTaskCount) * 100) : 0;

  return (
    <div
      style={{
        margin: '9px 0',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        background: 'var(--bg-list)',
        overflow: 'hidden',
      }}
    >
      {/* Progress & Stats Bar */}
      <div className="todo-cell-toolbar">
        <div className="todo-stats-bar">
          <div className="todo-progress-track" title={`${pct}% completed`}>
            <div className="todo-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
            {stats.done}/{activeTaskCount} done
          </span>
          {stats.overdue > 0 && (
            <span className="pt-tag pt-tag-overdue">{stats.overdue} overdue</span>
          )}
          {stats.today > 0 && (
            <span className="pt-tag pt-tag-today">{stats.today} today</span>
          )}
        </div>
      </div>

      {/* @tag Filter Bar */}
      {stats.tags.length > 0 && (
        <div className="todo-tag-bar no-print">
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Filter:</span>
          {stats.tags.slice(0, 14).map((t) => {
            const selected = activeTags.includes(t.name);
            return (
              <button
                key={t.name}
                type="button"
                className={`todo-tag-filter ${selected ? 'active' : ''}`}
                onClick={() => toggleTagFilter(t.name)}
              >
                @{t.name} ({t.count})
              </button>
            );
          })}
          {activeTags.length > 0 && (
            <button
              type="button"
              className="icon-btn"
              style={{ fontSize: 11, padding: '1px 6px' }}
              onClick={() => setActiveTags([])}
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* Interactive Checklist */}
      <div className="todo-interactive-list">
        {parsedLines.map((line) => {
          if (hiddenByCollapse.has(line.lineIndex)) return null;
          if (!tagMask[line.lineIndex]) return null;
          if (line.kind === 'blank') return <div key={line.lineIndex} style={{ height: 6 }} />;

          if (line.kind === 'project' || line.kind === 'archive_header') {
            const pStat = projectByLine.get(line.lineIndex);
            const isCollapsed = collapsedProjects.has(line.lineIndex);
            return (
              <div
                key={line.lineIndex}
                className="todo-project-row"
                style={{ paddingLeft: line.indent * 10 }}
                onClick={() => toggleProjectCollapse(line.lineIndex)}
              >
                {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                <span style={{ color: line.kind === 'archive_header' ? 'var(--text-muted)' : undefined }}>
                  {line.text}:
                </span>
                {pStat && pStat.total > 0 && (
                  <span className="todo-project-stat">
                    {pStat.done}/{pStat.total - pStat.cancelled}
                  </span>
                )}
              </div>
            );
          }

          if (line.kind === 'task') {
            const sym = line.status === 'done' ? '✔' : line.status === 'cancelled' ? '✘' : '☐';
            return (
              <div
                key={line.lineIndex}
                className="todo-row"
                style={{ paddingLeft: line.indent * 10 + 4 }}
              >
                <button
                  type="button"
                  className={`todo-check-btn ${line.status}`}
                  onClick={(e) => {
                    if (!onUpdateContent) return;
                    if (e.shiftKey) {
                      onUpdateContent(
                        toggleTaskCancelled(cell.content, line.lineIndex, { autoTimestamp })
                      );
                    } else {
                      onUpdateContent(
                        toggleTaskDone(cell.content, line.lineIndex, { autoTimestamp })
                      );
                    }
                  }}
                  title="Click to toggle done · Shift+Click to cancel"
                >
                  {sym}
                </button>
                <div className={`todo-task-text ${line.status}`}>
                  {renderPlainTaskRichText(line.text, line, toggleTagFilter)}
                </div>
                {onUpdateContent && (
                  <button
                    type="button"
                    className="icon-btn no-print"
                    style={{ padding: '1px 3px', opacity: 0.55 }}
                    title="Toggle cancelled (✘)"
                    onClick={() =>
                      onUpdateContent(
                        toggleTaskCancelled(cell.content, line.lineIndex, { autoTimestamp })
                      )
                    }
                  >
                    <XCircle size={12} />
                  </button>
                )}
              </div>
            );
          }

          if (isArchiveSeparator(line.raw)) {
            return (
              <hr
                key={line.lineIndex}
                style={{
                  border: 'none',
                  borderTop: '1px dashed var(--border-strong)',
                  margin: '8px 0',
                }}
              />
            );
          }

          return (
            <div
              key={line.lineIndex}
              style={{
                paddingLeft: line.indent * 10 + 24,
                color: 'var(--text-muted)',
                fontStyle: 'italic',
                fontSize: '0.92em',
              }}
            >
              {renderPlainTaskRichText(line.text, line, toggleTagFilter)}
            </div>
          );
        })}

        {onUpdateContent && (
          <form
            onSubmit={handleQuickAdd}
            className="no-print"
            style={{
              display: 'flex',
              gap: 6,
              marginTop: 8,
              paddingTop: 6,
              borderTop: '1px dashed var(--border)',
            }}
          >
            <input
              type="text"
              className="text-input"
              style={{ fontSize: 12, padding: '4px 8px', fontFamily: 'var(--font-mono)' }}
              placeholder="Quick add task... e.g. Ship v1.0 @high @due(+3)"
              value={quickTask}
              onChange={(e) => setQuickTask(e.target.value)}
            />
            <button type="submit" className="btn btn-sm">
              <Plus size={12} /> Add
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export const PagePreview: React.FC<PagePreviewProps> = ({
  page,
  codeTheme,
  isDark,
  autoTimestamp,
  hideHeader = false,
  singleCellIndex,
  onUpdateCellContent,
  onUpdateCellMeta,
  onNavigatePage,
}) => {
  const handleLinkClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest('a');
    if (!anchor) return;
    const targetTitle = anchor.getAttribute('data-sheaf-title');
    const targetId = anchor.getAttribute('data-sheaf-page-id');
    const href = anchor.getAttribute('href') || '';
    if (targetId) {
      e.preventDefault();
      onNavigatePage?.(targetId, false);
    } else if (targetTitle) {
      e.preventDefault();
      onNavigatePage?.(targetTitle, true);
    } else if (href.startsWith('sheaf://page/')) {
      e.preventDefault();
      onNavigatePage?.(href.replace('sheaf://page/', ''), false);
    } else if (href.startsWith('sheaf://title/')) {
      e.preventDefault();
      onNavigatePage?.(decodeURIComponent(href.replace('sheaf://title/', '')), true);
    }
  };

  const renderCell = (cell: Cell) => {
    switch (cell.type) {
      case 'text':
        return (
          <div
            key={cell.id}
            className="preview-cell"
            style={{ marginBottom: 9 }}
            onClick={handleLinkClick}
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(cell.content) }}
          />
        );

      case 'markdown':
        return (
          <div
            key={cell.id}
            className="preview-cell"
            style={{ marginBottom: 9 }}
            onClick={handleLinkClick}
            dangerouslySetInnerHTML={{ __html: renderMarkdownToSafeHtml(cell.content) }}
          />
        );

      case 'code':
        return (
          <PreviewCodeCell
            key={cell.id}
            content={cell.content}
            language={cell.language}
            codeTheme={codeTheme}
          />
        );

      case 'latex': {
        let html = '';
        try {
          html = katex.renderToString(cell.content.trim(), {
            displayMode: true,
            throwOnError: false,
            strict: false,
          });
        } catch {
          html = cell.content;
        }
        return (
          <div
            key={cell.id}
            style={{ margin: '9px 0', textAlign: 'center', overflowX: 'auto' }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }

      case 'diagram':
        return (
          <div
            key={cell.id}
            style={{
              margin: '9px 0',
              padding: 14,
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <MermaidSvg code={cell.content} isDark={isDark} />
          </div>
        );

      case 'todo':
        return (
          <PreviewTodoCell
            key={cell.id}
            cell={cell}
            autoTimestamp={autoTimestamp}
            onUpdateContent={
              onUpdateCellContent
                ? (next) => onUpdateCellContent(cell.id, next)
                : undefined
            }
            onUpdateMeta={
              onUpdateCellMeta ? (meta) => onUpdateCellMeta(cell.id, meta) : undefined
            }
          />
        );
    }
  };

  const cellsToRender =
    singleCellIndex !== undefined
      ? page.cells.slice(singleCellIndex, singleCellIndex + 1)
      : page.cells;

  return (
    <div className="rendered-prose">
      {!hideHeader && (
        <div
          style={{
            borderBottom: '1px solid var(--border)',
            paddingBottom: 14,
            marginBottom: 22,
          }}
        >
          <h1 style={{ margin: '0 0 6px' }}>{page.title || 'Untitled Page'}</h1>
          <div
            style={{
              fontSize: 12.5,
              color: 'var(--text-muted)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span>Book: {page.bookName}</span>
            <span>·</span>
            <span>Updated {new Date(page.updatedAt).toLocaleString()}</span>
          </div>
          {page.tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {page.tags.map((tag) => (
                <span key={tag} className="tag-pill">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {cellsToRender.map(renderCell)}
    </div>
  );
};
