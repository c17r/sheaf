import React from 'react';
import { FilePlus, Search, Star, Trash2, X } from 'lucide-react';
import type { CellType, PageSummary, SortDirection, SortField } from '../../shared/types';

interface PageListProps {
  width: number;
  heading: string;
  pages: PageSummary[];
  activePageId: string | null;
  searchQuery: string;
  sortBy: SortField;
  sortDir: SortDirection;
  isTrashView: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onSearchChange: (q: string) => void;
  onSortChange: (sortBy: SortField, sortDir: SortDirection) => void;
  onSelectPage: (id: string) => void;
  onCreatePage: () => void;
  onEmptyTrash: () => void;
}

const CELL_BADGE: Record<CellType, string> = {
  text: 'TXT',
  code: '</>',
  markdown: 'MD',
  latex: 'TeX',
  diagram: 'DIA',
  todo: 'TODO',
};

function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export const PageList: React.FC<PageListProps> = ({
  width,
  heading,
  pages,
  activePageId,
  searchQuery,
  sortBy,
  sortDir,
  isTrashView,
  searchInputRef,
  onSearchChange,
  onSortChange,
  onSelectPage,
  onCreatePage,
  onEmptyTrash,
}) => {
  return (
    <section className="sheaf-page-list" style={{ width }}>
      <div className="page-list-header">
        <div className="page-list-title-row">
          <span className="page-list-heading">{heading}</span>
          {!isTrashView ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onCreatePage}
              title="New Page (Cmd/Ctrl+N)"
            >
              <FilePlus size={13} /> New
            </button>
          ) : (
            pages.length > 0 && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={onEmptyTrash}
              >
                <Trash2 size={12} /> Empty
              </button>
            )
          )}
        </div>

        <div className="search-box">
          <Search size={14} />
          <input
            ref={searchInputRef}
            type="text"
            className="search-input"
            placeholder="Full-text search (⌘K)..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="page-list-controls">
          <span>
            {pages.length} {pages.length === 1 ? 'page' : 'pages'}
          </span>
          <select
            className="sort-select"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [f, d] = e.target.value.split(':') as [SortField, SortDirection];
              onSortChange(f, d);
            }}
            aria-label="Sort pages"
          >
            <option value="updated_at:desc">Updated (Newest)</option>
            <option value="updated_at:asc">Updated (Oldest)</option>
            <option value="created_at:desc">Created (Newest)</option>
            <option value="title:asc">Title (A–Z)</option>
            <option value="title:desc">Title (Z–A)</option>
          </select>
        </div>
      </div>

      <div className="page-list-items">
        {pages.length === 0 && (
          <div className="empty-state" style={{ padding: 24 }}>
            <div style={{ fontSize: 13, fontWeight: 500 }}>
              {searchQuery ? 'No matching pages' : isTrashView ? 'Trash is empty' : 'No pages here'}
            </div>
            {!isTrashView && !searchQuery && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: 10 }}
                onClick={onCreatePage}
              >
                <FilePlus size={13} /> Create first page
              </button>
            )}
          </div>
        )}

        {pages.map((p) => {
          const active = p.id === activePageId;
          return (
            <button
              key={p.id}
              type="button"
              className={`page-card ${active ? 'active' : ''}`}
              onClick={() => onSelectPage(p.id)}
            >
              <div className="page-card-top">
                <span className="page-card-title">{p.title || 'Untitled Page'}</span>
                {p.isFavorite && (
                  <Star size={12} fill="#f59e0b" color="#f59e0b" style={{ flexShrink: 0 }} />
                )}
              </div>
              {p.excerpt && <div className="page-card-excerpt">{p.excerpt}</div>}
              <div className="page-card-meta">
                <span>{formatRelativeTime(p.updatedAt)}</span>
                <span>·</span>
                <span>{p.bookName}</span>
                {p.cellTypes.map((ct) => (
                  <span
                    key={ct}
                    className={`cell-pill ${
                      ct === 'todo' ? 'cell-pill-todo' : ct === 'code' ? 'cell-pill-code' : ''
                    }`}
                  >
                    {CELL_BADGE[ct]}
                  </span>
                ))}
              </div>
              {p.tags.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                  {p.tags.slice(0, 4).map((t) => (
                    <span key={t} className="tag-chip-sm">
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
