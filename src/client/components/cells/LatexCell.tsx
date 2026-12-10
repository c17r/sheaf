import React from 'react';
import type { CodeTheme } from '../../../shared/types';
import { CodeMirrorBox } from './CodeMirrorBox';

interface LatexCellProps {
  value: string;
  codeTheme: CodeTheme;
  onChange: (value: string) => void;
  onNavigateEdge?: (direction: 'up' | 'down') => void;
}

export const LatexCell: React.FC<LatexCellProps> = ({
  value,
  codeTheme,
  onChange,
  onNavigateEdge,
}) => {
  return (
    <CodeMirrorBox
      value={value}
      language="latex"
      theme={codeTheme}
      showLineNumbers={false}
      placeholder="\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}"
      onChange={onChange}
      onNavigateEdge={onNavigateEdge}
    />
  );
};
