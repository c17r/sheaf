import { HighlightStyle, LanguageDescription, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { markdown } from '@codemirror/lang-markdown';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { oneDark } from '@codemirror/theme-one-dark';
import { tags as t } from '@lezer/highlight';
import type { CodeTheme } from '../../shared/types';

export interface CodeLanguageOption {
  id: string;
  label: string;
  aliases: string[];
}

export const POPULAR_LANGUAGE_IDS = [
  'javascript',
  'typescript',
  'tsx',
  'python',
  'rust',
  'go',
  'c++',
  'c',
  'c#',
  'java',
  'kotlin',
  'swift',
  'ruby',
  'php',
  'shell',
  'sql',
  'sqlite',
  'postgresql',
  'html',
  'css',
  'scss',
  'json',
  'yaml',
  'toml',
  'xml',
  'markdown',
  'dockerfile',
  'latex',
  'diff',
  'plaintext',
];

const EXTRA_ALIASES: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  fish: 'shell',
  cpp: 'c++',
  csharp: 'c#',
  cs: 'c#',
  golang: 'go',
  yml: 'yaml',
  md: 'markdown',
  tex: 'latex',
  wasm: 'webassembly',
  plain: 'plaintext',
  text: 'plaintext',
  txt: 'plaintext',
};

const sortedDescriptors = [...languages].sort((a, b) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
);

export const ALL_CODE_LANGUAGES: CodeLanguageOption[] = [
  { id: 'plaintext', label: 'Plain Text', aliases: ['text', 'txt', 'plain'] },
  ...sortedDescriptors.map((d) => ({
    id: d.name.toLowerCase(),
    label: d.name,
    aliases: [...d.alias, ...d.extensions],
  })),
];

function findDescriptor(raw: string): LanguageDescription | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned === 'plaintext' || cleaned === 'text' || cleaned === 'plain' || cleaned === 'txt') {
    return null;
  }
  const normalized = EXTRA_ALIASES[cleaned] ?? cleaned;

  // Exact match by name or alias first (prevents fuzzy traps like "plaintext" -> "LaTeX")
  const exact = LanguageDescription.matchLanguageName(languages, normalized, false);
  if (exact) return exact;

  // Match by file extension if user passed one (e.g. "rs", "kt", "toml")
  const byExt = languages.find(
    (d) => d.extensions.some((ext) => ext.toLowerCase() === normalized)
  );
  if (byExt) return byExt;

  return LanguageDescription.matchLanguageName(languages, normalized, true);
}

export function resolveLanguageOption(raw: string): CodeLanguageOption {
  const cleaned = (raw || 'plaintext').trim().toLowerCase();
  if (!cleaned || cleaned === 'plaintext' || cleaned === 'text' || cleaned === 'plain' || cleaned === 'txt') {
    return ALL_CODE_LANGUAGES[0];
  }
  const desc = findDescriptor(cleaned);
  if (desc) {
    const id = desc.name.toLowerCase();
    return (
      ALL_CODE_LANGUAGES.find((o) => o.id === id) ?? {
        id,
        label: desc.name,
        aliases: [...desc.alias],
      }
    );
  }
  return { id: cleaned, label: raw, aliases: [] };
}

const loadedCache = new Map<string, Extension>();

export async function loadLanguageExtension(lang: string): Promise<Extension> {
  const cleaned = (lang || '').trim().toLowerCase();
  if (!cleaned || cleaned === 'plaintext' || cleaned === 'text' || cleaned === 'plain' || cleaned === 'txt') {
    return [];
  }

  const normalized = EXTRA_ALIASES[cleaned] ?? cleaned;
  if (normalized === 'markdown') {
    const cached = loadedCache.get('markdown');
    if (cached) return cached;
    const ext = markdown({ codeLanguages: languages });
    loadedCache.set('markdown', ext);
    return ext;
  }

  const desc = findDescriptor(normalized);
  if (!desc) return [];

  const cacheKey = desc.name.toLowerCase();
  const cached = loadedCache.get(cacheKey);
  if (cached) return cached;

  const support = await desc.load();
  loadedCache.set(cacheKey, support);
  return support;
}

