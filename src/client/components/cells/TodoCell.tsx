import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  applyPlainTasksTabCompletion,
  archiveCompletedTasks,
  createNewTaskAtLine,
  expandDatesInText,
  getLeadingWhitespace,
  isProjectLine,
  parseTodoDocument,
  toggleTaskCancelled,
  toggleTaskDone,
} from '../../../shared/plaintasks';
import type { ParsedTodoLine } from '../../../shared/types';

interface TodoCellProps {
  value: string;
  autoTimestamp: boolean;
  onChange: (value: string) => void;
  onNotify?: (msg: string) => void;
  onNavigateEdge?: (direction: 'up' | 'down') => void;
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
      } else if (tagName === 'done' || tagName === 'lasted') cls += ' pt-tag-done';
      else if (tagName === 'cancelled' || tagName === 'wasted') cls += ' pt-tag-cancelled';
      else if (tagName === 'started' || tagName === 'toggle' || tagName === 'created' || tagName === 'est') {
        cls += ' pt-tag-meta';
      } else if (tagName === 'project') cls += ' pt-tag-project';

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
  autoTimestamp,
  onChange,
  onNotify,
  onNavigateEdge,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const parsedLines = useMemo(() => parseTodoDocument(value), [value]);

  const syncHeight = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
  };

  useLayoutEffect(() => {
    syncHeight();
  }, [value]);

  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncHeight());
    ro.observe(ta);
    return () => ro.disconnect();
  }, []);

  const handleArchive = () => {
    const res = archiveCompletedTasks(value);
    if (res.archivedCount > 0) {
      onChange(res.content);
      onNotify?.(`Archived ${res.archivedCount} task${res.archivedCount === 1 ? '' : 's'} to Archive:`);
    } else {
      onNotify?.('No completed or cancelled tasks to archive');
    }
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

    // Cross-cell navigation at position 0 (ArrowUp) and max position (ArrowDown)
    if (!mod && !e.altKey && !e.shiftKey && pos === selEnd) {
      if (e.key === 'ArrowUp' && pos === 0 && onNavigateEdge) {
        e.preventDefault();
        onNavigateEdge('up');
        return;
      }
      if (e.key === 'ArrowDown' && pos === value.length && onNavigateEdge) {
        e.preventDefault();
        onNavigateEdge('down');
        return;
      }
    }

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

    // PlainTasks Tab completions (t, c, h, l, d, s, cr, tg, est, --) + fallback indent
    if (e.key === 'Tab' && !e.shiftKey && pos === selEnd) {
      e.preventDefault();
      const completed = applyPlainTasksTabCompletion(value, pos);
      if (completed) {
        onChange(completed.content);
        window.requestAnimationFrame(() => {
          ta.focus();
          ta.setSelectionRange(completed.caret, completed.caret);
        });
        return;
      }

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

    // Plain Enter: preserve current indent (and indent under Project: headers) + auto-expand relative dates
    if (e.key === 'Enter' && !mod && !e.shiftKey) {
      e.preventDefault();
      const lines = value.split('\n');
      const curLine = lines[lineIdx] ?? '';
      const baseIndent = getLeadingWhitespace(curLine);

      // Compute caret offset within the current line
      const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
      const lineEndIdx = value.indexOf('\n', pos);
      const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
      const atEndOfLine = selEnd === lineEnd;

      const nextIndent =
        atEndOfLine && isProjectLine(curLine) ? `${baseIndent}  ` : baseIndent;

      const beforeRaw = value.slice(0, pos);
      const afterRaw = value.slice(selEnd);
      const beforeExpanded = expandDatesInText(beforeRaw);
      // If splitting inside leading whitespace, don't duplicate spaces
      const trimmedAfter = pos < lineStart + baseIndent.length ? afterRaw.trimStart() : afterRaw;
      const next = `${beforeExpanded}\n${nextIndent}${trimmedAfter}`;
      const nextCaret = beforeExpanded.length + 1 + nextIndent.length;

      onChange(next);
      window.requestAnimationFrame(() => {
        ta.focus();
        ta.setSelectionRange(nextCaret, nextCaret);
      });
    }
  };

  return (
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
      rows={1}
    />
  );
};
