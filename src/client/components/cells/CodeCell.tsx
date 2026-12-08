import React from 'react';
import type { CodeTheme } from '../../../shared/types';
import { CodeMirrorBox } from './CodeMirrorBox';

interface CodeCellProps {
  value: string;
  language: string;
  codeTheme: CodeTheme;
  onChange: (value: string) => void;
}

export const CodeCell: React.FC<CodeCellProps> = ({
  value,
  language,
  codeTheme,
  onChange,
}) => {
  return (
    <CodeMirrorBox
      value={value}
      language={language || 'javascript'}
      theme={codeTheme}
      showLineNumbers
      minHeight={100}
      placeholder="// Write code here..."
      onChange={onChange}
    />
  );
};
