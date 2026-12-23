/**
 * Normalizes HTML for Quill editor, extracting body content if full document is pasted
 */
export function normalizeHtmlForQuill(input: string): string {
    const raw = String(input ?? '');
    const looksLikeFullDocument = /<!doctype\s+html/i.test(raw) || /<html[\s>]/i.test(raw) || /<head[\s>]/i.test(raw) || /<body[\s>]/i.test(raw);
    if (!looksLikeFullDocument) return raw;

    if (typeof window === 'undefined') return raw;
    try {
        const parser = new window.DOMParser();
        const doc = parser.parseFromString(raw, 'text/html');
        const body = doc?.body;
        const extracted = body?.innerHTML;
        return typeof extracted === 'string' && extracted.trim().length > 0 ? extracted : raw;
    } catch {
        return raw;
    }
}

// One Unicode grammar for new anchors. Earlier IDs already in HTML are not rewritten.
const INVALID_ANCHOR_CHARS = /[^\p{L}\p{N}\-_]+/gu;
// Derive the non-global validator from the literal (including any compiler
// transformation for the target JS engine), never from a second alphabet.
export const INVALID_ANCHOR_ID_PATTERN = new RegExp(INVALID_ANCHOR_CHARS.source, INVALID_ANCHOR_CHARS.flags.replace('g', ''));
export function isCanonicalAnchorId(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value === value.toLowerCase() &&
        !INVALID_ANCHOR_ID_PATTERN.test(value) && !/^-|-$|--/.test(value);
}

/**
 * Normalizes a string to be used as an anchor ID. The native host sends this
 * canonical value; WebView validates it rather than running a second normalizer.
 */
export function normalizeAnchorId(value: string): string {
    const raw = String(value ?? '').trim().toLowerCase();
    return raw
        .replace(/\s+/g, '-')
        .replace(INVALID_ANCHOR_CHARS, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
}

/**
 * Escapes HTML special characters
 */
export function escapeHtml(value: string): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/**
 * Converts plain text into a minimal HTML representation suitable for rich-text editors.
 * - Blank lines become paragraph breaks.
 * - Single newlines become <br/>.
 */
export function plainTextToHtml(text: string): string {
    const raw = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!raw) return '';

    const paragraphs = raw.split(/\n{2,}/g);
    return paragraphs
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
        .join('');
}

/**
 * Appends plain text to an existing HTML string (adds a blank paragraph separator when needed).
 */
export function appendPlainTextToHtml(existingHtml: string, text: string): string {
    const base = String(existingHtml ?? '');
    const addition = plainTextToHtml(text);
    if (!addition) return base;
    if (!base.trim()) return addition;
    return `${base}<p><br/></p>${addition}`;
}

/**
 * Removes <img> tags with base64 data-URI src from HTML.
 * This prevents massive inline images from inflating the description
 * beyond backend character limits (e.g. 10 000 000 chars).
 */
export function stripBase64Images(html: string): string {
    if (!html || typeof html !== 'string') return html ?? '';
    return html.replace(/<img\s[^>]*src\s*=\s*["']data:[^"']+["'][^>]*\/?>/gi, '');
}
