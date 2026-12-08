import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import {
  ALL_CODE_LANGUAGES,
  POPULAR_LANGUAGE_IDS,
  resolveLanguageOption,
} from '../../utils/codemirrorThemes';

interface LanguagePickerProps {
  value: string;
  onChange: (langId: string) => void;
}

export const LanguagePicker: React.FC<LanguagePickerProps> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const current = useMemo(() => resolveLanguageOption(value), [value]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    window.requestAnimationFrame(() => inputRef.current?.focus());

    const onClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onClickOutside);
    return () => window.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  const { popular, rest } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const popSet = new Set(POPULAR_LANGUAGE_IDS);
      const popList = POPULAR_LANGUAGE_IDS.map((id) =>
        ALL_CODE_LANGUAGES.find((l) => l.id === id)
      ).filter((x): x is NonNullable<typeof x> => Boolean(x));
      const otherList = ALL_CODE_LANGUAGES.filter((l) => !popSet.has(l.id));
      return { popular: popList, rest: otherList };
    }

    const filtered = ALL_CODE_LANGUAGES.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        l.id.includes(q) ||
        l.aliases.some((a) => a.toLowerCase().includes(q))
    );
    return { popular: filtered, rest: [] };
  }, [query]);

  const select = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="dropdown-wrap">
      <button
        type="button"
        className="cell-lang-select"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
        onClick={() => setOpen((v) => !v)}
        aria-label="Code language"
        title="Select syntax highlighting language (143 languages)"
      >
        <span>{current.label}</span>
        <ChevronDown size={11} style={{ opacity: 0.65 }} />
      </button>

      {open && (
        <div
          className="dropdown-menu left"
          style={{ width: 230, padding: 6, maxHeight: 320, display: 'flex', flexDirection: 'column' }}
        >
          <div className="search-box" style={{ marginBottom: 6 }}>
            <Search size={12} />
            <input
              ref={inputRef}
              type="text"
              className="search-input"
              style={{ padding: '4px 8px 4px 26px', fontSize: 12 }}
              placeholder={`Filter ${ALL_CODE_LANGUAGES.length} languages...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setOpen(false);
                } else if (e.key === 'Enter' && popular[0]) {
                  e.preventDefault();
                  select(popular[0].id);
                }
              }}
            />
          </div>

          <div style={{ overflowY: 'auto', flex: 1 }}>
            {!query.trim() && (
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  color: 'var(--text-faint)',
                  padding: '2px 8px 4px',
                }}
              >
                Popular
              </div>
            )}
            {popular.map((lang) => (
              <button
                key={lang.id}
                type="button"
                className="dropdown-item"
                style={{
                  padding: '5px 8px',
                  fontSize: 12,
                  fontWeight: lang.id === current.id ? 700 : 400,
                  background: lang.id === current.id ? 'var(--bg-active)' : undefined,
                }}
                onClick={() => select(lang.id)}
              >
                {lang.label}
              </button>
            ))}

            {rest.length > 0 && (
              <>
                <div className="dropdown-divider" />
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: 'var(--text-faint)',
                    padding: '2px 8px 4px',
                  }}
                >
                  All Languages ({rest.length})
                </div>
                {rest.map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    className="dropdown-item"
                    style={{
                      padding: '5px 8px',
                      fontSize: 12,
                      fontWeight: lang.id === current.id ? 700 : 400,
                      background: lang.id === current.id ? 'var(--bg-active)' : undefined,
                    }}
                    onClick={() => select(lang.id)}
                  >
                    {lang.label}
                  </button>
                ))}
              </>
            )}

            {popular.length === 0 && rest.length === 0 && (
              <div style={{ padding: '8px', fontSize: 12, color: 'var(--text-muted)' }}>
                No matching language
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
