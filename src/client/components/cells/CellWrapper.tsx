import React from 'react';
import { GripVertical } from 'lucide-react';
import type { Cell, CellType } from '../../../shared/types';

export const CELL_TYPE_LABELS: Record<CellType, string> = {
  text: 'Rich Text',
  code: 'Code',
  markdown: 'Markdown',
  latex: 'LaTeX',
  diagram: 'Diagram',
  todo: 'To Do (PlainTasks)',
};

interface CellWrapperProps {
  cell: Cell;
  index: number;
  isActive: boolean;
  onActivate: () => void;
  onInsertBelow: () => void;
  onDragStart: (index: number) => void;
  onDragOver: (e: React.DragEvent, index: number) => void;
  onDrop: (index: number) => void;
  children: React.ReactNode;
}

export const CellWrapper: React.FC<CellWrapperProps> = ({
  cell,
  index,
  isActive,
  onActivate,
  onInsertBelow,
  onDragStart,
  onDragOver,
  onDrop,
  children,
}) => {
  return (
    <div
      className={`cell-card cell-type-${cell.type}${isActive ? ' focused' : ''}`}
      data-cell-id={cell.id}
      onMouseDownCapture={onActivate}
      onFocusCapture={onActivate}
      onKeyDownCapture={(e) => {
        if (e.key === 'Enter' && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          e.stopPropagation();
          onInsertBelow();
        }
      }}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={() => onDrop(index)}
    >
      <span
        className="cell-grip-float"
        draggable
        onDragStart={() => onDragStart(index)}
        title="Drag to reorder cell"
      >
        <GripVertical size={13} />
      </span>
      <div className="cell-body">{children}</div>
    </div>
  );
};
