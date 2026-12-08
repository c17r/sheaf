import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Layers, ScrollText, X } from 'lucide-react';
import type { CodeTheme, PageDetail } from '../../shared/types';
import { PagePreview } from './PagePreview';

interface PresentationModalProps {
  page: PageDetail;
  codeTheme: CodeTheme;
  isDark: boolean;
  autoTimestamp: boolean;
  onUpdateCellContent: (cellId: string, nextContent: string) => void;
  onClose: () => void;
}

export const PresentationModal: React.FC<PresentationModalProps> = ({
  page,
  codeTheme,
  isDark,
  autoTimestamp,
  onUpdateCellContent,
  onClose,
}) => {
  const [slideMode, setSlideMode] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);

  const totalSlides = Math.max(1, page.cells.length);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (slideMode && (e.key === 'ArrowRight' || e.key === ' ')) {
        e.preventDefault();
        setSlideIdx((i) => Math.min(totalSlides - 1, i + 1));
      } else if (slideMode && e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, slideMode, totalSlides]);

  return (
    <div className="presentation-overlay">
      <div className="presentation-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <strong>{page.title}</strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{page.bookName}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="segmented-control">
            <button
              type="button"
              className={`segmented-btn ${!slideMode ? 'active' : ''}`}
              onClick={() => setSlideMode(false)}
            >
              <ScrollText size={13} /> Continuous
            </button>
            <button
              type="button"
              className={`segmented-btn ${slideMode ? 'active' : ''}`}
              onClick={() => setSlideMode(true)}
            >
              <Layers size={13} /> Cell Slides
            </button>
          </div>

          {slideMode && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={14} />
              </button>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', minWidth: 50, textAlign: 'center' }}>
                {slideIdx + 1} / {totalSlides}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={slideIdx >= totalSlides - 1}
                onClick={() => setSlideIdx((i) => Math.min(totalSlides - 1, i + 1))}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}

          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} /> Exit (Esc)
          </button>
        </div>
      </div>

      <div className="presentation-stage">
        <div className="presentation-content">
          <PagePreview
            page={page}
            codeTheme={codeTheme}
            isDark={isDark}
            autoTimestamp={autoTimestamp}
            hideHeader={slideMode && slideIdx > 0}
            singleCellIndex={slideMode ? slideIdx : undefined}
            onUpdateCellContent={onUpdateCellContent}
          />
        </div>
      </div>
    </div>
  );
};
