import React, { useState } from 'react';
import {
  Book as BookIcon,
  CheckSquare,
  Clock,
  Database,
  Download,
  Edit2,
  FileText,
  FolderOpen,
  Hash,
  Inbox,
  LogOut,
  Plus,
  Settings,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  Book,
  LibraryInfo,
  SmartView,
  SmartViewCounts,
  TagInfo,
} from '../../shared/types';

export type NavSelection =
  | { kind: 'view'; view: SmartView }
  | { kind: 'book'; bookId: string }
  | { kind: 'tag'; tag: string };

interface SidebarProps {
  width: number;
  library: LibraryInfo;
  counts: SmartViewCounts | null;
  books: Book[];
  tags: TagInfo[];
  selection: NavSelection;
  onSelect: (sel: NavSelection) => void;
  onCreateBook: (name: string) => Promise<void>;
  onRenameBook: (id: string, name: string) => Promise<void>;
  onDeleteBook: (id: string) => Promise<void>;
  onOpenLibraryModal: () => void;
  onCloseLibrary: () => Promise<void>;
  onOpenImportModal: () => void;
  onOpenSettingsModal: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  width,
  library,
  counts,
  books,
  tags,
  selection,
  onSelect,
  onCreateBook,
  onRenameBook,
  onDeleteBook,
  onOpenLibraryModal,
  onCloseLibrary,
  onOpenImportModal,
  onOpenSettingsModal,
}) => {
  const [libMenuOpen, setLibMenuOpen] = useState(false);
  const [creatingBook, setCreatingBook] = useState(false);
  const [newBookName, setNewBookName] = useState('');

  const userBooks = books.filter((b) => !b.isInbox);

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBookName.trim()) return;
    await onCreateBook(newBookName.trim());
    setNewBookName('');
    setCreatingBook(false);
  };

  const smartViews: {
    id: SmartView;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    { id: 'inbox', label: 'Inbox', icon: <Inbox size={15} />, count: counts?.inbox },
    { id: 'favorites', label: 'Favorites', icon: <Star size={15} />, count: counts?.favorites },
    { id: 'recents', label: 'Recents', icon: <Clock size={15} /> },
    { id: 'all', label: 'All Pages', icon: <FileText size={15} />, count: counts?.all },
    { id: 'tasks', label: 'Tasks', icon: <CheckSquare size={15} />, count: counts?.tasks },
    { id: 'trash', label: 'Trash', icon: <Trash2 size={15} />, count: counts?.trash },
  ];

  return (
    <aside className="sheaf-sidebar" style={{ width }}>
      {/* Library Switcher Header */}
      <div className="sidebar-library-bar">
        <div className="dropdown-wrap" style={{ flex: 1, minWidth: 0 }}>
          <button
            type="button"
            className="sidebar-brand"
            style={{ width: '100%' }}
            onClick={() => setLibMenuOpen((v) => !v)}
            title={library.path || 'Library options'}
          >
            <div className="brand-logo">
              <Database size={14} />
            </div>
            <div className="brand-meta">
              <span className="brand-name">{library.name || 'Sheaf'}</span>
              <span className="brand-sub">SQLite Library</span>
            </div>
          </button>

          {libMenuOpen && (
            <div className="dropdown-menu left" style={{ width: 224 }}>
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setLibMenuOpen(false);
                  onOpenLibraryModal();
                }}
              >
                <FolderOpen size={14} /> Open / New Library...
              </button>
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setLibMenuOpen(false);
                  onOpenImportModal();
                }}
              >
                <Upload size={14} /> Import Quiver (.qvlibrary)...
              </button>
              <div className="dropdown-divider" />
              <button
                type="button"
                className="dropdown-item danger"
                onClick={() => {
                  setLibMenuOpen(false);
                  void onCloseLibrary();
                }}
              >
                <LogOut size={14} /> Close Library
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="icon-btn"
          title="Settings & Themes"
          onClick={onOpenSettingsModal}
        >
          <Settings size={15} />
        </button>
      </div>

      <div className="sidebar-scroll">
        {/* Smart Views */}
        <div className="sidebar-section">
          {smartViews.map((sv) => {
            const active = selection.kind === 'view' && selection.view === sv.id;
            return (
              <button
                key={sv.id}
                type="button"
                className={`sidebar-item ${active ? 'active' : ''}`}
                onClick={() => onSelect({ kind: 'view', view: sv.id })}
              >
                {sv.icon}
                <span className="sidebar-item-label">{sv.label}</span>
                {sv.count !== undefined && sv.count > 0 && (
                  <span className="sidebar-count">{sv.count}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Books */}
        <div className="sidebar-section">
          <div className="sidebar-section-header">
            <span>Books</span>
            <button
              type="button"
              className="icon-btn"
              style={{ padding: 2 }}
              title="New Book"
              onClick={() => setCreatingBook((v) => !v)}
            >
              <Plus size={14} />
            </button>
          </div>

          {creatingBook && (
            <form onSubmit={handleAddBook} style={{ padding: '4px 6px 8px' }}>
              <input
                type="text"
                className="text-input"
                style={{ fontSize: 12, padding: '4px 8px' }}
                placeholder="Book name..."
                autoFocus
                value={newBookName}
                onChange={(e) => setNewBookName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setCreatingBook(false);
                }}
              />
            </form>
          )}

          {userBooks.map((book) => {
            const active = selection.kind === 'book' && selection.bookId === book.id;
            return (
              <div
                key={book.id}
                className={`sidebar-item ${active ? 'active' : ''}`}
                onClick={() => onSelect({ kind: 'book', bookId: book.id })}
                role="button"
                tabIndex={0}
              >
                <BookIcon size={14} />
                <span className="sidebar-item-label">{book.name}</span>
                {book.pageCount > 0 && (
                  <span className="sidebar-count hide-on-hover">{book.pageCount}</span>
                )}
                <div
                  className="sidebar-item-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ padding: 2 }}
                    title="Rename Book"
                    onClick={() => {
                      const next = window.prompt('Rename Book:', book.name);
                      if (next && next.trim()) void onRenameBook(book.id, next.trim());
                    }}
                  >
                    <Edit2 size={11} />
                  </button>
                  <a
                    href={`/api/books/${encodeURIComponent(book.id)}/export?format=markdown`}
                    className="icon-btn"
                    style={{ padding: 2 }}
                    title="Export Book as Markdown"
                  >
                    <Download size={11} />
                  </a>
                  <button
                    type="button"
                    className="icon-btn danger"
                    style={{ padding: 2 }}
                    title="Delete Book (pages move to Trash)"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Delete book "${book.name}"? Its pages will be moved to Trash.`
                        )
                      ) {
                        void onDeleteBook(book.id);
                      }
                    }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          })}

          {userBooks.length === 0 && !creatingBook && (
            <div style={{ padding: '4px 10px', fontSize: 12, color: 'var(--text-faint)' }}>
              No books yet
            </div>
          )}
        </div>

        {/* Tags */}
        <div className="sidebar-section">
          <div className="sidebar-section-header">
            <span>Tags</span>
          </div>
          {tags.map((t) => {
            const active = selection.kind === 'tag' && selection.tag === t.name;
            return (
              <button
                key={t.id}
                type="button"
                className={`sidebar-item ${active ? 'active' : ''}`}
                onClick={() => onSelect({ kind: 'tag', tag: t.name })}
              >
                <Hash size={13} />
                <span className="sidebar-item-label">{t.name}</span>
                <span className="sidebar-count">{t.pageCount}</span>
              </button>
            );
          })}
          {tags.length === 0 && (
            <div style={{ padding: '4px 10px', fontSize: 12, color: 'var(--text-faint)' }}>
              No tags yet
            </div>
          )}
        </div>
      </div>

      <div className="sidebar-footer">
        <span
          style={{
            fontSize: 11,
            color: 'var(--text-faint)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={library.path || ''}
        >
          {library.pageCount} pages · {library.attachmentCount} files
        </span>
      </div>
    </aside>
  );
};
