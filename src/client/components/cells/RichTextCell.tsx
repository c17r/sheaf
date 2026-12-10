import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { api } from '../../api';
import { sanitizeRichHtml } from '../../utils/markdown';

export interface RichTextCellHandle {
  exec: (cmd: string, arg?: string) => void;
  insertInlineCode: () => void;
  insertLink: () => void;
  insertTable: () => void;
  triggerAttach: () => void;
}

interface RichTextCellProps {
  pageId: string;
  value: string;
  onChange: (html: string) => void;
  onNotify?: (msg: string) => void;
  onNavigateEdge?: (direction: 'up' | 'down') => void;
}

const BLOCK_TAGS = new Set([
  'DIV',
  'P',
  'LI',
  'UL',
  'OL',
  'BLOCKQUOTE',
  'PRE',
  'TABLE',
  'HR',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
]);

function getDirectChildOf(root: HTMLElement, node: Node): Node | null {
  let cur: Node | null = node;
  while (cur && cur.parentNode !== root) {
    cur = cur.parentNode;
  }
  return cur && cur.parentNode === root ? cur : null;
}

function hasMeaningfulSibling(node: Node | null, dir: 'prev' | 'next'): boolean {
  let cur = dir === 'prev' ? node?.previousSibling : node?.nextSibling;
  while (cur) {
    if (cur.nodeType === Node.TEXT_NODE) {
      if ((cur.textContent || '').replace(/\u200B/g, '').length > 0) return true;
    } else if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as HTMLElement;
      if (BLOCK_TAGS.has(el.tagName)) return true;
      if (el.tagName === 'IMG') return true;
      if (dir === 'prev' && el.tagName === 'BR') return true;
      if ((el.textContent || '').replace(/\u200B/g, '').length > 0) return true;
    }
    cur = dir === 'prev' ? cur.previousSibling : cur.nextSibling;
  }
  return false;
}

function isCaretAtBoundary(root: HTMLElement, boundary: 'start' | 'end'): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer)) return false;

  const probe = document.createRange();
  if (boundary === 'start') {
    probe.setStart(root, 0);
    probe.setEnd(range.startContainer, range.startOffset);
  } else {
    probe.setStart(range.endContainer, range.endOffset);
    probe.setEnd(root, root.childNodes.length);
  }

  if (probe.toString().replace(/\u200B/g, '').length > 0) return false;

  const frag = probe.cloneContents();
  if (frag.querySelector('img, table, hr')) return false;

  const brCount = frag.querySelectorAll('br').length;
  if (boundary === 'start') {
    if (brCount > 0) return false;
    const topChild = getDirectChildOf(root, range.startContainer);
    if (topChild && hasMeaningfulSibling(topChild, 'prev')) return false;
    return true;
  }

  // For 'end', browsers often keep a single trailing sentinel <br> on single-line/empty blocks.
  // Only treat 2+ <br> elements or a following block sibling as another line below.
  if (brCount > 1) return false;
  const topChild = getDirectChildOf(root, range.endContainer);
  if (topChild && hasMeaningfulSibling(topChild, 'next')) return false;
  return true;
}

export const RichTextCell = forwardRef<RichTextCellHandle, RichTextCellProps>(
  ({ pageId, value, onChange, onNotify, onNavigateEdge }, ref) => {
    const editorRef = useRef<HTMLDivElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const lastHtmlRef = useRef<string>(value);

    useEffect(() => {
      const el = editorRef.current;
      if (!el) return;
      if (value !== lastHtmlRef.current && el.innerHTML !== value) {
        el.innerHTML = sanitizeRichHtml(value);
        lastHtmlRef.current = value;
      }
    }, [value]);

    useEffect(() => {
      const el = editorRef.current;
      if (el) {
        el.innerHTML = sanitizeRichHtml(value);
        lastHtmlRef.current = value;
      }
      // Initial mount hydration
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const emitChange = () => {
      const el = editorRef.current;
      if (!el) return;
      const html = el.innerHTML;
      lastHtmlRef.current = html;
      onChange(html);
    };

    const exec = (cmd: string, arg?: string) => {
      editorRef.current?.focus();
      document.execCommand(cmd, false, arg);
      emitChange();
    };

    const handleInsertLink = () => {
      const url = window.prompt('Enter URL (or sheaf://page/<id>):', 'https://');
      if (url) exec('createLink', url);
    };

    const handleInsertTable = () => {
      exec(
        'insertHTML',
        '<table><thead><tr><th>Column 1</th><th>Column 2</th></tr></thead><tbody><tr><td>Value 1</td><td>Value 2</td></tr></tbody></table><p></p>'
      );
    };

    const handleInsertInlineCode = () => {
      const sel = window.getSelection()?.toString() || 'code';
      exec('insertHTML', `<code>${sel}</code>`);
    };

    const uploadAndInsertFile = async (file: File) => {
      try {
        const att = await api.uploadAttachment(file, pageId);
        if (file.type.startsWith('image/')) {
          exec('insertHTML', `<img src="${att.url}" alt="${att.filename}" />`);
        } else {
          exec(
            'insertHTML',
            `<a href="${att.url}" target="_blank" rel="noreferrer">${att.filename}</a>`
          );
        }
        onNotify?.(`Stored "${att.filename}" within Library`);
      } catch (err) {
        onNotify?.(`Attachment upload failed: ${(err as Error).message}`);
      }
    };

    useImperativeHandle(ref, () => ({
      exec,
      insertInlineCode: handleInsertInlineCode,
      insertLink: handleInsertLink,
      insertTable: handleInsertTable,
      triggerAttach: () => fileInputRef.current?.click(),
    }));

    const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
      const files = Array.from(e.clipboardData.files);
      if (files.length > 0) {
        e.preventDefault();
        for (const file of files) {
          await uploadAndInsertFile(file);
        }
      }
    };

    return (
      <div>
        <input
          ref={fileInputRef}
          type="file"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) await uploadAndInsertFile(f);
            e.target.value = '';
          }}
        />
        <div
          ref={editorRef}
          className="richtext-content"
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !onNavigateEdge) return;
            const el = editorRef.current;
            if (!el) return;
            if (e.key === 'ArrowUp' && isCaretAtBoundary(el, 'start')) {
              e.preventDefault();
              onNavigateEdge('up');
            } else if (e.key === 'ArrowDown' && isCaretAtBoundary(el, 'end')) {
              e.preventDefault();
              onNavigateEdge('down');
            }
          }}
          data-placeholder="Start writing rich text..."
        />
      </div>
    );
  }
);

RichTextCell.displayName = 'RichTextCell';
