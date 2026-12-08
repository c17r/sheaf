import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code2,
  ExternalLink,
  HelpCircle,
  ListChecks,
  Plus,
  XCircle,
} from 'lucide-react';
import {
  archiveCompletedTasks,
  createNewTaskAtLine,
  expandDatesInText,
  filterTodoLinesByTags,
  getTodoDocumentStats,
  isArchiveSeparator,
  parseTodoDocument,
  toggleTaskCancelled,
  toggleTaskDone,
} from '../../../shared/plaintasks';
import type { ParsedTodoLine } from '../../../shared/types';

interface TodoCellProps {
  value: string;
  meta: Record<string, unknown>;
  autoTimestamp: boolean;
  onChange: (value: string) => void;
  onChangeMeta?: (meta: Record<string, unknown>) => void;
  onNotify?: (msg: string) => void;
}

const TOKEN_RE = /(@[a-zA-Z0-9_-]+(?:\([^)]*\))?|https?:\/\/[^\s)>"']+)/g;

export function renderPlainTaskRichText(
  text: string,
  line: ParsedTodoLine,
  onClickTag?: (tagName: string) => void
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('http://') || token.startsWith('https://')) {
      nodes.push(
        <a
          key={`u-${match.index}`}
          href={token}
          target="_blank"
          rel="noreferrer"
          style={{ color: 'var(--accent)', textDecoration: 'underline' }}
          onClick={(e) => e.stopPropagation()}
        >
          {token}
          <ExternalLink size={10} style={{ marginLeft: 2, verticalAlign: 'middle' }} />
        </a>
      );
    } else if (token.startsWith('@')) {
      const nameMatch = token.match(/^@([a-zA-Z0-9_-]+)/);
      const tagName = (nameMatch?.[1] ?? '').toLowerCase();
      let cls = 'pt-tag';
      if (tagName === 'critical') cls += ' pt-tag-critical';
      else if (tagName === 'high') cls += ' pt-tag-high';
      else if (tagName === 'low') cls += ' pt-tag-low';
      else if (tagName === 'today') cls += ' pt-tag-today';
      else if (tagName === 'due') {
        cls += line.isOverdue ? ' pt-tag-overdue' : ' pt-tag-due';
      } else if (tagName === 'done') cls += ' pt-tag-done';
      else if (tagName === 'cancelled') cls += ' pt-tag-cancelled';
      else if (tagName === 'project') cls += ' pt-tag-project';

      nodes.push(
        <span
          key={`t-${match.index}`}
          className={cls}
          title={`Filter by @${tagName}`}
          onClick={(e) => {
            e.stopPropagation();
            onClickTag?.(tagName);
          }}
        >
          {token}
        </span>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function getLineIndexAtPos(text: string, pos: number): number {
  let line = 0;
  for (let i = 0; i < pos && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

function getPosAtLineCol(text: string, lineIndex: number, col: number): number {
  const lines = text.split('\n');
  let pos = 0;
  for (let i = 0; i < lineIndex && i < lines.length; i++) {
    pos += lines[i].length + 1;
  }
  const targetLen = lines[lineIndex]?.length ?? 0;
  return pos + Math.min(col, targetLen);
}

export const TodoCell: React.FC<TodoCellProps> = ({
  value,
  meta,
  autoTimestamp,
  onChange,
  onChangeMeta,
  onNotify,
}) => {
  const [mode, setMode] = useState<'interactive' | 'editor' | 'both'>('both');
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [quickTask, setQuickTask] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const collapsedProjects = useMemo(() => {
    const raw = meta?.collapsedProjects;
    return new Set<number>(Array.isArray(raw) ? (raw as number[]) : []);
  }, [meta]);

  const parsedLines = useMemo(() => parseTodoDocument(value), [value]);
  const stats = useMemo(() => getTodoDocumentStats(value), [value]);
  const tagMask = useMemo(
    () => filterTodoLinesByTags(parsedLines, activeTags),
    [parsedLines, activeTags]
  );

  const projectByLine = useMemo(() => {
    const map = new Map<number, (typeof stats.projects)[number]>();
    for (const p of stats.projects) {
      map.set(p.lineIndex, p);
    }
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
    onChangeMeta?.({
      ...meta,
      collapsedProjects: Array.from(next),
    });
  };

  const toggleTagFilter = (tagName: string) => {
    setActiveTags((prev) =>
      prev.includes(tagName) ? prev.filter((t) => t !== tagName) : [...prev, tagName]
    );
  };

  const handleToggleDone = (lineIndex: number) => {
    onChange(toggleTaskDone(value, lineIndex, { autoTimestamp }));
  };

  const handleToggleCancelled = (lineIndex: number) => {
    onChange(toggleTaskCancelled(value, lineIndex, { autoTimestamp }));
  };

  const handleArchive = () => {
    const res = archiveCompletedTasks(value);
    if (res.archivedCount > 0) {
      onChange(res.content);
      onNotify?.(`Archived ${res.archivedCount} task${res.archivedCount === 1 ? '' : 's'} to Archive:`);
    } else {
      onNotify?.('No completed or cancelled tasks to archive');
    }
  };

  const handleExpandDates = () => {
    const expanded = expandDatesInText(value);
    if (expanded !== value) {
      onChange(expanded);
      onNotify?.('Expanded relative dates');
    }
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTask.trim();
    if (!trimmed) return;
    const expanded = expandDatesInText(trimmed);
    const lines = value.split('\n');
    const archiveIdx = lines.findIndex((l) => /^Archive:\s*$/i.test(l.trim()) || isArchiveSeparator(l));
    const taskLine = `  ☐ ${expanded}`;
    if (archiveIdx > 0) {
      lines.splice(archiveIdx, 0, taskLine);
    } else if (value.trim() === '') {
      lines[0] = `☐ ${expanded}`;
    } else {
      lines.push(taskLine);
    }
    onChange(lines.join('\n'));
    setQuickTask('');
  };

  const setCursorAfterUpdate = (nextText: string, lineIndex: number, col: number) => {
    window.requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      const pos = getPosAtLineCol(nextText, lineIndex, col);
      ta.focus();
      ta.setSelectionRange(pos, pos);
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    const pos = ta.selectionStart;
    const selEnd = ta.selectionEnd;
    const lineIdx = getLineIndexAtPos(value, pos);
    const mod = e.metaKey || e.ctrlKey;

    // ⌘/Ctrl + Enter OR ⌘/Ctrl + I -> New task / convert line to task
    if (mod && (e.key === 'Enter' || e.key.toLowerCase() === 'i') && !e.shiftKey) {
      e.preventDefault();
      const expandedBefore = expandDatesInText(value);
      const res = createNewTaskAtLine(expandedBefore, lineIdx);
      onChange(res.content);
      setCursorAfterUpdate(res.content, res.targetLine, res.targetColumn);
      return;
    }

    // ⌘/Ctrl + D -> Toggle task done
    if (mod && e.key.toLowerCase() === 'd' && !e.shiftKey) {
      e.preventDefault();
      const next = toggleTaskDone(value, lineIdx, { autoTimestamp });
      onChange(next);
      setCursorAfterUpdate(next, lineIdx, next.split('\n')[lineIdx]?.length ?? 0);
      return;
    }

    // Alt+C (cross-platform) OR Ctrl+C on macOS with empty selection -> Toggle cancelled
    const isMacCtrlC = e.ctrlKey && !e.metaKey && pos === selEnd && e.key.toLowerCase() === 'c';
    const isAltC = e.altKey && !mod && e.key.toLowerCase() === 'c';
    if (isAltC || isMacCtrlC) {
      e.preventDefault();
      const next = toggleTaskCancelled(value, lineIdx, { autoTimestamp });
      onChange(next);
      setCursorAfterUpdate(next, lineIdx, next.split('\n')[lineIdx]?.length ?? 0);
      return;
    }

    // ⌘/Ctrl + Shift + A -> Archive done & cancelled tasks
    if (mod && e.shiftKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      handleArchive();
      return;
    }

    // ⌘/Ctrl + Shift + U -> Open URL on current line
    if (mod && e.shiftKey && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      const line = parsedLines[lineIdx];
      if (line?.urls[0]) {
        window.open(line.urls[0], '_blank', 'noopener,noreferrer');
      } else {
        onNotify?.('No URL found on current line');
      }
      return;
    }

    // `d` + Tab snippet -> inserts `@due()` with cursor inside parentheses!
    if (e.key === 'Tab' && !e.shiftKey && pos === selEnd) {
      const before = value.slice(0, pos);
      const after = value.slice(pos);
      if (/(?:^|\s)d$/.test(before)) {
        e.preventDefault();
        const next = `${before.slice(0, -1)}@due()${after}`;
        onChange(next);
        const caret = pos - 1 + '@due('.length;
        window.requestAnimationFrame(() => {
          ta.focus();
          ta.setSelectionRange(caret, caret);
        });
        return;
      }

      // If cursor is right inside `@due(+3)` or just after, expand date on Tab
      const expanded = expandDatesInText(value);
      if (expanded !== value) {
        e.preventDefault();
        onChange(expanded);
        return;
      }

      // Otherwise indent current line by 2 spaces
      e.preventDefault();
      const lines = value.split('\n');
      lines[lineIdx] = `  ${lines[lineIdx]}`;
      const next = lines.join('\n');
      onChange(next);
      window.requestAnimationFrame(() => {
        ta.setSelectionRange(pos + 2, pos + 2);
      });
      return;
    }

    // Shift+Tab -> outdent current line by up to 2 spaces
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      const lines = value.split('\n');
      const cur = lines[lineIdx];
      const removed = cur.startsWith('  ') ? 2 : cur.startsWith(' ') || cur.startsWith('\t') ? 1 : 0;
      if (removed > 0) {
        lines[lineIdx] = cur.slice(removed);
        onChange(lines.join('\n'));
        window.requestAnimationFrame(() => {
          ta.setSelectionRange(Math.max(0, pos - removed), Math.max(0, pos - removed));
        });
      }
      return;
    }

    // Auto-expand relative dates on plain Enter
    if (e.key === 'Enter' && !mod) {
      const expanded = expandDatesInText(value);
      if (expanded !== value) {
        onChange(expanded);
      }
    }
  };

  const activeTaskCount = stats.pending + stats.done;
  const pct = activeTaskCount > 0 ? Math.round((stats.done / activeTaskCount) * 100) : 0;

  return (
    <div>
      {/* PlainTasks Toolbar & Stats */}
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

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={handleExpandDates}
            title="Expand shorthand dates like @due(+3), @due(+2w), @due(tomorrow)"
          >
            <CalendarClock size={13} />
            <span>Dates</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={handleArchive}
            title="Archive done & cancelled tasks (Cmd/Ctrl+Shift+A)"
          >
            <Archive size={13} />
            <span>Archive</span>
          </button>
          <div className="segmented-control">
            <button
              type="button"
              className={`segmented-btn ${mode === 'interactive' ? 'active' : ''}`}
              onClick={() => setMode('interactive')}
              title="Interactive checklist view"
            >
              <ListChecks size={12} />
            </button>
            <button
              type="button"
              className={`segmented-btn ${mode === 'both' ? 'active' : ''}`}
              onClick={() => setMode('both')}
              title="Split interactive + PlainTasks text"
            >
              <CheckSquare size={12} />
            </button>
            <button
              type="button"
              className={`segmented-btn ${mode === 'editor' ? 'active' : ''}`}
              onClick={() => setMode('editor')}
              title="PlainTasks text editor"
            >
              <Code2 size={12} />
            </button>
          </div>
          <button
            type="button"
            className={`icon-btn ${showHelp ? 'active' : ''}`}
            onClick={() => setShowHelp((v) => !v)}
            title="PlainTasks keyboard shortcuts"
          >
            <HelpCircle size={13} />
          </button>
        </div>
      </div>

      {showHelp && (
        <div
          style={{
            padding: '8px 12px',
            background: 'var(--accent-soft)',
            borderBottom: '1px solid var(--border)',
            fontSize: 11.5,
            color: 'var(--text-secondary)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px 16px',
          }}
        >
          <span><strong>⌘/Ctrl+Enter</strong> or <strong>⌘/Ctrl+I</strong>: New task</span>
          <span><strong>⌘/Ctrl+D</strong>: Toggle done</span>
          <span><strong>Alt+C</strong> / <strong>Ctrl+C</strong>: Cancel task</span>
          <span><strong>⌘/Ctrl+Shift+A</strong>: Archive done</span>
          <span><strong>d + Tab</strong>: Insert <code>@due()</code></span>
          <span><strong>@due(+3 / +2w / 15)</strong>: Auto-expand date</span>
          <span><strong>⌘/Ctrl+Shift+U</strong>: Open URL</span>
        </div>
      )}

      {/* In-cell @tag filter bar */}
      {stats.tags.length > 0 && (
        <div className="todo-tag-bar">
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Filter:</span>
          {stats.tags.slice(0, 14).map((t) => {
            const active = activeTags.includes(t.name);
            return (
              <button
                key={t.name}
                type="button"
                className={`todo-tag-filter ${active ? 'active' : ''}`}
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

      {/* Interactive PlainTasks Checklist View */}
      {(mode === 'interactive' || mode === 'both') && (
        <div
          className="todo-interactive-list"
          style={mode === 'both' ? { borderBottom: '1px solid var(--border)' } : undefined}
        >
          {parsedLines.map((line) => {
            if (hiddenByCollapse.has(line.lineIndex)) return null;
            if (!tagMask[line.lineIndex]) return null;
            if (line.kind === 'blank') {
              return <div key={line.lineIndex} style={{ height: 6 }} />;
            }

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
                      if (e.shiftKey) handleToggleCancelled(line.lineIndex);
                      else handleToggleDone(line.lineIndex);
                    }}
                    title="Click to toggle done · Shift+Click to cancel"
                  >
                    {sym}
                  </button>
                  <div className={`todo-task-text ${line.status}`}>
                    {renderPlainTaskRichText(line.text, line, toggleTagFilter)}
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ padding: '1px 3px', opacity: 0.55 }}
                    title="Toggle cancelled (✘)"
                    onClick={() => handleToggleCancelled(line.lineIndex)}
                  >
                    <XCircle size={12} />
                  </button>
                </div>
              );
            }

            // Note / Separator
            if (isArchiveSeparator(line.raw)) {
              return (
                <hr
                  key={line.lineIndex}
                  style={{ border: 'none', borderTop: '1px dashed var(--border-strong)', margin: '8px 0' }}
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

          {/* Quick inline add task */}
          <form
            onSubmit={handleQuickAdd}
            style={{ display: 'flex', gap: 6, marginTop: 8, paddingTop: 6, borderTop: '1px dashed var(--border)' }}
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
        </div>
      )}

      {/* Raw PlainTasks Editor */}
      {(mode === 'editor' || mode === 'both') && (
        <textarea
          ref={textareaRef}
          className="todo-editor-textarea"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleTextareaKeyDown}
          onBlur={() => {
            const expanded = expandDatesInText(value);
            if (expanded !== value) onChange(expanded);
          }}
          placeholder={`Project:\n  ☐ Write PlainTasks here (⌘/Ctrl+Enter new task, ⌘/Ctrl+D done, Alt+C cancel, ⌘/Ctrl+Shift+A archive)`}
          spellCheck={false}
          rows={Math.max(5, Math.min(20, value.split('\n').length + 1))}
        />
      )}
    </div>
  );
};
