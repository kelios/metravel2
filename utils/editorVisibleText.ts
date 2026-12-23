import { decode } from 'html-entities';
import { HTML_VOID_ELEMENTS, tokenizeHtml } from './htmlTokens';

// Match the server's visible-story block boundaries, keeping adjacent inline
// fragments joined. Parsing decodes named/numeric entities once, including
// escaped markup which must stay literal text, not be parsed again.
const BLOCK_TAGS = new Set([
  'blockquote', 'br', 'div', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4',
  'h5', 'h6', 'hr', 'li', 'ol', 'p', 'pre', 'table', 'tbody', 'td', 'th',
  'thead', 'tr', 'ul', 'details', 'section', 'summary',
]);
const OMIT_CONTENT_TAGS = new Set([
  'applet', 'button', 'embed', 'form', 'input', 'link', 'math', 'meta',
  'noscript', 'object', 'script', 'select', 'style', 'svg', 'template',
  'textarea', 'iframe',
]);

/** Extract editor text only. Never render HTML or request images/embeds. */
export function extractEditorText(html: string | null | undefined): string {
  if (!html) return '';
  const chunks: string[] = [];
  const hidden: string[] = [];
  for (const token of tokenizeHtml(html)) {
    if (token.kind === 'start') {
      if (OMIT_CONTENT_TAGS.has(token.name)) {
        // Void elements and explicitly self-closing non-raw elements never
        // hide the remaining story. Raw script/style/iframe/textarea parsing
        // still needs its actual closing tag.
        if (!HTML_VOID_ELEMENTS.has(token.name) && (!token.selfClosing ||
          ['script', 'style', 'iframe', 'textarea', 'noscript'].includes(token.name))) {
          hidden.push(token.name);
        }
      } else if (!hidden.length && BLOCK_TAGS.has(token.name)) {
        chunks.push('\n');
      }
    } else if (token.kind === 'end') {
      if (hidden.at(-1) === token.name) hidden.pop();
      else if (!hidden.length && BLOCK_TAGS.has(token.name)) chunks.push('\n');
    } else if (token.kind === 'text' && !hidden.length) {
      // Decode each original text node exactly once, never across markup or
      // again after an escaped ampersand. html-entities is the existing
      // lockfile decoder aliased to a single CommonJS build by Metro #4442.
      chunks.push(decode(html.slice(token.start, token.end), { level: 'html5', scope: 'body' }));
    }
  }
  return chunks.join('');
}

// Same Unicode categories discarded by the server's visible_story_length.
// Preserve whitespace before collapse; remove invisible chars after decoding.
const INVISIBLE_CHARS = /\p{Cf}|(?![\t\n\v\f\r])\p{Cc}/gu;

export function getEditorVisibleTextLength(html: string | null | undefined): number {
  const text = extractEditorText(html).replace(INVISIBLE_CHARS, '').replace(/\s+/gu, ' ').trim();
  return Array.from(text).length;
}
