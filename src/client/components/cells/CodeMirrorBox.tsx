import React, { useEffect, useRef } from 'react';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder as cmPlaceholder,
} from '@codemirror/view';
import type { CodeTheme } from '../../../shared/types';
import { getCodeThemeExtension, loadLanguageExtension } from '../../utils/codemirrorThemes';

interface CodeMirrorBoxProps {
  value: string;
  language: string;
  theme: CodeTheme;
  placeholder?: string;
  showLineNumbers?: boolean;
  readOnly?: boolean;
  minHeight?: number;
  onChange?: (value: string) => void;
  onFocus?: () => void;
  onNavigateEdge?: (direction: 'up' | 'down') => void;
}

export const CodeMirrorBox: React.FC<CodeMirrorBoxProps> = ({
  value,
  language,
  theme,
  placeholder,
  showLineNumbers = true,
  readOnly = false,
  minHeight,
  onChange,
  onFocus,
  onNavigateEdge,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartment = useRef(new Compartment());
  const themeCompartment = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);
  const onNavigateEdgeRef = useRef(onNavigateEdge);

  onChangeRef.current = onChange;
  onFocusRef.current = onFocus;
  onNavigateEdgeRef.current = onNavigateEdge;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const extensions = [
      EditorView.lineWrapping,
      langCompartment.current.of([]),
      themeCompartment.current.of(getCodeThemeExtension(theme)),
      EditorView.theme({
        '&': { minHeight: minHeight ? `${minHeight}px` : 'auto' },
        '.cm-scroller': { minHeight: minHeight ? `${minHeight}px` : 'auto' },
        '.cm-content': { padding: '8px 0' },
        ...(readOnly
          ? {
              '.cm-cursor, .cm-dropCursor': { display: 'none !important' },
            }
          : {}),
      }),
    ];

    if (readOnly) {
      extensions.push(EditorState.readOnly.of(true), EditorView.editable.of(false));
    } else {
      extensions.push(
        history(),
        indentOnInput(),
        bracketMatching(),
        highlightActiveLine(),
        Prec.highest(
          keymap.of([
            {
              key: 'ArrowUp',
              run: (view) => {
                const sel = view.state.selection.main;
                if (sel.empty && sel.head === 0 && onNavigateEdgeRef.current) {
                  onNavigateEdgeRef.current('up');
                  return true;
                }
                return false;
              },
            },
            {
              key: 'ArrowDown',
              run: (view) => {
                const sel = view.state.selection.main;
                if (sel.empty && sel.head === view.state.doc.length && onNavigateEdgeRef.current) {
                  onNavigateEdgeRef.current('down');
                  return true;
                }
                return false;
              },
            },
          ])
        ),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current?.(update.state.doc.toString());
          }
          if (update.focusChanged && update.view.hasFocus) {
            onFocusRef.current?.();
          }
        })
      );
    }

    if (showLineNumbers) {
      extensions.push(lineNumbers());
      if (!readOnly) {
        extensions.push(highlightActiveLineGutter());
      }
    }
    if (placeholder && !readOnly) {
      extensions.push(cmPlaceholder(placeholder));
    }

    const state = EditorState.create({
      doc: value,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: el,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Only recreate editor on mount/unmount or mode/lineNumbers change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLineNumbers, readOnly]);

  // Sync external value changes (e.g. switching page or external update)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== value) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    }
  }, [value]);

  // Lazy-load and reconfigure language extension from @codemirror/language-data (143 languages)
  useEffect(() => {
    let cancelled = false;
    void loadLanguageExtension(language).then((ext) => {
      if (cancelled) return;
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: langCompartment.current.reconfigure(ext),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [language, showLineNumbers, readOnly]);

  // Reconfigure theme dynamically
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartment.current.reconfigure(getCodeThemeExtension(theme)),
    });
  }, [theme]);

  return <div ref={containerRef} />;
};
