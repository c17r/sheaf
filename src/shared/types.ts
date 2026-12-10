export type CellType = 'text' | 'code' | 'markdown' | 'latex' | 'diagram' | 'todo';

export type SmartView = 'inbox' | 'favorites' | 'recents' | 'all' | 'tasks' | 'trash';

export type EditorViewMode = 'editor' | 'split' | 'preview';

export type SortField = 'updated_at' | 'created_at' | 'title';
export type SortDirection = 'asc' | 'desc';

export type AppTheme = 'light' | 'dark' | 'system';
export type CodeTheme =
  | 'auto'
  | 'one-dark'
  | 'github-light'
  | 'dracula'
  | 'solarized-light'
  | 'solarized-dark';

export interface LibraryInfo {
  isOpen: boolean;
  path: string | null;
  name: string;
  schemaVersion: number;
  pageCount: number;
  bookCount: number;
  attachmentCount: number;
  sizeBytes: number;
}

export interface RecentLibrary {
  path: string;
  name: string;
  lastOpenedAt: number;
  exists?: boolean;
}

export interface AppSettings {
  theme: AppTheme;
  codeTheme: CodeTheme;
  codeThemeExplicit?: boolean;
  fontSize: number;
  codeFontSize: number;
  plainTasksDateFormat: string;
  plainTasksAutoTimestamp: boolean;
  recentLibraries: RecentLibrary[];
  lastLibraryPath: string | null;
}

export interface Book {
  id: string;
  name: string;
  description: string;
  icon: string;
  sortOrder: number;
  isInbox: boolean;
  pageCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface Cell {
  id: string;
  pageId: string;
  type: CellType;
  content: string;
  language: string;
  meta: Record<string, unknown>;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface PageSummary {
  id: string;
  bookId: string;
  bookName: string;
  title: string;
  excerpt: string;
  cellTypes: CellType[];
  tags: string[];
  isFavorite: boolean;
  isTrashed: boolean;
  trashedAt: number | null;
  createdAt: number;
  updatedAt: number;
  lastViewedAt: number;
}

export interface PageDetail extends PageSummary {
  cells: Cell[];
}

export interface TagInfo {
  id: string;
  name: string;
  pageCount: number;
}

export interface AttachmentMeta {
  id: string;
  pageId: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  url: string;
}

export interface SmartViewCounts {
  inbox: number;
  favorites: number;
  recents: number;
  all: number;
  tasks: number;
  trash: number;
}

export type TaskStatus = 'pending' | 'done' | 'cancelled';

export interface ParsedTaskTag {
  name: string;
  value?: string;
  raw: string;
}

export interface ParsedTodoLine {
  lineIndex: number;
  raw: string;
  indent: number;
  kind: 'project' | 'task' | 'note' | 'blank' | 'archive_header';
  status?: TaskStatus;
  text: string;
  projectPath: string[];
  tags: ParsedTaskTag[];
  dueDate?: string; // YYYY-MM-DD if parseable
  isOverdue?: boolean;
  isDueToday?: boolean;
  priority?: 'critical' | 'high' | 'low';
  isToday?: boolean;
  inArchive: boolean;
  urls: string[];
}

export interface ProjectStats {
  lineIndex: number;
  name: string;
  indent: number;
  endLineIndex: number;
  total: number;
  pending: number;
  done: number;
  cancelled: number;
  inArchive: boolean;
}

export interface TodoDocumentStats {
  total: number;
  pending: number;
  done: number;
  cancelled: number;
  overdue: number;
  today: number;
  tags: { name: string; count: number }[];
  projects: ProjectStats[];
}

export interface LibraryTaskItem {
  id: string; // `${cellId}:${lineIndex}`
  pageId: string;
  pageTitle: string;
  bookId: string;
  bookName: string;
  cellId: string;
  lineIndex: number;
  status: TaskStatus;
  text: string;
  raw: string;
  projectPath: string[];
  tags: ParsedTaskTag[];
  dueDate?: string;
  isOverdue: boolean;
  isDueToday: boolean;
  priority?: 'critical' | 'high' | 'low';
  isToday: boolean;
  inArchive: boolean;
  updatedAt: number;
}

export interface QuiverImportResult {
  booksCreated: number;
  pagesImported: number;
  cellsImported: number;
  attachmentsImported: number;
  warnings: string[];
}

export interface FsEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  sizeBytes?: number;
  modifiedAt?: number;
}

export interface FsListResponse {
  currentPath: string;
  parentPath: string | null;
  homePath: string;
  entries: FsEntry[];
}
