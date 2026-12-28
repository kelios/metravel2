import { ARTICLE_BLOCK_NAME, createArticleBlockBlot, wrapArticleBlocks } from './articleEditorStructuralBlock'

// Shared with the native editor page (`articleEditorNativeStructure.ts`).
export const SOFT_BREAK_CLASS = 'ql-softbreak'
export const ARTICLE_BLOCK_TAG = /^(?:P|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|DIV|SECTION|DETAILS|SUMMARY|FIGURE|FIGCAPTION|TABLE|HR|IFRAME)$/

// Якорь самого заголовка. Формат `id` у Quill строчный и увёл бы его в span внутри.
export const HEADING_ID_FORMAT = 'headingid'
export const HEADING_ID_ATTRIBUTE = 'data-heading-id'

const formatRegistrations = new WeakMap<object, { id: unknown; softbreak: unknown; block: unknown; headingId: unknown }>()

/** Quill drops an id span that has no character. Keep the same zero-width anchor the insert button writes. */
export function preserveEmptyAnchorHtml(html: string): string {
  return String(html ?? '').replace(
    /<span\b([^>]*\bid\s*=\s*(["'])[^"']+\2[^>]*)>\s*<\/span>/gi,
    '<span$1>&#8203;</span>',
  )
}

const isBlankNode = (node: Node): boolean =>
  node.nodeType === 3 && !(node.textContent ?? '').replace(/\uFEFF/g, '').trim()

/** The nearest neighbour that is neither blank text nor another `<br>`. */
const breakNeighbour = (br: Element, direction: 'previousSibling' | 'nextSibling'): Node | null => {
  let node: Node | null = br[direction]
  while (node && (node.nodeName === 'BR' || isBlankNode(node))) node = node[direction]
  return node
}

/**
 * Quill's own line break: the only content of its block, a line of code (code blocks
 * accept no embeds), an empty line between two blocks or the end of loose text before a block
 * (an embed there would merge both lines). Every other `<br>` is a soft break.
 */
export function isStructuralBreak(br: Element): boolean {
  const parent = br.parentElement
  if (!parent || br.closest('pre')) return true
  const siblings = Array.from(parent.childNodes).filter((node) => node !== br && !isBlankNode(node))
  if (siblings.length === 0) return ARTICLE_BLOCK_TAG.test(parent.nodeName)
  const neighbour = breakNeighbour(br, 'nextSibling') ?? breakNeighbour(br, 'previousSibling')
  return neighbour !== null && ARTICLE_BLOCK_TAG.test(neighbour.nodeName)
}

/**
 * A `<br>` with siblings is an inline break. Quill's break blot turns that into
 * a new paragraph, so the load path imports a marker span for the soft-break embed (rendered as a real BR).
 * A structural break stays Quill's own.
 */
export function protectInlineBreaks(html: string): string {
  if (typeof DOMParser === 'undefined') return String(html ?? '')
  const root = new DOMParser().parseFromString(String(html ?? ''), 'text/html').body
  root.querySelectorAll('br').forEach((br) => {
    if (isStructuralBreak(br)) return
    const marker = document.createElement('span')
    marker.className = SOFT_BREAK_CLASS
    br.replaceWith(marker)
  })
  return root.innerHTML
}

function protectHeadingIds(html: string): string {
  if (typeof DOMParser === 'undefined') return html
  const root = new DOMParser().parseFromString(html, 'text/html').body
  root.querySelectorAll('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]').forEach((heading) => {
    heading.setAttribute(HEADING_ID_ATTRIBUTE, heading.id)
    heading.removeAttribute('id')
  })
  return root.innerHTML
}

/** Enter внутри заголовка копирует формат на обе части: якорь остаётся у первой. */
export function restoreHeadingIds(root: Element): void {
  const used = new Set(Array.from(root.querySelectorAll('[id]'), (node) => node.id))
  root.querySelectorAll(`[${HEADING_ID_ATTRIBUTE}]`).forEach((node) => {
    const id = node.getAttribute(HEADING_ID_ATTRIBUTE) ?? ''
    node.removeAttribute(HEADING_ID_ATTRIBUTE)
    if (!id || used.has(id) || !/^H[1-6]$/.test(node.tagName)) return
    used.add(id)
    node.setAttribute('id', id)
  })
}

export function preserveArticleStructure(html: string): string {
  // Blocks first: anchors and breaks inside them stay exactly as written.
  return protectInlineBreaks(protectHeadingIds(preserveEmptyAnchorHtml(wrapArticleBlocks(html))))
}

export function restoreInlineBreaks(html: string): string {
  return String(html ?? '').replace(
    /<span\b[^>]*class=(["'])[^"']*\bql-softbreak\b[^"']*\1[^>]*>\s*<\/span>/gi,
    '<br>',
  ).replace(/<br\b[^>]*class=(["'])[^"']*\bql-softbreak\b[^"']*\1[^>]*>/gi, '<br>')
}

export function ensureArticleQuillFormats(Quill: any) {
  try {
    const existing = formatRegistrations.get(Quill)
    if (existing) {
      return Quill.import('formats/id') === existing.id && Quill.import('formats/softbreak') === existing.softbreak &&
        Quill.import(`formats/${ARTICLE_BLOCK_NAME}`) === existing.block &&
        Quill.import(`formats/${HEADING_ID_FORMAT}`) === existing.headingId
    }
    const Parchment = Quill.import('parchment')
    const Attributor = Parchment?.Attributor
    const BlockEmbed = Quill.import('blots/block/embed')
    if (typeof Attributor !== 'function' || typeof Parchment?.EmbedBlot !== 'function' || typeof BlockEmbed !== 'function') {
      return false
    }
    const id = new Attributor('id', 'id', {
      scope: Parchment.Scope.INLINE_ATTRIBUTE,
    })
    Quill.register(id, true)
    const headingId = new Attributor(HEADING_ID_FORMAT, HEADING_ID_ATTRIBUTE, {
      scope: Parchment.Scope.BLOCK_ATTRIBUTE,
    })
    Quill.register(headingId, true)

    class SoftBreak extends Parchment.EmbedBlot {
      static blotName = 'softbreak'
      static tagName = 'BR'
      static className = SOFT_BREAK_CLASS

      static create() {
        const node = document.createElement('br')
        node.className = SOFT_BREAK_CLASS
        return node
      }

      static value() {
        return true
      }

      html() { return '<br>' }
    }

    Quill.register(SoftBreak, true)
    const ArticleBlock = createArticleBlockBlot(BlockEmbed)
    Quill.register(ArticleBlock, true)
    // Some incompatible runtimes expose register() but silently drop formats.
    if (Quill.import('formats/id') !== id || Quill.import('formats/softbreak') !== SoftBreak ||
        Quill.import(`formats/${ARTICLE_BLOCK_NAME}`) !== ArticleBlock ||
        Quill.import(`formats/${HEADING_ID_FORMAT}`) !== headingId) return false
    formatRegistrations.set(Quill, { id, softbreak: SoftBreak, block: ArticleBlock, headingId })
    return true
  } catch {
    return false
  }
}
