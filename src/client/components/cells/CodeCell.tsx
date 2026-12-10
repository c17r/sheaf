import React from 'react';
import type { CodeTheme } from '../../../shared/types';
import { CodeMirrorBox } from './CodeMirrorBox';

interface CodeCellProps {
  value: string;
  language: string;
  codeTheme: CodeTheme;
  onChange: (value: string) => void;
  onNavigateEdge?: (direction: 'up' | 'down') => void;
}

export const CodeCell: React.FC<CodeCellProps> = ({
  value,
  language,
  codeTheme,
  onChange,
  onNavigateEdge,
}) => {
  return (
    <CodeMirrorBox
      value={value}
      language={language || 'javascript'}
      theme={codeTheme}
      showLineNumbers
      placeholder="// Write code here..."
      onChange={onChange}
      onNavigateEdge={onNavigateEdge}
    />
  );
};
