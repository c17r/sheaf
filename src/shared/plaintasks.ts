import type {
  ParsedTaskTag,
  ParsedTodoLine,
  ProjectStats,
  TaskStatus,
  TodoDocumentStats,
} from './types.js';

export const SYMBOLS = {
  pending: '☐',
  done: '✔',
  cancelled: '✘',
} as const;

export const ARCHIVE_SEPARATOR = '＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿';
export const SECTION_SEPARATOR = '--- ✄ -----------------------';

const TASK_PENDING_RE = /^(\s*)(?:☐|\[\s\]|-|\*)\s+(.*)$/;
const TASK_DONE_RE = /^(\s*)(?:✔|✓|\[[xX]\])\s+(.*)$/;
const TASK_CANCELLED_RE = /^(\s*)(?:✘|×|\[-\])\s+(.*)$/;
const TASK_EMPTY_PENDING_RE = /^(\s*)(?:☐|\[\s\]|-|\*)\s*$/;
const TASK_EMPTY_DONE_RE = /^(\s*)(?:✔|✓|\[[xX]\])\s*$/;
const TASK_EMPTY_CANCELLED_RE = /^(\s*)(?:✘|×|\[-\])\s*$/;

const TAG_RE = /(?:^|\s)(@([a-zA-Z0-9_-]+)(?:\(([^)]*)\))?)/g;
const URL_RE = /https?:\/\/[^\s)>"']+/g;

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateYMD(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatTimestamp(date: Date = new Date()): string {
  return `${formatDateYMD(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function getIndentWidth(raw: string): number {
  let width = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === ' ') width += 1;
    else if (ch === '\t') width += 2;
    else break;
  }
  return width;
}

export function getLeadingWhitespace(raw: string): string {
  const m = raw.match(/^(\s*)/);
  return m ? m[1] : '';
}

export function isArchiveHeader(raw: string): boolean {
  const trimmed = raw.trim();
  return /^Archive:\s*$/i.test(trimmed);
}

export function isArchiveSeparator(raw: string): boolean {
  const trimmed = raw.trim();
  return /^[＿_─-]{3,}$/.test(trimmed) || /^---\s*✄\s*-+$/.test(trimmed);
}

export function isProjectLine(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (isArchiveHeader(raw)) return false;
  if (isArchiveSeparator(raw)) return false;
  // Cannot start with task symbols
  if (
    TASK_PENDING_RE.test(raw) ||
    TASK_DONE_RE.test(raw) ||
    TASK_CANCELLED_RE.test(raw) ||
    TASK_EMPTY_PENDING_RE.test(raw) ||
    TASK_EMPTY_DONE_RE.test(raw) ||
    TASK_EMPTY_CANCELLED_RE.test(raw)
  ) {
    return false;
  }
  // Strip trailing tags before checking for colon (PlainTasks supports `Project: @tag`)
  const withoutTrailingTags = trimmed.replace(/(?:\s+@[a-zA-Z0-9_-]+(?:\([^)]*\))?)+\s*$/, '');
  if (!withoutTrailingTags.endsWith(':')) return false;
  // Avoid treating bare URLs like `https:` as projects
  if (/^https?:$/i.test(withoutTrailingTags)) return false;
  return withoutTrailingTags.length > 1;
}

export function extractTags(text: string): ParsedTaskTag[] {
  const tags: ParsedTaskTag[] = [];
  TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG_RE.exec(text)) !== null) {
    tags.push({
      raw: match[1],
      name: match[2].toLowerCase(),
      value: match[3] !== undefined ? match[3].trim() : undefined,
    });
  }
  return tags;
}

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_RE);
  return matches ? [...matches] : [];
}

const WEEKDAYS: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

/**
 * Resolves PlainTasks shorthand date strings into YYYY-MM-DD.
 * Supports:
 *  - +N / +Nd (N days from now)
 *  - +Nw (N weeks from now)
 *  - +Nm (N months from now)
 *  - +Ny (N years from now)
 *  - today / tod
 *  - tomorrow / tom
 *  - yesterday
 *  - day-of-month number like "5" or "15" (this month if upcoming/today, else next month)
 *  - weekday names like "mon", "friday"
 *  - YYYY-MM-DD or YY-MM-DD (optionally with HH:MM)
 */
export function resolveRelativeDate(expr: string, now: Date = new Date()): string | null {
  const s = expr.trim().toLowerCase();
  if (!s) return null;

  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (s === 'today' || s === 'tod') {
    return formatDateYMD(base);
  }
  if (s === 'tomorrow' || s === 'tom') {
    base.setDate(base.getDate() + 1);
    return formatDateYMD(base);
  }
  if (s === 'yesterday') {
    base.setDate(base.getDate() - 1);
    return formatDateYMD(base);
  }

  // +N, +Nd, +Nw, +Nm, +Ny (also allow -N for past)
  const relMatch = s.match(/^([+-]\d+)\s*([dwmy]?)$/);
  if (relMatch) {
    const amount = parseInt(relMatch[1], 10);
    const unit = relMatch[2] || 'd';
    if (unit === 'd') {
      base.setDate(base.getDate() + amount);
    } else if (unit === 'w') {
      base.setDate(base.getDate() + amount * 7);
    } else if (unit === 'm') {
      base.setMonth(base.getMonth() + amount);
    } else if (unit === 'y') {
      base.setFullYear(base.getFullYear() + amount);
    }
    return formatDateYMD(base);
  }

  // Day of month: e.g. "5" or "25"
  if (/^\d{1,2}$/.test(s)) {
    const day = parseInt(s, 10);
    if (day >= 1 && day <= 31) {
      const candidate = new Date(base.getFullYear(), base.getMonth(), day);
      if (candidate < base) {
        candidate.setMonth(candidate.getMonth() + 1);
      }
      return formatDateYMD(candidate);
    }
  }

  // Weekday: mon, tue, friday...
  if (s in WEEKDAYS) {
    const targetDay = WEEKDAYS[s];
    const currentDay = base.getDay();
    let diff = (targetDay - currentDay + 7) % 7;
    if (diff === 0) diff = 7; // next week's occurrence
    base.setDate(base.getDate() + diff);
    return formatDateYMD(base);
  }

  // Full YYYY-MM-DD (optional time)
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+\d{1,2}:\d{2})?$/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // Short YY-MM-DD
  const shortIso = s.match(/^(\d{2})-(\d{1,2})-(\d{1,2})$/);
  if (shortIso) {
    const y = 2000 + parseInt(shortIso[1], 10);
    const m = parseInt(shortIso[2], 10);
    const d = parseInt(shortIso[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  return null;
}

/**
 * Expands relative date shorthand inside @due(...), @started(...), @created(...) tags.
 */
export function expandDatesInText(content: string, now: Date = new Date()): string {
  return content.replace(
    /@(due|started|created)\(([^)]+)\)/gi,
    (full, tagName: string, inner: string) => {
      const trimmed = inner.trim();
      // If it already has a timestamp (YYYY-MM-DD HH:MM), preserve it
      if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}$/.test(trimmed)) {
        return full;
      }
      const resolved = resolveRelativeDate(trimmed, now);
      if (!resolved) return full;
      return `@${tagName.toLowerCase()}(${resolved})`;
    }
  );
}

export function parseTodoDocument(content: string, now: Date = new Date()): ParsedTodoLine[] {
  const rawLines = content.split(/\r?\n/);
  const todayStr = formatDateYMD(now);
  const parsed: ParsedTodoLine[] = [];

  // Stack of active projects: { name, indent }
  const projectStack: { name: string; indent: number }[] = [];
  let inArchive = false;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    const indent = getIndentWidth(raw);

    if (!trimmed) {
      parsed.push({
        lineIndex: i,
        raw,
        indent,
        kind: 'blank',
        text: '',
        projectPath: projectStack.map((p) => p.name),
        tags: [],
        inArchive,
        urls: [],
      });
      continue;
    }

    if (isArchiveHeader(raw)) {
      inArchive = true;
      projectStack.length = 0;
      parsed.push({
        lineIndex: i,
        raw,
        indent,
        kind: 'archive_header',
        text: 'Archive',
        projectPath: ['Archive'],
        tags: [],
        inArchive: true,
        urls: [],
      });
      continue;
    }

    // Check task lines
    let status: TaskStatus | undefined;
    let body = '';

    let m = raw.match(TASK_DONE_RE);
    if (m) {
      status = 'done';
      body = m[2];
    } else if ((m = raw.match(TASK_CANCELLED_RE))) {
      status = 'cancelled';
      body = m[2];
    } else if ((m = raw.match(TASK_PENDING_RE))) {
      status = 'pending';
      body = m[2];
    } else if (TASK_EMPTY_DONE_RE.test(raw)) {
      status = 'done';
      body = '';
    } else if (TASK_EMPTY_CANCELLED_RE.test(raw)) {
      status = 'cancelled';
      body = '';
    } else if (TASK_EMPTY_PENDING_RE.test(raw)) {
      status = 'pending';
      body = '';
    }

    if (status) {
      // Pop projects that are deeper or at the same indent? In PlainTasks, a task at indent 0
      // under a project at indent 0 still belongs to that project unless a new project at indent 0 starts!
      // Only pop if indent is strictly less than a nested project's indent.
      while (
        projectStack.length > 0 &&
        projectStack[projectStack.length - 1].indent > indent
      ) {
        projectStack.pop();
      }

      const tags = extractTags(body);
      const urls = extractUrls(body);

      const dueTag = tags.find((t) => t.name === 'due' && t.value);
      const dueDate = dueTag?.value ? resolveRelativeDate(dueTag.value, now) ?? undefined : undefined;
      const isOverdue = Boolean(status === 'pending' && dueDate && dueDate < todayStr);
      const isDueToday = Boolean(dueDate && dueDate === todayStr);

      let priority: 'critical' | 'high' | 'low' | undefined;
      if (tags.some((t) => t.name === 'critical')) priority = 'critical';
      else if (tags.some((t) => t.name === 'high')) priority = 'high';
      else if (tags.some((t) => t.name === 'low')) priority = 'low';

      const isToday = tags.some((t) => t.name === 'today') || isDueToday;

      parsed.push({
        lineIndex: i,
        raw,
        indent,
        kind: 'task',
        status,
        text: body,
        projectPath: inArchive ? ['Archive'] : projectStack.map((p) => p.name),
        tags,
        dueDate,
        isOverdue,
        isDueToday,
        priority,
        isToday,
        inArchive,
        urls,
      });
      continue;
    }

    // Check project header
    if (isProjectLine(raw)) {
      while (
        projectStack.length > 0 &&
        projectStack[projectStack.length - 1].indent >= indent
      ) {
        projectStack.pop();
      }
      const tags = extractTags(trimmed);
      const cleanName = trimmed
        .replace(/(?:\s+@[a-zA-Z0-9_-]+(?:\([^)]*\))?)+\s*$/, '')
        .replace(/:$/, '')
        .trim();

      if (!inArchive) {
        projectStack.push({ name: cleanName, indent });
      }

      parsed.push({
        lineIndex: i,
        raw,
        indent,
        kind: 'project',
        text: cleanName,
        projectPath: inArchive ? ['Archive', cleanName] : projectStack.map((p) => p.name),
        tags,
        inArchive,
        urls: extractUrls(trimmed),
      });
      continue;
    }

    // Otherwise: note / separator line
    parsed.push({
      lineIndex: i,
      raw,
      indent,
      kind: 'note',
      text: trimmed,
      projectPath: inArchive ? ['Archive'] : projectStack.map((p) => p.name),
      tags: extractTags(trimmed),
      inArchive,
      urls: extractUrls(trimmed),
    });
  }

  return parsed;
}

export function getTodoDocumentStats(content: string, now: Date = new Date()): TodoDocumentStats {
  const lines = parseTodoDocument(content, now);
  let total = 0;
  let pending = 0;
  let done = 0;
  let cancelled = 0;
  let overdue = 0;
  let today = 0;
  const tagCounts = new Map<string, number>();

  for (const line of lines) {
    if (line.kind === 'task') {
      total++;
      if (line.status === 'pending') pending++;
      else if (line.status === 'done') done++;
      else if (line.status === 'cancelled') cancelled++;
      if (line.isOverdue) overdue++;
      if (line.isToday && line.status === 'pending') today++;

      const seenOnLine = new Set<string>();
      for (const tag of line.tags) {
        if (!seenOnLine.has(tag.name)) {
          seenOnLine.add(tag.name);
          tagCounts.set(tag.name, (tagCounts.get(tag.name) ?? 0) + 1);
        }
      }
    }
  }

  // Compute project sections & their ranges/stats
  const projects: ProjectStats[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.kind !== 'project' && line.kind !== 'archive_header') continue;

    // Find endLineIndex: continues until next archive_header, archive separator (if not in archive),
    // or another project with indent <= this project's indent
    let endLineIndex = lines.length - 1;
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j];
      if (line.kind !== 'archive_header' && (next.kind === 'archive_header' || isArchiveSeparator(next.raw))) {
        endLineIndex = j - 1;
        break;
      }
      if (next.kind === 'project' && next.indent <= line.indent) {
        endLineIndex = j - 1;
        break;
      }
    }
    // Trim trailing blank lines from section
    while (endLineIndex > i && lines[endLineIndex].kind === 'blank') {
      endLineIndex--;
    }

    let pTotal = 0;
    let pPending = 0;
    let pDone = 0;
    let pCancelled = 0;
    for (let k = i + 1; k <= endLineIndex; k++) {
      const child = lines[k];
      if (child.kind === 'task') {
        pTotal++;
        if (child.status === 'pending') pPending++;
        else if (child.status === 'done') pDone++;
        else if (child.status === 'cancelled') pCancelled++;
      }
    }

    projects.push({
      lineIndex: i,
      name: line.text,
      indent: line.indent,
      endLineIndex,
      total: pTotal,
      pending: pPending,
      done: pDone,
      cancelled: pCancelled,
      inArchive: line.inArchive,
    });
  }

  const tags = Array.from(tagCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    total,
    pending,
    done,
    cancelled,
    overdue,
    today,
    tags,
    projects,
  };
}

function stripStatusTimestampTags(text: string): string {
  return text
    .replace(/\s*@done(?:\([^)]*\))?/gi, '')
    .replace(/\s*@cancelled(?:\([^)]*\))?/gi, '')
    .replace(/\s*@lasted(?:\([^)]*\))?/gi, '')
    .replace(/\s*@wasted(?:\([^)]*\))?/gi, '')
    .replace(/\s+$/, '');
}

function parsePlainTasksDateTime(raw: string): Date | null {
  const m = raw
    .trim()
    .match(/^(\d{2,4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!m) return null;
  let y = parseInt(m[1], 10);
  if (y < 100) y += 2000;
  const mo = parseInt(m[2], 10) - 1;
  const d = parseInt(m[3], 10);
  const h = m[4] ? parseInt(m[4], 10) : 0;
  const mi = m[5] ? parseInt(m[5], 10) : 0;
  const dt = new Date(y, mo, d, h, mi);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatDuration(totalMs: number): string {
  const totalMinutes = Math.max(0, Math.round(totalMs / 60000));
  if (totalMinutes < 1) return '<1m';
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0) parts.push(`${mins}m`);
  return parts.join('') || '<1m';
}

function computeElapsedTag(tags: ParsedTaskTag[], now: Date, tagName: 'lasted' | 'wasted'): string {
  const startedTag = tags.find((t) => t.name === 'started' && t.value);
  if (!startedTag?.value) return '';
  const startDt = parsePlainTasksDateTime(startedTag.value);
  if (!startDt) return '';

  const toggles = tags
    .filter((t) => t.name === 'toggle' && t.value)
    .map((t) => parsePlainTasksDateTime(t.value!))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());

  let elapsedMs = 0;
  let segmentStart: Date | null = startDt;
  for (const t of toggles) {
    if (segmentStart) {
      if (t.getTime() >= segmentStart.getTime()) {
        elapsedMs += t.getTime() - segmentStart.getTime();
      }
      segmentStart = null; // paused
    } else {
      segmentStart = t; // resumed
    }
  }
  if (segmentStart && now.getTime() >= segmentStart.getTime()) {
    elapsedMs += now.getTime() - segmentStart.getTime();
  }

  return ` @${tagName}(${formatDuration(elapsedMs)})`;
}

export interface ToggleOptions {
  autoTimestamp?: boolean;
  now?: Date;
}

export function toggleTaskDone(
  content: string,
  lineIndex: number,
  options: ToggleOptions = {}
): string {
  const lines = content.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return content;

  const autoTimestamp = options.autoTimestamp ?? true;
  const now = options.now ?? new Date();
  const raw = lines[lineIndex];
  const indent = getLeadingWhitespace(raw);

  const parsed = parseTodoDocument(content, now)[lineIndex];
  if (!parsed) return content;

  if (parsed.kind === 'task') {
    const cleanBody = stripStatusTimestampTags(parsed.text);
    if (parsed.status === 'done') {
      lines[lineIndex] = `${indent}${SYMBOLS.pending} ${cleanBody}`;
    } else {
      const stamp = autoTimestamp ? ` @done(${formatTimestamp(now)})` : '';
      const elapsed = autoTimestamp ? computeElapsedTag(parsed.tags, now, 'lasted') : '';
      lines[lineIndex] = `${indent}${SYMBOLS.done} ${cleanBody}${stamp}${elapsed}`;
    }
    return lines.join('\n');
  }

  // If plain text line, convert to done task
  if (parsed.kind === 'note' && parsed.text) {
    const stamp = autoTimestamp ? ` @done(${formatTimestamp(now)})` : '';
    lines[lineIndex] = `${indent}${SYMBOLS.done} ${parsed.text}${stamp}`;
    return lines.join('\n');
  }

  return content;
}

export function toggleTaskCancelled(
  content: string,
  lineIndex: number,
  options: ToggleOptions = {}
): string {
  const lines = content.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return content;

  const autoTimestamp = options.autoTimestamp ?? true;
  const now = options.now ?? new Date();
  const raw = lines[lineIndex];
  const indent = getLeadingWhitespace(raw);

  const parsed = parseTodoDocument(content, now)[lineIndex];
  if (!parsed) return content;

  if (parsed.kind === 'task') {
    const cleanBody = stripStatusTimestampTags(parsed.text);
    if (parsed.status === 'cancelled') {
      lines[lineIndex] = `${indent}${SYMBOLS.pending} ${cleanBody}`;
    } else {
      const stamp = autoTimestamp ? ` @cancelled(${formatTimestamp(now)})` : '';
      const elapsed = autoTimestamp ? computeElapsedTag(parsed.tags, now, 'wasted') : '';
      lines[lineIndex] = `${indent}${SYMBOLS.cancelled} ${cleanBody}${stamp}${elapsed}`;
    }
    return lines.join('\n');
  }

  if (parsed.kind === 'note' && parsed.text) {
    const stamp = autoTimestamp ? ` @cancelled(${formatTimestamp(now)})` : '';
    lines[lineIndex] = `${indent}${SYMBOLS.cancelled} ${parsed.text}${stamp}`;
    return lines.join('\n');
  }

  return content;
}

export interface TabCompletionResult {
  content: string;
  caret: number;
}

const SIMPLE_TAB_SNIPPETS: Record<string, string> = {
  t: '@today',
  c: '@critical',
  h: '@high',
  l: '@low',
  '--': SECTION_SEPARATOR,
};

const PAREN_TAB_SNIPPETS: Record<string, string> = {
  d: 'due',
  s: 'started',
  cr: 'created',
  tg: 'toggle',
  est: 'est',
};

/**
 * Applies Sublime PlainTasks Tab-completion rules at the given caret offset.
 * Returns null if no PlainTasks snippet applies (so caller can indent normally).
 */
export function applyPlainTasksTabCompletion(
  content: string,
  pos: number,
  now: Date = new Date()
): TabCompletionResult | null {
  const before = content.slice(0, pos);
  const after = content.slice(pos);

  // 1. Caret inside `@(due|started|created|toggle|est)(...)` right before `)` or inside parens
  const openTagMatch = before.match(/@(due|started|created|toggle|est)\(([^()\n]*)$/i);
  if (openTagMatch && after.startsWith(')')) {
    const tagName = openTagMatch[1].toLowerCase();
    const inner = openTagMatch[2].trim();
    const prefixStart = before.length - openTagMatch[0].length;
    const prefix = before.slice(0, prefixStart);
    const restAfterClose = after.slice(1); // consume ')'

    if (inner === '') {
      if (tagName === 'due') {
        const filled = `@due(${formatDateYMD(now)})`;
        return {
          content: `${prefix}${filled}${restAfterClose}`,
          caret: prefix.length + filled.length,
        };
      }
      if (tagName === 'started' || tagName === 'created' || tagName === 'toggle') {
        const filled = `@${tagName}(${formatTimestamp(now)})`;
        return {
          content: `${prefix}${filled}${restAfterClose}`,
          caret: prefix.length + filled.length,
        };
      }
      // @est() -> jump past ')'
      return {
        content,
        caret: pos + 1,
      };
    }

    // Non-empty inner value: expand relative date if applicable and jump caret after ')'
    if (tagName === 'due' || tagName === 'started' || tagName === 'created' || tagName === 'toggle') {
      const resolved = resolveRelativeDate(inner, now);
      if (resolved) {
        const filled = `@${tagName}(${resolved})`;
        return {
          content: `${prefix}${filled}${restAfterClose}`,
          caret: prefix.length + filled.length,
        };
      }
    }
    return {
      content,
      caret: pos + 1,
    };
  }

  // 2. Trigger token immediately before caret (preceded by start of line or whitespace)
  const tokenMatch = before.match(/(^|[\s])(--|cr|tg|est|t|c|h|l|d|s)$/);
  if (tokenMatch) {
    const trigger = tokenMatch[2];
    const replaceStart = before.length - trigger.length;
    const head = before.slice(0, replaceStart);

    if (trigger in SIMPLE_TAB_SNIPPETS) {
      const replacement = SIMPLE_TAB_SNIPPETS[trigger];
      return {
        content: `${head}${replacement}${after}`,
        caret: head.length + replacement.length,
      };
    }

    if (trigger in PAREN_TAB_SNIPPETS) {
      const tagName = PAREN_TAB_SNIPPETS[trigger];
      const replacement = `@${tagName}()`;
      return {
        content: `${head}${replacement}${after}`,
        caret: head.length + tagName.length + 2, // inside parentheses
      };
    }
  }

  // 3. Fallback: if shorthand dates exist elsewhere in the document, expand them
  const expanded = expandDatesInText(content, now);
  if (expanded !== content) {
    const beforeExpanded = expandDatesInText(before, now);
    return {
      content: expanded,
      caret: beforeExpanded.length,
    };
  }

  return null;
}

export function createNewTaskAtLine(
  content: string,
  lineIndex: number
): { content: string; targetLine: number; targetColumn: number } {
  const lines = content.split(/\r?\n/);
  const clamped = Math.max(0, Math.min(lineIndex, lines.length - 1));
  const raw = lines[clamped] ?? '';
  const parsed = parseTodoDocument(content)[clamped];

  if (!parsed || parsed.kind === 'blank') {
    // Inherit indent from nearest preceding non-blank line
    let indent = getLeadingWhitespace(raw);
    for (let i = clamped - 1; i >= 0; i--) {
      if (lines[i].trim()) {
        const prevIndent = getLeadingWhitespace(lines[i]);
        indent = isProjectLine(lines[i]) ? `${prevIndent}  ` : prevIndent;
        break;
      }
    }
    const newLine = `${indent}${SYMBOLS.pending} `;
    lines[clamped] = newLine;
    return {
      content: lines.join('\n'),
      targetLine: clamped,
      targetColumn: newLine.length,
    };
  }

  if (parsed.kind === 'project' || parsed.kind === 'archive_header') {
    const indent = `${getLeadingWhitespace(raw)}  `;
    const newLine = `${indent}${SYMBOLS.pending} `;
    lines.splice(clamped + 1, 0, newLine);
    return {
      content: lines.join('\n'),
      targetLine: clamped + 1,
      targetColumn: newLine.length,
    };
  }

  if (parsed.kind === 'task') {
    const indent = getLeadingWhitespace(raw);
    const newLine = `${indent}${SYMBOLS.pending} `;
    lines.splice(clamped + 1, 0, newLine);
    return {
      content: lines.join('\n'),
      targetLine: clamped + 1,
      targetColumn: newLine.length,
    };
  }

  // Plain note line -> convert into a pending task
  const indent = getLeadingWhitespace(raw);
  const converted = `${indent}${SYMBOLS.pending} ${parsed.text}`;
  lines[clamped] = converted;
  return {
    content: lines.join('\n'),
    targetLine: clamped,
    targetColumn: converted.length,
  };
}

/**
 * PlainTasks Archive (⌘⇧A):
 * Moves all completed (✔) and cancelled (✘) tasks outside Archive:
 * along with their indented child notes into an `Archive:` section at the bottom,
 * appending `@project(Parent / Child)` when applicable.
 */
export function archiveCompletedTasks(content: string): {
  content: string;
  archivedCount: number;
} {
  const lines = content.split(/\r?\n/);
  const parsed = parseTodoDocument(content);

  const toArchiveBlocks: string[][] = [];
  const removeIndices = new Set<number>();

  let i = 0;
  while (i < parsed.length) {
    const line = parsed[i];
    if (
      !line.inArchive &&
      line.kind === 'task' &&
      (line.status === 'done' || line.status === 'cancelled')
    ) {
      const taskIndent = line.indent;
      const block: string[] = [];

      // Normalize task indent to 2 spaces inside Archive
      let archivedLine = `  ${line.raw.trim()}`;
      const hasProjectTag = line.tags.some((t) => t.name === 'project');
      if (!hasProjectTag && line.projectPath.length > 0) {
        archivedLine += ` @project(${line.projectPath.join(' / ')})`;
      }
      block.push(archivedLine);
      removeIndices.add(i);

      // Include indented sub-notes directly underneath this completed task
      let j = i + 1;
      while (j < parsed.length) {
        const sub = parsed[j];
        if (sub.inArchive) break;
        if (sub.kind === 'note' && sub.indent > taskIndent && !isArchiveSeparator(sub.raw)) {
          block.push(`    ${sub.raw.trim()}`);
          removeIndices.add(j);
          j++;
        } else {
          break;
        }
      }
      toArchiveBlocks.push(block);
      i = j;
      continue;
    }
    i++;
  }

  if (toArchiveBlocks.length === 0) {
    return { content, archivedCount: 0 };
  }

  const remaining = lines.filter((_, idx) => !removeIndices.has(idx));

  // Find existing Archive: header
  const archiveHeaderIdx = remaining.findIndex((l) => isArchiveHeader(l));
  const flattenedArchived = toArchiveBlocks.flat();

  if (archiveHeaderIdx !== -1) {
    // Insert right after Archive: header (most recent archived tasks at top of Archive)
    remaining.splice(archiveHeaderIdx + 1, 0, ...flattenedArchived);
  } else {
    // Trim trailing blank lines before appending separator + Archive:
    while (remaining.length > 0 && remaining[remaining.length - 1].trim() === '') {
      remaining.pop();
    }
    if (remaining.length > 0) {
      remaining.push('');
    }
    remaining.push(ARCHIVE_SEPARATOR);
    remaining.push('Archive:');
    remaining.push(...flattenedArchived);
  }

  return {
    content: remaining.join('\n'),
    archivedCount: toArchiveBlocks.length,
  };
}

/**
 * Returns a boolean visibility array for each line when filtering by tags.
 * Keeps matching tasks plus their ancestor project headers.
 */
export function filterTodoLinesByTags(
  lines: ParsedTodoLine[],
  activeTags: string[]
): boolean[] {
  if (activeTags.length === 0) {
    return lines.map(() => true);
  }
  const wanted = new Set(activeTags.map((t) => t.toLowerCase()));
  const visible = lines.map(() => false);

  // Track nearest ancestor project line indices by indent
  const projectLineStack: { lineIndex: number; indent: number }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.kind === 'archive_header') {
      projectLineStack.length = 0;
      projectLineStack.push({ lineIndex: i, indent: -1 });
      continue;
    }
    if (line.kind === 'project') {
      while (
        projectLineStack.length > 0 &&
        projectLineStack[projectLineStack.length - 1].indent >= line.indent
      ) {
        projectLineStack.pop();
      }
      projectLineStack.push({ lineIndex: i, indent: line.indent });
      continue;
    }
    if (line.kind === 'task') {
      const lineTagNames = new Set(line.tags.map((t) => t.name));
      const matchesAll = Array.from(wanted).every((w) => lineTagNames.has(w));
      if (matchesAll) {
        visible[i] = true;
        for (const proj of projectLineStack) {
          visible[proj.lineIndex] = true;
        }
      }
    }
  }

  return visible;
}

export const SAMPLE_TODO_TEMPLATE = `Release Checklist:
  ☐ Review open pull requests @high @today
  ☐ Write release notes @due(+2)
  ☐ Update changelog and tag v1.0 @due(+5)
  ✔ Set up automated CI pipeline @done(2026-12-01 10:15)

Backlog:
  ☐ Explore keyboard shortcut customization @low @ux
  ✘ Legacy XML exporter @cancelled(2026-12-02 14:30)
`;
