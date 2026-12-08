import React, { useEffect, useRef, useState } from 'react';

interface PaneResizerProps {
  label: string;
  onDragDelta: (deltaX: number) => void;
  onReset: () => void;
}

export const PaneResizer: React.FC<PaneResizerProps> = ({
  label,
  onDragDelta,
  onReset,
}) => {
  const [dragging, setDragging] = useState(false);
  const lastXRef = useRef(0);
  const onDragDeltaRef = useRef(onDragDelta);
  onDragDeltaRef.current = onDragDelta;

  useEffect(() => {
    if (!dragging) return;

    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - lastXRef.current;
      lastXRef.current = e.clientX;
      if (dx !== 0) {
        onDragDeltaRef.current(dx);
      }
    };

    const onMouseUp = () => {
      setDragging(false);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [dragging]);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      tabIndex={0}
      title={`${label} (double-click to reset)`}
      className={`pane-resizer no-print ${dragging ? 'dragging' : ''}`}
      onMouseDown={(e) => {
        e.preventDefault();
        lastXRef.current = e.clientX;
        setDragging(true);
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onDragDelta(-16);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onDragDelta(16);
        } else if (e.key === 'Home') {
          e.preventDefault();
          onReset();
        }
      }}
    />
  );
};