const githubLightTheme = [
  EditorView.theme(
    {
      '&': { backgroundColor: '#f8fafc', color: '#1e293b' },
      '.cm-content': { caretColor: '#2563eb' },
      '.cm-gutters': { backgroundColor: '#f1f5f9', color: '#94a3b8', borderRight: '1px solid #e2e8f0' },
      '.cm-activeLine': { backgroundColor: '#eff6ff80' },
      '.cm-activeLineGutter': { backgroundColor: '#e2e8f080' },
    },
    { dark: false }
  ),
  syntaxHighlighting(
    HighlightStyle.define([
      { tag: t.keyword, color: '#cf222e', fontWeight: '600' },
      { tag: [t.string, t.special(t.string)], color: '#0a3069' },
      { tag: [t.number, t.bool, t.null], color: '#0550ae' },
      { tag: [t.comment, t.meta], color: '#6e7781', fontStyle: 'italic' },
      { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#8250df' },
      { tag: [t.typeName, t.className], color: '#953800' },
      { tag: [t.operator, t.punctuation], color: '#24292f' },
    ])
  ),
];

const draculaTheme = [
  EditorView.theme(
    {
      '&': { backgroundColor: '#282a36', color: '#f8f8f2' },
      '.cm-content': { caretColor: '#ff79c6' },
      '.cm-gutters': { backgroundColor: '#21222c', color: '#6272a4', borderRight: '1px solid #383a59' },
      '.cm-activeLine': { backgroundColor: '#44475a66' },
      '.cm-activeLineGutter': { backgroundColor: '#44475a' },
    },
    { dark: true }
  ),
  syntaxHighlighting(
    HighlightStyle.define([
      { tag: t.keyword, color: '#ff79c6', fontWeight: '600' },
      { tag: [t.string, t.special(t.string)], color: '#f1fa8c' },
      { tag: [t.number, t.bool, t.null], color: '#bd93f9' },
      { tag: [t.comment, t.meta], color: '#6272a4', fontStyle: 'italic' },
      { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#50fa7b' },
      { tag: [t.typeName, t.className], color: '#8be9fd' },
      { tag: t.variableName, color: '#f8f8f2' },
    ])
  ),
];

const solarizedLightTheme = [
  EditorView.theme(
    {
      '&': { backgroundColor: '#fdf6e3', color: '#586e75' },
      '.cm-content': { caretColor: '#268bd2' },
      '.cm-gutters': { backgroundColor: '#eee8d5', color: '#93a1a1', borderRight: '1px solid #e4ddc8' },
      '.cm-activeLine': { backgroundColor: '#eee8d580' },
    },
    { dark: false }
  ),
  syntaxHighlighting(
    HighlightStyle.define([
      { tag: t.keyword, color: '#859900', fontWeight: '600' },
      { tag: [t.string, t.special(t.string)], color: '#2aa198' },
      { tag: [t.number, t.bool, t.null], color: '#d33682' },
      { tag: [t.comment, t.meta], color: '#93a1a1', fontStyle: 'italic' },
      { tag: [t.function(t.variableName), t.typeName], color: '#268bd2' },
    ])
  ),
];

const solarizedDarkTheme = [
  EditorView.theme(
    {
      '&': { backgroundColor: '#002b36', color: '#93a1a1' },
      '.cm-content': { caretColor: '#268bd2' },
      '.cm-gutters': { backgroundColor: '#073642', color: '#586e75', borderRight: '1px solid #094554' },
      '.cm-activeLine': { backgroundColor: '#07364288' },
    },
    { dark: true }
  ),
  syntaxHighlighting(
    HighlightStyle.define([
      { tag: t.keyword, color: '#859900', fontWeight: '600' },
      { tag: [t.string, t.special(t.string)], color: '#2aa198' },
      { tag: [t.number, t.bool, t.null], color: '#d33682' },
      { tag: [t.comment, t.meta], color: '#586e75', fontStyle: 'italic' },
      { tag: [t.function(t.variableName), t.typeName], color: '#268bd2' },
    ])
  ),
];

export function resolveCodeTheme(
  theme: CodeTheme,
  isDark: boolean
): Exclude<CodeTheme, 'auto'> {
  if (theme === 'auto') {
    return isDark ? 'one-dark' : 'github-light';
  }
  return theme;
}

export function getCodeThemeExtension(theme: CodeTheme, isDark = false): Extension {
  const resolved = resolveCodeTheme(theme, isDark);
  switch (resolved) {
    case 'github-light':
      return githubLightTheme;
    case 'dracula':
      return draculaTheme;
    case 'solarized-light':
      return solarizedLightTheme;
    case 'solarized-dark':
      return solarizedDarkTheme;
    case 'one-dark':
    default:
      return oneDark;
  }
}
