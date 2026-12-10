import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Database, FilePlus, FolderOpen } from 'lucide-react';
import type {
  AppSettings,
  Book,
  CellType,
  EditorViewMode,
  LibraryInfo,
  PageDetail,
  PageSummary,
  SmartViewCounts,
  SortDirection,
  SortField,
  TagInfo,
} from '../shared/types';
import { api } from './api';
import { resolveCodeTheme } from './utils/codemirrorThemes';
import { LibraryModal } from './components/LibraryModal';
import { LibraryTasksView } from './components/LibraryTasksView';
import { PageEditor } from './components/PageEditor';
import { PageList } from './components/PageList';
import { PaneResizer } from './components/PaneResizer';
import { PresentationModal } from './components/PresentationModal';
import { QuiverImportModal } from './components/QuiverImportModal';
import { SettingsModal } from './components/SettingsModal';
import { type NavSelection, Sidebar } from './components/Sidebar';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  codeTheme: 'auto',
  codeThemeExplicit: false,
  fontSize: 15,
  codeFontSize: 13,
  plainTasksDateFormat: 'YYYY-MM-DD HH:MM',
  plainTasksAutoTimestamp: true,
  recentLibraries: [],
  lastLibraryPath: null,
};

const LAYOUT_STORAGE_KEY = 'sheaf:pane-layout';
const DEFAULT_SIDEBAR_WIDTH = 236;
const DEFAULT_PAGELIST_WIDTH = 288;
const DEFAULT_SPLIT_RATIO = 50;

