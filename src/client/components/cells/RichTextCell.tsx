import React, { useEffect, useRef } from 'react';
import {
  Bold,
  Code,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
  Table,
  Underline,
} from 'lucide-react';
import { api } from '../../api';
import { sanitizeRichHtml } from '../../utils/markdown';

interface RichTextCellProps {
  pageId: string;
  value: string;
  onChange: (html: string) => void;
  onNotify?: (msg: string) => void;
}

export const RichTextCell: React.FC<RichTextCellProps> = ({
  pageId,
  value,
  onChange,
  onNotify,
}) => {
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

  const uploadAndInsertFile = async (file: File) => {
    try {
      const att = await api.uploadAttachment(file, pageId);
      if (file.type.startsWith('image/')) {
        exec('insertHTML', `<img src="${att.url}" alt="${att.filename}" />`);
      } else {
        exec('insertHTML', `<a href="${att.url}" target="_blank" rel="noreferrer">${att.filename}</a>`);
      }
      onNotify?.(`Stored "${att.filename}" inside SQLite library`);
    } catch (err) {
      onNotify?.(`Attachment upload failed: ${(err as Error).message}`);
    }
  };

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
      <div className="richtext-toolbar">
        <button type="button" className="icon-btn" title="Bold" onClick={() => exec('bold')}>
          <Bold size={13} />
        </button>
        <button type="button" className="icon-btn" title="Italic" onClick={() => exec('italic')}>
          <Italic size={13} />
        </button>
        <button type="button" className="icon-btn" title="Underline" onClick={() => exec('underline')}>
          <Underline size={13} />
        </button>
        <button type="button" className="icon-btn" title="Strikethrough" onClick={() => exec('strikeThrough')}>
          <Strikethrough size={13} />
        </button>
        <button type="button" className="icon-btn" title="Heading" onClick={() => exec('formatBlock', '<h2>')}>
          <Heading2 size={13} />
        </button>
        <button type="button" className="icon-btn" title="Bulleted List" onClick={() => exec('insertUnorderedList')}>
          <List size={13} />
        </button>
        <button type="button" className="icon-btn" title="Numbered List" onClick={() => exec('insertOrderedList')}>
          <ListOrdered size={13} />
        </button>
        <button type="button" className="icon-btn" title="Blockquote" onClick={() => exec('formatBlock', '<blockquote>')}>
          <Quote size={13} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Inline Code"
          onClick={() => {
            const sel = window.getSelection()?.toString() || 'code';
            exec('insertHTML', `<code>${sel}</code>`);
          }}
        >
          <Code size={13} />
        </button>
        <button type="button" className="icon-btn" title="Insert Link" onClick={handleInsertLink}>
          <LinkIcon size={13} />
        </button>
        <button type="button" className="icon-btn" title="Insert Table" onClick={handleInsertTable}>
          <Table size={13} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Attach image or file (stored inside SQLite)"
          onClick={() => fileInputRef.current?.click()}
        >
          <ImageIcon size={13} />
        </button>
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
      </div>
      <div
        ref={editorRef}
        className="richtext-content"
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onPaste={handlePaste}
        data-placeholder="Start writing rich text..."
      />
    </div>
  );
};
