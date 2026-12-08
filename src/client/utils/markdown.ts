import DOMPurify from 'dompurify';
import katex from 'katex';
import { marked } from 'marked';

marked.setOptions({
  gfm: true,
  breaks: true,
});

function renderMathInMarkdown(src: string): string {
  // Block math $$...$$
  let out = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
    try {
      return `<div class="katex-block">${katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
      })}</div>`;
    } catch {
      return `<pre>${expr}</pre>`;
    }
  });

  // Inline math $...$ (avoid matching currency like $5 or $$)
  out = out.replace(/(?<!\$)\$(?!\$)([^$\n]+?)(?<!\$)\$(?!\$)/g, (_m, expr: string) => {
    try {
      return katex.renderToString(expr.trim(), {
        displayMode: false,
        throwOnError: false,
      });
    } catch {
      return `$${expr}$`;
    }
  });

  return out;
}

/**
 * Converts [[Page Title]] wiki links and sheaf://page/<id> links into clickable anchors
 * that our PagePreview intercepts to navigate within the library.
 */
function preprocessInternalLinks(src: string): string {
  let out = src.replace(/\[\[([^\]]+)\]\]/g, (_m, title: string) => {
    const clean = title.trim();
    const encoded = encodeURIComponent(clean);
    return `<a href="sheaf://title/${encoded}" class="sheaf-internal-link" data-sheaf-title="${clean.replace(
      /"/g,
      '&quot;'
    )}">${clean}</a>`;
  });

  // Auto-link bare sheaf://page/<id> if not already inside markdown link syntax
  out = out.replace(
    /(^|[\s(])(sheaf:\/\/page\/([a-zA-Z0-9-]+))/g,
    '$1<a href="$2" class="sheaf-internal-link" data-sheaf-page-id="$3">$2</a>'
  );

  return out;
}

export function renderMarkdownToSafeHtml(markdownText: string): string {
  const withLinks = preprocessInternalLinks(markdownText || '');
  const withMath = renderMathInMarkdown(withLinks);
  const rawHtml = marked.parse(withMath, { async: false }) as string;
  return DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['data-sheaf-title', 'data-sheaf-page-id', 'target'],
    ALLOWED_URI_REGEXP:
      /^(?:(?:https?|mailto|tel|sheaf):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}

export function sanitizeRichHtml(html: string): string {
  return DOMPurify.sanitize(html || '', {
    ADD_ATTR: ['data-sheaf-title', 'data-sheaf-page-id', 'target'],
    ALLOWED_URI_REGEXP:
      /^(?:(?:https?|mailto|tel|sheaf|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}
