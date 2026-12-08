import React, { useRef, useState } from 'react';
import { Eye, EyeOff, Image as ImageIcon, Link2 } from 'lucide-react';
import type { CodeTheme, PageSummary } from '../../../shared/types';
import { api } from '../../api';
import { renderMarkdownToSafeHtml } from '../../utils/markdown';
import { CodeMirrorBox } from './CodeMirrorBox';

interface MarkdownCellProps {
  pageId: string;
  value: string;
  codeTheme: CodeTheme;
  allPages: PageSummary[];
  showInlinePreviewDefault?: boolean;
  onChange: (value: string) => void;
  onNavigatePage?: (pageIdOrTitle: string, byTitle?: boolean) => void;
  onNotify?: (msg: string) => void;
}

export const MarkdownCell: React.FC<MarkdownCellProps> = ({
  pageId,
  value,
  codeTheme,
  allPages,
  showInlinePreviewDefault = false,
  onChange,
  onNavigatePage,
  onNotify,
}) => {
  const [showPreview, setShowPreview] = useState(showInlinePreviewDefault);
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleAttachFile = async (file: File) => {
    try {
      const att = await api.uploadAttachment(file, pageId);
      const mdSnippet = file.type.startsWith('image/')
        ? `\n![${att.filename}](${att.url})\n`
        : `\n[${att.filename}](${att.url})\n`;
      onChange(`${value}${mdSnippet}`);
      onNotify?.(`Attached "${att.filename}" into SQLite database`);
    } catch (err) {
      onNotify?.(`Upload failed: ${(err as Error).message}`);
    }
  };

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest('a');
    if (!anchor) return;
    const targetTitle = anchor.getAttribute('data-sheaf-title');
    const targetId = anchor.getAttribute('data-sheaf-page-id');
    const href = anchor.getAttribute('href') || '';
    if (targetId) {
      e.preventDefault();
      onNavigatePage?.(targetId, false);
    } else if (targetTitle) {
      e.preventDefault();
      onNavigatePage?.(targetTitle, true);
    } else if (href.startsWith('sheaf://page/')) {
      e.preventDefault();
      onNavigatePage?.(href.replace('sheaf://page/', ''), false);
    }
  };

  return (
    <div>
      <div className="richtext-toolbar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="icon-btn"
            title="Attach image or file (stored inside SQLite)"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImageIcon size={13} />
            <span>Attach</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) await handleAttachFile(f);
              e.target.value = '';
            }}
          />
          <div className="dropdown-wrap">
            <button
              type="button"
              className="icon-btn"
              title="Insert internal link to another page"
              onClick={() => setShowLinkPicker((v) => !v)}
            >
              <Link2 size={13} />
              <span>Link Page</span>
            </button>
            {showLinkPicker && (
              <div className="dropdown-menu left" style={{ maxHeight: 240, overflowY: 'auto' }}>
                {allPages.filter((p) => p.id !== pageId).slice(0, 20).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      onChange(`${value}${value && !value.endsWith(' ') ? ' ' : ''}[[${p.title}]]`);
                      setShowLinkPicker(false);
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.title}
                    </span>
                  </button>
                ))}
                {allPages.filter((p) => p.id !== pageId).length === 0 && (
                  <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
                    No other pages yet
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          className={`icon-btn ${showPreview ? 'active' : ''}`}
          onClick={() => setShowPreview((v) => !v)}
          title="Toggle inline Markdown preview"
        >
          {showPreview ? <EyeOff size={13} /> : <Eye size={13} />}
          <span>{showPreview ? 'Hide Preview' : 'Preview'}</span>
        </button>
      </div>

      <CodeMirrorBox
        value={value}
        language="markdown"
        theme={codeTheme}
        showLineNumbers={false}
        minHeight={100}
        placeholder="Write Markdown... Supports GFM, $LaTeX$, and [[Page Links]]"
        onChange={onChange}
      />

      {showPreview && (
        <div
          className="cell-preview-box rendered-prose"
          onClick={handlePreviewClick}
          dangerouslySetInnerHTML={{ __html: renderMarkdownToSafeHtml(value) }}
        />
      )}
    </div>
  );
};
