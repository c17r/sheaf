import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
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
  total: number;
  headerExtra?: React.ReactNode;
  onChangeType: (nextType: CellType) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onInsertBelow: () => void;
  onDelete: () => void;
  onDragStart: (index: number) => void;
  onDragOver: (e: React.DragEvent, index: number) => void;
  onDrop: (index: number) => void;
  children: React.ReactNode;
}

export const CellWrapper: React.FC<CellWrapperProps> = ({
  cell,
  index,
  total,
  headerExtra,
  onChangeType,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onInsertBelow,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  children,
}) => {
  return (
    <div
      className={`cell-card cell-type-${cell.type}`}
      data-cell-id={cell.id}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={() => onDrop(index)}
    >
      <div className="cell-header">
        <div className="cell-header-left">
          <span
            className="cell-drag-handle"
            draggable
            onDragStart={() => onDragStart(index)}
            title="Drag to reorder cell"
          >
            <GripVertical size={14} />
          </span>
          <select
            className="cell-type-select"
            value={cell.type}
            onChange={(e) => onChangeType(e.target.value as CellType)}
            aria-label="Cell type"
          >
            {(Object.keys(CELL_TYPE_LABELS) as CellType[]).map((t) => (
              <option key={t} value={t}>
                {CELL_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          {headerExtra}
        </div>
        <div className="cell-header-right">
          <button
            type="button"
            className="icon-btn"
            onClick={onMoveUp}
            disabled={index === 0}
            title="Move cell up"
            style={{ opacity: index === 0 ? 0.35 : 1 }}
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onMoveDown}
            disabled={index === total - 1}
            title="Move cell down"
            style={{ opacity: index === total - 1 ? 0.35 : 1 }}
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onInsertBelow}
            title="Insert cell below"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onDuplicate}
            title="Duplicate cell"
          >
            <Copy size={13} />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            onClick={onDelete}
            title="Delete cell"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <div className="cell-body">{children}</div>
    </div>
  );
};
