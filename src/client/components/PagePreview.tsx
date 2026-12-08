import React, { useState } from 'react';
import katex from 'katex';
import { Check, Copy } from 'lucide-react';
import {
  isArchiveSeparator,
  parseTodoDocument,
  toggleTaskDone,
} from '../../shared/plaintasks';
import type { Cell, CodeTheme, PageDetail } from '../../shared/types';
import { resolveLanguageOption } from '../utils/codemirrorThemes';
import { renderMarkdownToSafeHtml, sanitizeRichHtml } from '../utils/markdown';
import { CodeMirrorBox } from './cells/CodeMirrorBox';
import { MermaidSvg } from './cells/DiagramCell';
import { renderPlainTaskRichText } from './cells/TodoCell';

interface PagePreviewProps {
  page: PageDetail;
  codeTheme: CodeTheme;
  isDark: boolean;
  autoTimestamp: boolean;
  hideHeader?: boolean;
  singleCellIndex?: number;
  onUpdateCellContent?: (cellId: string, nextContent: string) => void;
  onNavigatePage?: (pageIdOrTitle: string, byTitle?: boolean) => void;
}

const PreviewCodeCell: React.FC<{
  content: string;
  language: string;
  codeTheme: CodeTheme;
}> = ({ content, language, codeTheme }) => {
  const [copied, setCopied] = useState(false);
  const langOpt = resolveLanguageOption(language || 'plaintext');

  return (
    <div
      style={{
        marginBottom: 18,
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '4px 10px',
          background: 'var(--bg-cell-header)',
          borderBottom: '1px solid var(--border)',
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--text-muted)',
          letterSpacing: '0.03em',
        }}
      >
        <span>{langOpt.label}</span>
        <button
          type="button"
          className="icon-btn no-print"
          style={{ padding: '2px 6px', fontSize: 11 }}
          onClick={async () => {
            await navigator.clipboard.writeText(content);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1400);
          }}
          title="Copy code"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <CodeMirrorBox
        value={content}
        language={language || 'plaintext'}
        theme={codeTheme}
        showLineNumbers
        readOnly
      />
    </div>
  );
};

export const PagePreview: React.FC<PagePreviewProps> = ({
  page,
  codeTheme,
  isDark,
  autoTimestamp,
  hideHeader = false,
  singleCellIndex,
  onUpdateCellContent,
  onNavigatePage,
}) => {
  const handleLinkClick = (e: React.MouseEvent<HTMLDivElement>) => {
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
    } else if (href.startsWith('sheaf://title/')) {
      e.preventDefault();
      onNavigatePage?.(decodeURIComponent(href.replace('sheaf://title/', '')), true);
    }
  };

  const renderCell = (cell: Cell) => {
    switch (cell.type) {
      case 'text':
        return (
          <div
            key={cell.id}
            style={{ marginBottom: 18 }}
            onClick={handleLinkClick}
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(cell.content) }}
          />
        );

      case 'markdown':
        return (
          <div
            key={cell.id}
            style={{ marginBottom: 18 }}
            onClick={handleLinkClick}
            dangerouslySetInnerHTML={{ __html: renderMarkdownToSafeHtml(cell.content) }}
          />
        );

      case 'code':
        return (
          <PreviewCodeCell
            key={cell.id}
            content={cell.content}
            language={cell.language}
            codeTheme={codeTheme}
          />
        );

      case 'latex': {
        let html = '';
        try {
          html = katex.renderToString(cell.content.trim(), {
            displayMode: true,
            throwOnError: false,
            strict: false,
          });
        } catch {
          html = cell.content;
        }
        return (
          <div
            key={cell.id}
            style={{ margin: '18px 0', textAlign: 'center', overflowX: 'auto' }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }

      case 'diagram':
        return (
          <div
            key={cell.id}
            style={{
              margin: '18px 0',
              padding: 14,
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <MermaidSvg code={cell.content} isDark={isDark} />
          </div>
        );

      case 'todo': {
        const lines = parseTodoDocument(cell.content);
        return (
          <div
            key={cell.id}
            style={{
              margin: '18px 0',
              padding: '12px 14px',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-list)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.9em',
            }}
          >
            {lines.map((line) => {
              if (line.kind === 'blank') return <div key={line.lineIndex} style={{ height: 6 }} />;
              if (line.kind === 'project' || line.kind === 'archive_header') {
                return (
                  <div
                    key={line.lineIndex}
                    style={{
                      fontWeight: 700,
                      marginTop: 6,
                      paddingLeft: line.indent * 10,
                    }}
                  >
                    {line.text}:
                  </div>
                );
              }
              if (line.kind === 'task') {
                const sym = line.status === 'done' ? '✔' : line.status === 'cancelled' ? '✘' : '☐';
                return (
                  <div
                    key={line.lineIndex}
                    className="todo-row"
                    style={{ paddingLeft: line.indent * 10 + 4 }}
                  >
                    <button
                      type="button"
                      className={`todo-check-btn ${line.status}`}
                      onClick={() => {
                        if (!onUpdateCellContent) return;
                        onUpdateCellContent(
                          cell.id,
                          toggleTaskDone(cell.content, line.lineIndex, { autoTimestamp })
                        );
                      }}
                    >
                      {sym}
                    </button>
                    <div className={`todo-task-text ${line.status}`}>
                      {renderPlainTaskRichText(line.text, line)}
                    </div>
                  </div>
                );
              }
              if (isArchiveSeparator(line.raw)) {
                return (
                  <hr
                    key={line.lineIndex}
                    style={{ border: 'none', borderTop: '1px dashed var(--border-strong)', margin: '8px 0' }}
                  />
                );
              }
              return (
                <div
                  key={line.lineIndex}
                  style={{
                    paddingLeft: line.indent * 10 + 22,
                    color: 'var(--text-muted)',
                    fontStyle: 'italic',
                  }}
                >
                  {line.text}
                </div>
              );
            })}
          </div>
        );
      }
    }
  };

  const cellsToRender =
    singleCellIndex !== undefined ? page.cells.slice(singleCellIndex, singleCellIndex + 1) : page.cells;

  return (
    <div className="rendered-prose">
      {!hideHeader && (
        <div
          style={{
            borderBottom: '1px solid var(--border)',
            paddingBottom: 14,
            marginBottom: 22,
          }}
        >
          <h1 style={{ margin: '0 0 6px' }}>{page.title || 'Untitled Page'}</h1>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span>Book: {page.bookName}</span>
            <span>·</span>
            <span>Updated {new Date(page.updatedAt).toLocaleString()}</span>
          </div>
          {page.tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {page.tags.map((tag) => (
                <span key={tag} className="tag-pill">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {cellsToRender.map(renderCell)}
    </div>
  );
};
