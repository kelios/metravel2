// Shared with the native editor page (`articleEditorNativeStructure.ts`).
export const SOFT_BREAK_CLASS = 'ql-softbreak'
export const ARTICLE_BLOCK_TAG = /^(?:P|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|DIV|SECTION|DETAILS|SUMMARY|FIGURE|FIGCAPTION|TABLE|HR|IFRAME)$/

const formatRegistrations = new WeakMap<object, { id: unknown; softbreak: unknown }>()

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

export function preserveArticleStructure(html: string): string {
  return protectInlineBreaks(preserveEmptyAnchorHtml(html))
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
      return Quill.import('formats/id') === existing.id && Quill.import('formats/softbreak') === existing.softbreak
    }
    const Parchment = Quill.import('parchment')
    const Attributor = Parchment?.Attributor
    if (typeof Attributor !== 'function' || typeof Parchment?.EmbedBlot !== 'function') {
      return false
    }
    const id = new Attributor('id', 'id', {
      scope: Parchment.Scope.INLINE_ATTRIBUTE,
    })
    Quill.register(id, true)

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
    // Some incompatible runtimes expose register() but silently drop formats.
    if (Quill.import('formats/id') !== id || Quill.import('formats/softbreak') !== SoftBreak) return false
    formatRegistrations.set(Quill, { id, softbreak: SoftBreak })
    return true
  } catch {
    return false
  }
}
