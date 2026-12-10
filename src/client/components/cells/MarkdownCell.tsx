import React from 'react';
import type { CodeTheme } from '../../../shared/types';
import { renderMarkdownToSafeHtml } from '../../utils/markdown';
import { CodeMirrorBox } from './CodeMirrorBox';

interface MarkdownCellProps {
  value: string;
  codeTheme: CodeTheme;
  showPreview: boolean;
  onChange: (value: string) => void;
  onNavigatePage?: (pageIdOrTitle: string, byTitle?: boolean) => void;
  onNavigateEdge?: (direction: 'up' | 'down') => void;
}

export const MarkdownCell: React.FC<MarkdownCellProps> = ({
  value,
  codeTheme,
  showPreview,
  onChange,
  onNavigatePage,
  onNavigateEdge,
}) => {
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
      <CodeMirrorBox
        value={value}
        language="markdown"
        theme={codeTheme}
        showLineNumbers={false}
        placeholder="Write Markdown... Supports GFM, $LaTeX$, and [[Page Links]]"
        onChange={onChange}
        onNavigateEdge={onNavigateEdge}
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
