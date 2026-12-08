import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Search,
  XCircle,
} from 'lucide-react';
import type { Book, LibraryTaskItem } from '../../shared/types';
import { api } from '../api';
import { renderPlainTaskRichText } from './cells/TodoCell';

interface LibraryTasksViewProps {
  books: Book[];
  onOpenPage: (pageId: string) => void;
  onTasksMutated: () => void;
}

export const LibraryTasksView: React.FC<LibraryTasksViewProps> = ({
  books,
  onOpenPage,
  onTasksMutated,
}) => {
  const [tasks, setTasks] = useState<LibraryTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'pending' | 'done' | 'cancelled' | 'all'>('pending');
  const [bookId, setBookId] = useState<string>('');
  const [tag, setTag] = useState<string>('');
  const [priority, setPriority] = useState<'' | 'critical' | 'high' | 'low'>('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [onlyToday, setOnlyToday] = useState(false);
  const [includeArchive, setIncludeArchive] = useState(false);
  const [search, setSearch] = useState('');

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listTasks({
        status,
        bookId: bookId || undefined,
        tag: tag || undefined,
        priority: priority || undefined,
        onlyOverdue,
        onlyToday,
        includeArchive,
        search: search || undefined,
      });
      setTasks(res.tasks);
    } finally {
      setLoading(false);
    }
  }, [status, bookId, tag, priority, onlyOverdue, onlyToday, includeArchive, search]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const allTaskTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of tasks) {
      for (const t of item.tags) {
        if (t.name === 'done' || t.name === 'cancelled' || t.name === 'project') continue;
        counts.set(t.name, (counts.get(t.name) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14);
  }, [tasks]);

  const handleToggle = async (item: LibraryTaskItem, action: 'done' | 'cancelled') => {
    await api.toggleTask(item.cellId, item.lineIndex, action);
    await loadTasks();
    onTasksMutated();
  };

  return (
    <div className="tasks-dashboard">
      <div className="tasks-header">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>Library Tasks</h2>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Aggregated across all PlainTasks To Do cells in this SQLite library · {tasks.length} shown
            </div>
          </div>

          <div className="search-box" style={{ width: 260 }}>
            <Search size={14} />
            <input
              type="text"
              className="search-input"
              placeholder="Filter tasks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="tasks-filter-row">
          <div className="segmented-control">
            {(['pending', 'done', 'cancelled', 'all'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`segmented-btn ${status === st ? 'active' : ''}`}
                onClick={() => setStatus(st)}
              >
                {st === 'pending' ? 'Open' : st === 'done' ? 'Done' : st === 'cancelled' ? 'Cancelled' : 'All'}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`btn btn-sm ${onlyToday ? 'btn-primary' : ''}`}
            onClick={() => setOnlyToday((v) => !v)}
          >
            <Calendar size={13} /> @today
          </button>

          <button
            type="button"
            className={`btn btn-sm ${onlyOverdue ? 'btn-danger' : ''}`}
            onClick={() => setOnlyOverdue((v) => !v)}
          >
            <AlertCircle size={13} /> Overdue
          </button>

          <select
            className="book-picker-select"
            value={bookId}
            onChange={(e) => setBookId(e.target.value)}
          >
            <option value="">All Books</option>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            className="book-picker-select"
            value={priority}
            onChange={(e) => setPriority(e.target.value as '' | 'critical' | 'high' | 'low')}
          >
            <option value="">Any Priority</option>
            <option value="critical">@critical</option>
            <option value="high">@high</option>
            <option value="low">@low</option>
          </select>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={includeArchive}
              onChange={(e) => setIncludeArchive(e.target.checked)}
            />
            Include Archive
          </label>
        </div>

        {(allTaskTags.length > 0 || tag) && (
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Tags:</span>
            {tag && (
              <button
                type="button"
                className="todo-tag-filter active"
                onClick={() => setTag('')}
              >
                @{tag} ×
              </button>
            )}
            {allTaskTags
              .filter(([name]) => name !== tag)
              .map(([name, cnt]) => (
                <button
                  key={name}
                  type="button"
                  className="todo-tag-filter"
                  onClick={() => setTag(name)}
                >
                  @{name} ({cnt})
                </button>
              ))}
          </div>
        )}
      </div>

      <div className="tasks-list">
        {loading && (
          <div style={{ padding: 24, color: 'var(--text-muted)', fontSize: 13 }}>
            Loading tasks...
          </div>
        )}

        {!loading && tasks.length === 0 && (
          <div className="empty-state">
            <CheckCircle2 size={36} style={{ opacity: 0.4, marginBottom: 10 }} />
            <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
              No matching tasks
            </div>
            <div style={{ fontSize: 12.5, marginTop: 4 }}>
              Add a <strong>To Do (PlainTasks)</strong> cell to any page to track tasks here.
            </div>
          </div>
        )}

        {!loading &&
          tasks.map((item) => {
            const sym = item.status === 'done' ? '✔' : item.status === 'cancelled' ? '✘' : '☐';
            return (
              <div key={item.id} className="task-item-card">
                <button
                  type="button"
                  className={`todo-check-btn ${item.status}`}
                  style={{ fontSize: 16, marginTop: 1 }}
                  onClick={() => void handleToggle(item, 'done')}
                  title="Toggle done"
                >
                  {sym}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    className={`todo-task-text ${item.status}`}
                    style={{ fontFamily: 'var(--font-mono)', fontSize: 13.5 }}
                  >
                    {renderPlainTaskRichText(
                      item.text,
                      {
                        lineIndex: item.lineIndex,
                        raw: item.raw,
                        indent: 0,
                        kind: 'task',
                        status: item.status,
                        text: item.text,
                        projectPath: item.projectPath,
                        tags: item.tags,
                        dueDate: item.dueDate,
                        isOverdue: item.isOverdue,
                        isDueToday: item.isDueToday,
                        priority: item.priority,
                        isToday: item.isToday,
                        inArchive: item.inArchive,
                        urls: [],
                      },
                      (clickedTag) => setTag(clickedTag)
                    )}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                      marginTop: 5,
                      fontSize: 11.5,
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <BookOpen size={11} /> {item.bookName}
                    </span>
                    <span>›</span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ padding: '1px 5px', color: 'var(--accent)', fontWeight: 500 }}
                      onClick={() => onOpenPage(item.pageId)}
                    >
                      {item.pageTitle} <ExternalLink size={11} />
                    </button>
                    {item.projectPath.length > 0 && (
                      <>
                        <span>›</span>
                        <span>{item.projectPath.join(' / ')}</span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  title="Toggle cancelled"
                  onClick={() => void handleToggle(item, 'cancelled')}
                >
                  <XCircle size={14} />
                </button>
              </div>
            );
          })}
      </div>
    </div>
  );
};
