import React, { useEffect, useId, useState } from 'react';
import mermaid from 'mermaid';
import type { CodeTheme } from '../../../shared/types';
import { CodeMirrorBox } from './CodeMirrorBox';

export const DIAGRAM_TEMPLATES: { label: string; code: string }[] = [
  {
    label: 'Flowchart',
    code: `flowchart LR
  A["Input"] --> B{"Process"}
  B -->|"Success"| C["Output"]
  B -->|"Error"| D["Retry"]`,
  },
  {
    label: 'Sequence',
    code: `sequenceDiagram
  participant User
  participant Sheaf
  participant SQLite
  User->>Sheaf: Edit Cell
  Sheaf->>SQLite: UPDATE cells + FTS5
  SQLite-->>Sheaf: OK`,
  },
  {
    label: 'State',
    code: `stateDiagram-v2
  [*] --> Pending
  Pending --> Done: Cmd+D
  Pending --> Cancelled: Alt+C
  Done --> Archived: Cmd+Shift+A`,
  },
  {
    label: 'ER Diagram',
    code: `erDiagram
  BOOK ||--o{ PAGE : contains
  PAGE ||--o{ CELL : has
  PAGE ||--o{ ATTACHMENT : stores`,
  },
];

let mermaidInitDone = false;

export const MermaidSvg: React.FC<{ code: string; isDark?: boolean }> = ({ code, isDark }) => {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const trimmed = code.trim();
    if (!trimmed) {
      setSvg('');
      setError(null);
      return;
    }

    const render = async () => {
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? 'dark' : 'default',
          securityLevel: 'strict',
        });
        mermaidInitDone = true;
        const id = `sheaf_mmd_${reactId}_${Date.now()}`;
        const result = await mermaid.render(id, trimmed);
        if (!cancelled) {
          setSvg(result.svg);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError((err as Error).message || 'Diagram syntax error');
        }
      }
    };

    const timer = window.setTimeout(render, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, isDark, reactId]);

  if (!code.trim()) {
    return (
      <div style={{ color: 'var(--text-faint)', fontSize: 12 }}>
        Enter Mermaid diagram syntax above to render preview
      </div>
    );
  }
  if (error) {
    return <div className="diagram-error">{error}</div>;
  }
  return <div dangerouslySetInnerHTML={{ __html: svg }} />;
};

interface DiagramCellProps {
  value: string;
  codeTheme: CodeTheme;
  isDark: boolean;
  onChange: (value: string) => void;
}

export const DiagramCell: React.FC<DiagramCellProps> = ({
  value,
  codeTheme,
  isDark,
  onChange,
}) => {
  return (
    <div>
      <div className="richtext-toolbar" style={{ gap: 6 }}>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
          Templates:
        </span>
        {DIAGRAM_TEMPLATES.map((tpl) => (
          <button
            key={tpl.label}
            type="button"
            className="btn btn-sm"
            onClick={() => onChange(tpl.code)}
          >
            {tpl.label}
          </button>
        ))}
      </div>
      <CodeMirrorBox
        value={value}
        language="plaintext"
        theme={codeTheme}
        showLineNumbers
        minHeight={96}
        placeholder="flowchart LR&#10;  A --> B"
        onChange={onChange}
      />
      <div className="diagram-rendered">
        <MermaidSvg code={value} isDark={isDark} />
      </div>
    </div>
  );
};

export { mermaidInitDone };
