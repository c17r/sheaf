import React, { useMemo } from 'react';
import katex from 'katex';
import type { CodeTheme } from '../../../shared/types';
import { CodeMirrorBox } from './CodeMirrorBox';

interface LatexCellProps {
  value: string;
  codeTheme: CodeTheme;
  onChange: (value: string) => void;
}

export const LatexCell: React.FC<LatexCellProps> = ({ value, codeTheme, onChange }) => {
  const rendered = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) return { html: '', error: null };
    try {
      const html = katex.renderToString(trimmed, {
        displayMode: true,
        throwOnError: false,
        strict: false,
      });
      return { html, error: null };
    } catch (err) {
      return { html: '', error: (err as Error).message };
    }
  }, [value]);

  return (
    <div>
      <CodeMirrorBox
        value={value}
        language="latex"
        theme={codeTheme}
        showLineNumbers={false}
        minHeight={72}
        placeholder="\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}"
        onChange={onChange}
      />
      {value.trim() && (
        <div className="latex-rendered">
          {rendered.error ? (
            <div className="diagram-error">{rendered.error}</div>
          ) : (
            <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
          )}
        </div>
      )}
    </div>
  );
};