function loadSavedLayout(): { sidebarWidth: number; pageListWidth: number; splitRatio: number } {
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) {
      return {
        sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
        pageListWidth: DEFAULT_PAGELIST_WIDTH,
        splitRatio: DEFAULT_SPLIT_RATIO,
      };
    }
    const parsed = JSON.parse(raw) as Partial<{
      sidebarWidth: number;
      pageListWidth: number;
      splitRatio: number;
    }>;
    return {
      sidebarWidth: Math.max(170, Math.min(440, Number(parsed.sidebarWidth) || DEFAULT_SIDEBAR_WIDTH)),
      pageListWidth: Math.max(200, Math.min(540, Number(parsed.pageListWidth) || DEFAULT_PAGELIST_WIDTH)),
      splitRatio: Math.max(25, Math.min(75, Number(parsed.splitRatio) || DEFAULT_SPLIT_RATIO)),
    };
  } catch {
    return {
      sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
      pageListWidth: DEFAULT_PAGELIST_WIDTH,
      splitRatio: DEFAULT_SPLIT_RATIO,
    };
  }
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [library, setLibrary] = useState<LibraryInfo | null>(null);
  const [counts, setCounts] = useState<SmartViewCounts | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [tags, setTags] = useState<TagInfo[]>([]);
  const [allPages, setAllPages] = useState<PageSummary[]>([]);
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [activePage, setActivePage] = useState<PageDetail | null>(null);

  const [selection, setSelection] = useState<NavSelection>({ kind: 'view', view: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('updated_at');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [viewMode, setViewMode] = useState<EditorViewMode>('split');
  const [showPanes, setShowPanes] = useState(true);
  const [layout, setLayout] = useState(loadSavedLayout);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // ignore storage quota errors
    }
  }, [layout]);

  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [presentationOpen, setPresentationOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Resolve Light/Dark theme
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark);
  const resolvedCodeTheme = resolveCodeTheme(settings.codeTheme, isDark);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    document.documentElement.style.setProperty('--editor-font-size', `${settings.fontSize}px`);
    document.documentElement.style.setProperty('--code-font-size', `${settings.codeFontSize}px`);
  }, [isDark, settings.fontSize, settings.codeFontSize]);

  // Refresh library metadata, books, tags, counts
  const refreshLibraryData = useCallback(async () => {
    const libRes = await api.getLibrary();
    setLibrary(libRes.library);
    setCounts(libRes.counts);
    if (!libRes.library.isOpen) {
      setBooks([]);
      setTags([]);
      setPages([]);
      setAllPages([]);
      setActivePage(null);
      return false;
    }
    const [booksRes, tagsRes, allPagesRes] = await Promise.all([
      api.listBooks(),
      api.listTags(),
      api.listPages({ view: 'all' }),
    ]);
    setBooks(booksRes.books);
    setTags(tagsRes.tags);
    setAllPages(allPagesRes.pages);
    return true;
  }, []);

  // Refresh filtered page list
  const refreshPageList = useCallback(
    async (
      sel: NavSelection = selection,
      q: string = searchQuery,
      sBy: SortField = sortBy,
      sDir: SortDirection = sortDir
    ) => {
      if (!library?.isOpen) return;
      if (sel.kind === 'view' && sel.view === 'tasks') return;

      const res = await api.listPages({
        view: sel.kind === 'view' ? sel.view : undefined,
        bookId: sel.kind === 'book' ? sel.bookId : undefined,
        tag: sel.kind === 'tag' ? sel.tag : undefined,
        search: q || undefined,
        sortBy: sBy,
        sortDir: sDir,
      });
      setPages(res.pages);
    },
    [library?.isOpen, selection, searchQuery, sortBy, sortDir]
  );

  // Initial boot
  useEffect(() => {
    const boot = async () => {
      try {
        const [setRes, libRes] = await Promise.all([api.getSettings(), api.getLibrary()]);
        setSettings(setRes);
        setLibrary(libRes.library);
        setCounts(libRes.counts);
        if (libRes.library.isOpen) {
          const [booksRes, tagsRes, pagesRes] = await Promise.all([
            api.listBooks(),
            api.listTags(),
            api.listPages({ view: 'all' }),
          ]);
          setBooks(booksRes.books);
          setTags(tagsRes.tags);
          setAllPages(pagesRes.pages);
          setPages(pagesRes.pages);
          if (pagesRes.pages[0]) {
            const detail = await api.getPage(pagesRes.pages[0].id, false);
            setActivePage(detail.page);
          }
        }
      } finally {
        setBootstrapped(true);
      }
    };
    void boot();
  }, []);

  // Reload page list when selection / search / sort changes
  useEffect(() => {
    if (!bootstrapped || !library?.isOpen) return;
    const timer = window.setTimeout(() => {
      void refreshPageList(selection, searchQuery, sortBy, sortDir);
    }, searchQuery ? 120 : 0);
    return () => window.clearTimeout(timer);
  }, [bootstrapped, library?.isOpen, selection, searchQuery, sortBy, sortDir, refreshPageList]);

  // Global keyboard shortcuts
  const handleCreatePage = useCallback(async () => {
    if (!library?.isOpen) return;
    const bookId = selection.kind === 'book' ? selection.bookId : undefined;
    const initialTags = selection.kind === 'tag' ? [selection.tag] : [];
    const res = await api.createPage({
      bookId,
      title: 'Untitled Page',
      tags: initialTags,
      cells: [{ type: 'markdown', content: '' }],
    });
    if (selection.kind === 'view' && (selection.view === 'tasks' || selection.view === 'trash')) {
      setSelection({ kind: 'view', view: 'all' });
    }
    setActivePage(res.page);
    await refreshLibraryData();
    await refreshPageList();
  }, [library?.isOpen, selection, refreshLibraryData, refreshPageList]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        setShowPanes((v) => !v);
      } else if (mod && e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void handleCreatePage();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCreatePage]);

  // Library Actions
  const handleOpenLibrary = async (libPath: string) => {
    await api.openLibrary(libPath);
    const updatedSettings = await api.getSettings();
    setSettings(updatedSettings);
    await refreshLibraryData();
    setSelection({ kind: 'view', view: 'all' });
    const pagesRes = await api.listPages({ view: 'all' });
    setPages(pagesRes.pages);
    if (pagesRes.pages[0]) {
      const p = await api.getPage(pagesRes.pages[0].id, false);
      setActivePage(p.page);
    } else {
      setActivePage(null);
    }
    notify('Opened Sheaf library');
  };

  const handleCreateLibrary = async (libPath: string, name?: string, seedSample = true) => {
    await api.createLibrary(libPath, name, seedSample);
    const updatedSettings = await api.getSettings();
    setSettings(updatedSettings);
    await refreshLibraryData();
    setSelection({ kind: 'view', view: 'all' });
    const pagesRes = await api.listPages({ view: 'all' });
    setPages(pagesRes.pages);
    if (pagesRes.pages[0]) {
      const p = await api.getPage(pagesRes.pages[0].id, false);
      setActivePage(p.page);
    } else {
      setActivePage(null);
    }
    notify('Created Sheaf library');
  };

  const handleCloseLibrary = async () => {
    await api.closeLibrary();
    setLibrary({
      isOpen: false,
      path: null,
      name: '',
      schemaVersion: 1,
      pageCount: 0,
      bookCount: 0,
      attachmentCount: 0,
      sizeBytes: 0,
    });
    setCounts(null);
    setBooks([]);
    setTags([]);
    setPages([]);
    setAllPages([]);
    setActivePage(null);
    notify('Library closed cleanly');
  };

  const handleSelectPage = async (id: string) => {
    const res = await api.getPage(id, true);
    setActivePage(res.page);
  };

  const handleNavigatePage = async (pageIdOrTitle: string, byTitle = false) => {
    if (!byTitle) {
      try {
        const res = await api.getPage(pageIdOrTitle, true);
        setActivePage(res.page);
        if (selection.kind === 'view' && selection.view === 'tasks') {
          setSelection({ kind: 'view', view: 'all' });
        }
        return;
      } catch {
        notify('Linked page not found');
        return;
      }
    }
    const found = allPages.find(
      (p) => p.title.toLowerCase() === pageIdOrTitle.trim().toLowerCase()
    );
    if (found) {
      const res = await api.getPage(found.id, true);
      setActivePage(res.page);
      if (selection.kind === 'view' && selection.view === 'tasks') {
        setSelection({ kind: 'view', view: 'all' });
      }
    } else {
      notify(`Page "${pageIdOrTitle}" not found`);
    }
  };

  // Debounced page metadata save
  const handleUpdatePage = (patch: {
    title?: string;
    bookId?: string;
    isFavorite?: boolean;
    tags?: string[];
  }) => {
    if (!activePage) return;
    const pageId = activePage.id;
    const nextBookName =
      patch.bookId ? books.find((b) => b.id === patch.bookId)?.name ?? activePage.bookName : activePage.bookName;

    setActivePage((prev) =>
      prev && prev.id === pageId
        ? { ...prev, ...patch, bookName: nextBookName, updatedAt: Date.now() }
        : prev
    );

    const key = `page:${pageId}`;
    const existingTimer = saveTimersRef.current.get(key);
    if (existingTimer) window.clearTimeout(existingTimer);

    const delay = patch.title !== undefined ? 280 : 0;
    const t = window.setTimeout(async () => {
      await api.updatePage(pageId, patch);
      await refreshLibraryData();
      await refreshPageList();
    }, delay);
    saveTimersRef.current.set(key, t);
  };

  // Debounced cell save
  const handleUpdateCell = (
    cellId: string,
    patch: { type?: CellType; content?: string; language?: string; meta?: Record<string, unknown> }
  ) => {
    if (!activePage) return;
    setActivePage((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        updatedAt: Date.now(),
        cells: prev.cells.map((c) => (c.id === cellId ? { ...c, ...patch, updatedAt: Date.now() } : c)),
      };
    });

    const key = `cell:${cellId}`;
    const existingTimer = saveTimersRef.current.get(key);
    if (existingTimer) window.clearTimeout(existingTimer);

    const delay = patch.content !== undefined && patch.type === undefined ? 260 : 0;
    const t = window.setTimeout(async () => {
      await api.updateCell(cellId, patch);
      const libRes = await api.getLibrary();
      setLibrary(libRes.library);
      setCounts(libRes.counts);
      await refreshPageList();
    }, delay);
    saveTimersRef.current.set(key, t);
  };

  const handleAddCell = async (
    type: CellType,
    insertAt?: number,
    initialContent?: string,
    language?: string
  ) => {
    if (!activePage) return;
    const res = await api.createCell(activePage.id, {
      type,
      content: initialContent ?? '',
      language,
      insertAt,
    });
    const refreshed = await api.getPage(activePage.id, false);
    setActivePage(refreshed.page);
    await refreshLibraryData();
    await refreshPageList();
    if (res.cell) {
      window.requestAnimationFrame(() => {
        const el = document.querySelector(`[data-cell-id="${res.cell.id}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const handleDeleteCell = async (cellId: string) => {
    if (!activePage) return;
    await api.deleteCell(cellId);
    const refreshed = await api.getPage(activePage.id, false);
    setActivePage(refreshed.page);
    await refreshLibraryData();
    await refreshPageList();
  };

  const handleReorderCells = async (cellIds: string[]) => {
    if (!activePage) return;
    const res = await api.reorderCells(activePage.id, cellIds);
    setActivePage(res.page);
  };

  const pageListHeading = useMemo(() => {
    if (selection.kind === 'book') {
      return books.find((b) => b.id === selection.bookId)?.name ?? 'Book';
    }
    if (selection.kind === 'tag') {
      return `#${selection.tag}`;
    }
    switch (selection.view) {
      case 'inbox':
        return 'Inbox';
      case 'favorites':
        return 'Favorites';
      case 'recents':
        return 'Recents';
      case 'trash':
        return 'Trash';
      case 'tasks':
        return 'Tasks';
      case 'all':
      default:
        return 'All Pages';
    }
  }, [selection, books]);

  const isTasksView = selection.kind === 'view' && selection.view === 'tasks';
  const isTrashView = selection.kind === 'view' && selection.view === 'trash';

  if (!bootstrapped) {
    return (
      <div className="empty-state" style={{ height: '100vh' }}>
        <div>Loading Sheaf...</div>
      </div>
    );
  }

  // No Library Open -> Welcome Screen
  if (!library || !library.isOpen) {
    return (
      <div className="empty-state" style={{ height: '100vh', background: 'var(--bg-sidebar)' }}>
        <div
          className="brand-logo"
          style={{ width: 52, height: 52, borderRadius: 14, marginBottom: 16 }}
        >
          <Database size={26} />
        </div>
        <h1 style={{ margin: '0 0 8px', fontSize: 28, color: 'var(--text-primary)' }}>Sheaf</h1>
        <p style={{ margin: '0 0 22px', maxWidth: 420, fontSize: 14, lineHeight: 1.6 }}>
          A local programmer&apos;s notebook inspired by Quiver — with Books, Pages,
          modular Cells, embedded attachments, and PlainTasks To Do lists.
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setLibraryModalOpen(true)}
          >
            <FolderOpen size={15} /> Open or Create Sheaf Library
          </button>
        </div>

        {settings.recentLibraries.filter((r) => r.exists !== false).length > 0 && (
          <div style={{ marginTop: 28, width: '100%', maxWidth: 440, textAlign: 'left' }}>
            <div className="form-label">Recent Libraries</div>
            <div className="fs-browser">
              {settings.recentLibraries
                .filter((r) => r.exists !== false)
                .map((rec) => (
                  <button
                    key={rec.path}
                    type="button"
                    className="fs-row"
                    onClick={() => void handleOpenLibrary(rec.path)}
                  >
                    <Database size={14} color="var(--accent)" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{rec.name}</div>
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {rec.path}
                      </div>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        )}

        <LibraryModal
          isOpen={libraryModalOpen}
          canDismiss
          currentLibrary={library}
          recentLibraries={settings.recentLibraries}
          onOpenLibrary={handleOpenLibrary}
          onCreateLibrary={handleCreateLibrary}
          onClose={() => setLibraryModalOpen(false)}
        />

        {toast && <div className="toast-banner">{toast}</div>}
      </div>
    );
  }

  return (
    <div className="sheaf-shell">
      {showPanes && (
        <>
          <Sidebar
            width={layout.sidebarWidth}
            library={library}
            counts={counts}
            books={books}
            tags={tags}
            selection={selection}
            onSelect={(sel) => setSelection(sel)}
            onCreateBook={async (name) => {
              const res = await api.createBook(name);
              await refreshLibraryData();
              setSelection({ kind: 'book', bookId: res.book.id });
            }}
            onRenameBook={async (id, name) => {
              await api.updateBook(id, { name });
              await refreshLibraryData();
              await refreshPageList();
            }}
            onDeleteBook={async (id) => {
              await api.deleteBook(id);
              if (selection.kind === 'book' && selection.bookId === id) {
                setSelection({ kind: 'view', view: 'all' });
              }
              await refreshLibraryData();
              await refreshPageList();
              notify('Book deleted; pages moved to Trash');
            }}
            onOpenLibraryModal={() => setLibraryModalOpen(true)}
            onCloseLibrary={handleCloseLibrary}
            onOpenImportModal={() => setImportModalOpen(true)}
            onOpenSettingsModal={() => setSettingsModalOpen(true)}
          />
          <PaneResizer
            label="Resize sidebar"
            onDragDelta={(dx) =>
              setLayout((prev) => {
                const minWorkspace = viewMode === 'split' ? 720 : 460;
                const listAllowance = isTasksView ? 0 : prev.pageListWidth;
                const maxSidebar = Math.max(
                  170,
                  Math.min(440, window.innerWidth - listAllowance - minWorkspace)
                );
                return {
                  ...prev,
                  sidebarWidth: Math.max(170, Math.min(maxSidebar, prev.sidebarWidth + dx)),
                };
              })
            }
            onReset={() =>
              setLayout((prev) => ({ ...prev, sidebarWidth: DEFAULT_SIDEBAR_WIDTH }))
            }
          />
        </>
      )}

      {isTasksView ? (
        <LibraryTasksView
          books={books}
          onOpenPage={(pageId) => void handleNavigatePage(pageId, false)}
          onTasksMutated={() => void refreshLibraryData()}
        />
      ) : (
        <>
          {showPanes && (
            <>
              <PageList
                width={layout.pageListWidth}
                heading={pageListHeading}
                pages={pages}
                activePage={activePage}
                searchQuery={searchQuery}
                sortBy={sortBy}
                sortDir={sortDir}
                isTrashView={isTrashView}
                searchInputRef={searchInputRef}
                onSearchChange={setSearchQuery}
                onSortChange={(f, d) => {
                  setSortBy(f);
                  setSortDir(d);
                }}
                onSelectPage={(id) => void handleSelectPage(id)}
                onCreatePage={() => void handleCreatePage()}
                onDuplicatePage={async () => {
                  if (!activePage) return;
                  const res = await api.duplicatePage(activePage.id);
                  setActivePage(res.page);
                  await refreshLibraryData();
                  await refreshPageList();
                  notify('Page duplicated');
                }}
                onTrashPage={async () => {
                  if (!activePage) return;
                  await api.trashPage(activePage.id);
                  setActivePage(null);
                  await refreshLibraryData();
                  await refreshPageList();
                  notify('Moved page to Trash');
                }}
                onRestorePage={async () => {
                  if (!activePage) return;
                  await api.restorePage(activePage.id);
                  const refreshed = await api.getPage(activePage.id, false);
                  setActivePage(refreshed.page);
                  await refreshLibraryData();
                  await refreshPageList();
                  notify('Restored page from Trash');
                }}
                onDeletePagePermanently={async () => {
                  if (!activePage) return;
                  await api.deletePagePermanently(activePage.id);
                  setActivePage(null);
                  await refreshLibraryData();
                  await refreshPageList();
                  notify('Page permanently deleted');
                }}
                onEmptyTrash={async () => {
                  if (!window.confirm('Permanently delete all pages in Trash?')) return;
                  const res = await api.emptyTrash();
                  if (activePage?.isTrashed) setActivePage(null);
                  await refreshLibraryData();
                  await refreshPageList();
                  notify(`Emptied ${res.deleted} pages from Trash`);
                }}
              />
              <PaneResizer
                label="Resize page list"
                onDragDelta={(dx) =>
                  setLayout((prev) => {
                    const minWorkspace = viewMode === 'split' ? 720 : 460;
                    const maxList = Math.max(
                      200,
                      Math.min(540, window.innerWidth - prev.sidebarWidth - minWorkspace)
                    );
                    return {
                      ...prev,
                      pageListWidth: Math.max(200, Math.min(maxList, prev.pageListWidth + dx)),
                    };
                  })
                }
                onReset={() =>
                  setLayout((prev) => ({ ...prev, pageListWidth: DEFAULT_PAGELIST_WIDTH }))
                }
              />
            </>
          )}

          {activePage ? (
            <PageEditor
              page={activePage}
              books={books}
              allPages={allPages}
              allTags={tags}
              viewMode={viewMode}
              splitRatio={layout.splitRatio}
              codeTheme={resolvedCodeTheme}
              isDark={isDark}
              autoTimestamp={settings.plainTasksAutoTimestamp}
              showSidebar={showPanes}
              onToggleSidebar={() => setShowPanes((v) => !v)}
              onChangeViewMode={setViewMode}
              onChangeSplitRatio={(updater) =>
                setLayout((prev) => ({
                  ...prev,
                  splitRatio:
                    typeof updater === 'function' ? updater(prev.splitRatio) : updater,
                }))
              }
              onOpenPresentation={() => setPresentationOpen(true)}
              onUpdatePage={handleUpdatePage}
              onAddCell={(type, insertAt, content, lang) =>
                void handleAddCell(type, insertAt, content, lang)
              }
              onUpdateCell={handleUpdateCell}
              onDeleteCell={(cellId) => void handleDeleteCell(cellId)}
              onReorderCells={(cellIds) => void handleReorderCells(cellIds)}
              onRestorePage={async () => {
                await api.restorePage(activePage.id);
                const refreshed = await api.getPage(activePage.id, false);
                setActivePage(refreshed.page);
                await refreshLibraryData();
                await refreshPageList();
                notify('Restored page from Trash');
              }}
              onDeletePagePermanently={async () => {
                await api.deletePagePermanently(activePage.id);
                setActivePage(null);
                await refreshLibraryData();
                await refreshPageList();
                notify('Page permanently deleted');
              }}
              onNavigatePage={(target, byTitle) => void handleNavigatePage(target, byTitle)}
              onNotify={notify}
            />
          ) : (
            <main className="sheaf-workspace">
              <div className="empty-state">
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  No page selected
                </div>
                <div style={{ fontSize: 13, marginTop: 6 }}>
                  Select a page from the list or create a new one.
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginTop: 14 }}
                  onClick={() => void handleCreatePage()}
                >
                  <FilePlus size={14} /> New Page
                </button>
              </div>
            </main>
          )}
        </>
      )}

      {/* Modals */}
      <LibraryModal
        isOpen={libraryModalOpen}
        canDismiss
        currentLibrary={library}
        recentLibraries={settings.recentLibraries}
        onOpenLibrary={handleOpenLibrary}
        onCreateLibrary={handleCreateLibrary}
        onClose={() => setLibraryModalOpen(false)}
      />

      <QuiverImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={async () => {
          await refreshLibraryData();
          await refreshPageList();
          notify('Quiver import completed');
        }}
      />

      <SettingsModal
        isOpen={settingsModalOpen}
        settings={settings}
        library={library}
        onUpdateSettings={async (patch) => {
          const updated = await api.updateSettings(patch);
          setSettings(updated);
        }}
        onRenameLibrary={async (name) => {
          const res = await api.renameLibrary(name);
          setLibrary(res.library);
          notify('Library renamed');
        }}
        onClose={() => setSettingsModalOpen(false)}
      />

      {presentationOpen && activePage && (
        <PresentationModal
          page={activePage}
          codeTheme={resolvedCodeTheme}
          isDark={isDark}
          autoTimestamp={settings.plainTasksAutoTimestamp}
          onUpdateCellContent={(cellId, nextContent) =>
            handleUpdateCell(cellId, { content: nextContent })
          }
          onClose={() => setPresentationOpen(false)}
        />
      )}

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
};
