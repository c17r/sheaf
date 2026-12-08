import type {
  AppSettings,
  AttachmentMeta,
  Book,
  Cell,
  CellType,
  FsListResponse,
  LibraryInfo,
  LibraryTaskItem,
  PageDetail,
  PageSummary,
  QuiverImportResult,
  SmartView,
  SmartViewCounts,
  SortDirection,
  SortField,
  TagInfo,
} from '../shared/types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  // Settings & FS
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (patch: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  getDefaultLibraryPath: () => request<{ path: string }>('/api/fs/default-library-path'),
  listFs: (dirPath?: string) =>
    request<FsListResponse>(
      `/api/fs/list${dirPath ? `?path=${encodeURIComponent(dirPath)}` : ''}`
    ),
  pickNativePath: (mode: 'open-file' | 'save-file' | 'open-folder') =>
    request<{ path: string | null }>('/api/fs/pick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    }),

  // Library lifecycle
  getLibrary: () =>
    request<{ library: LibraryInfo; counts: SmartViewCounts | null }>('/api/library'),
  openLibrary: (libPath: string) =>
    request<{ library: LibraryInfo; counts: SmartViewCounts }>('/api/library/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: libPath }),
    }),
  createLibrary: (libPath: string, name?: string, seedSample = true) =>
    request<{ library: LibraryInfo; counts: SmartViewCounts }>('/api/library/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: libPath, name, seedSample }),
    }),
  closeLibrary: () =>
    request<{ library: LibraryInfo; counts: null }>('/api/library/close', {
      method: 'POST',
    }),
  renameLibrary: (name: string) =>
    request<{ library: LibraryInfo }>('/api/library', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }),

  // Books
  listBooks: () => request<{ books: Book[] }>('/api/books'),
  createBook: (name: string, description?: string) =>
    request<{ book: Book }>('/api/books', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    }),
  updateBook: (id: string, patch: { name?: string; description?: string; sortOrder?: number }) =>
    request<{ book: Book }>(`/api/books/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  deleteBook: (id: string) =>
    request<{ ok: boolean }>(`/api/books/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Pages
  listPages: (params: {
    view?: SmartView;
    bookId?: string;
    tag?: string;
    search?: string;
    sortBy?: SortField;
    sortDir?: SortDirection;
  }) => {
    const qs = new URLSearchParams();
    if (params.view) qs.set('view', params.view);
    if (params.bookId) qs.set('bookId', params.bookId);
    if (params.tag) qs.set('tag', params.tag);
    if (params.search) qs.set('search', params.search);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
    return request<{ pages: PageSummary[] }>(`/api/pages?${qs.toString()}`);
  },
  createPage: (input: {
    bookId?: string;
    title?: string;
    tags?: string[];
    cells?: { type: CellType; content?: string; language?: string }[];
  }) =>
    request<{ page: PageDetail }>('/api/pages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  getPage: (id: string, touch = true) =>
    request<{ page: PageDetail }>(
      `/api/pages/${encodeURIComponent(id)}${touch ? '?touch=1' : ''}`
    ),
  updatePage: (
    id: string,
    patch: { title?: string; bookId?: string; isFavorite?: boolean; tags?: string[] }
  ) =>
    request<{ page: PageDetail }>(`/api/pages/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  duplicatePage: (id: string) =>
    request<{ page: PageDetail }>(`/api/pages/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    }),
  trashPage: (id: string) =>
    request<{ ok: boolean }>(`/api/pages/${encodeURIComponent(id)}/trash`, { method: 'POST' }),
  restorePage: (id: string) =>
    request<{ ok: boolean }>(`/api/pages/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  deletePagePermanently: (id: string) =>
    request<{ ok: boolean }>(`/api/pages/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  emptyTrash: () => request<{ deleted: number }>('/api/trash/empty', { method: 'POST' }),

  // Cells
  createCell: (
    pageId: string,
    input: {
      type: CellType;
      content?: string;
      language?: string;
      meta?: Record<string, unknown>;
      insertAt?: number;
    }
  ) =>
    request<{ cell: Cell }>(`/api/pages/${encodeURIComponent(pageId)}/cells`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  updateCell: (
    cellId: string,
    patch: {
      type?: CellType;
      content?: string;
      language?: string;
      meta?: Record<string, unknown>;
    }
  ) =>
    request<{ cell: Cell }>(`/api/cells/${encodeURIComponent(cellId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  deleteCell: (cellId: string) =>
    request<{ ok: boolean }>(`/api/cells/${encodeURIComponent(cellId)}`, { method: 'DELETE' }),
  reorderCells: (pageId: string, cellIds: string[]) =>
    request<{ page: PageDetail }>(`/api/pages/${encodeURIComponent(pageId)}/cells/reorder`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cellIds }),
    }),

  // Tags
  listTags: () => request<{ tags: TagInfo[] }>('/api/tags'),

  // Attachments
  uploadAttachment: async (file: File, pageId?: string): Promise<AttachmentMeta> => {
    const form = new FormData();
    form.append('file', file);
    if (pageId) form.append('pageId', pageId);
    const res = await request<{ attachment: AttachmentMeta }>('/api/attachments', {
      method: 'POST',
      body: form,
    });
    return res.attachment;
  },

  // Tasks
  listTasks: (params: {
    status?: 'all' | 'pending' | 'done' | 'cancelled';
    tag?: string;
    bookId?: string;
    priority?: 'critical' | 'high' | 'low';
    onlyOverdue?: boolean;
    onlyToday?: boolean;
    includeArchive?: boolean;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.tag) qs.set('tag', params.tag);
    if (params.bookId) qs.set('bookId', params.bookId);
    if (params.priority) qs.set('priority', params.priority);
    if (params.onlyOverdue) qs.set('onlyOverdue', '1');
    if (params.onlyToday) qs.set('onlyToday', '1');
    if (params.includeArchive) qs.set('includeArchive', '1');
    if (params.search) qs.set('search', params.search);
    return request<{ tasks: LibraryTaskItem[] }>(`/api/tasks?${qs.toString()}`);
  },
  toggleTask: (cellId: string, lineIndex: number, action: 'done' | 'cancelled' = 'done') =>
    request<{ cell: Cell }>('/api/tasks/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cellId, lineIndex, action }),
    }),

  // Quiver import
  importQuiver: (sourcePath: string) =>
    request<{ result: QuiverImportResult }>('/api/import/quiver', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: sourcePath }),
    }),
};
