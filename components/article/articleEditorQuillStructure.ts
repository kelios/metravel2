// Shared with the native editor page (`articleEditorNativeStructure.ts`).
export const SOFT_BREAK_CLASS = 'ql-softbreak'
export const EMPTY_ANCHOR = /<span\b([^>]*\bid\s*=\s*(["'])[^"']+\2[^>]*)>\s*<\/span>/gi
export const SOFT_BREAK_MARKER = /<span\b[^>]*class=(["'])[^"']*\bql-softbreak\b[^"']*\1[^>]*>\s*<\/span>/gi
export const ARTICLE_BLOCK_TAG = /^(?:P|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|DIV|SECTION|DETAILS|SUMMARY|FIGURE|FIGCAPTION|TABLE|HR|IFRAME)$/

let formatsReady = false

/** Quill drops an id span that has no character. Keep the same zero-width anchor the insert button writes. */
export function preserveEmptyAnchorHtml(html: string): string {
  return String(html ?? '').replace(EMPTY_ANCHOR, '<span$1>&#8203;</span>')
}

/** The nearest neighbour that is neither blank text nor another `<br>`. */
const breakNeighbour = (br: Element, direction: 'previousSibling' | 'nextSibling'): ChildNode | null => {
  let node = br[direction]
  while (node && (node.nodeName === 'BR' || (node.nodeType === 3 && !(node.textContent ?? '').trim()))) {
    node = node[direction]
  }
  return node
}

/** `<p>a</p><br><p>b</p>`: an empty line between blocks, not a break inside a line. */
const isBreakBetweenBlocks = (br: Element): boolean => {
  const neighbours = [breakNeighbour(br, 'previousSibling'), breakNeighbour(br, 'nextSibling')]
    .filter((node): node is ChildNode => node !== null)
  return neighbours.length > 0 && neighbours.every((node) => ARTICLE_BLOCK_TAG.test(node.nodeName))
}

/**
 * A `<br>` with siblings is an inline break. Quill's break blot turns that into
 * a new paragraph, so the load path parks it on a span the soft-break embed owns.
 * A paragraph whose only child is `<br>`, a break between blocks and a code line
 * (code blocks accept no embeds) stay Quill's own break.
 */
export function protectInlineBreaks(html: string): string {
  if (typeof DOMParser === 'undefined') return String(html ?? '')
  const root = new DOMParser().parseFromString(String(html ?? ''), 'text/html').body
  root.querySelectorAll('br').forEach((br) => {
    const parent = br.parentElement
    if (!parent || br.closest('pre') || isBreakBetweenBlocks(br)) return
    const inline = Array.from(parent.childNodes).some((child) => {
      if (child === br) return false
      if (child.nodeType === 3) return (child.textContent ?? '').replace(/\uFEFF/g, '').trim().length > 0
      return true
    })
    if (!inline) return
    const marker = document.createElement('span')
    marker.className = SOFT_BREAK_CLASS
    parent.replaceChild(marker, br)
  })
  return root.innerHTML
}

export function preserveArticleStructure(html: string): string {
  return protectInlineBreaks(preserveEmptyAnchorHtml(html))
}

export function restoreInlineBreaks(html: string): string {
  return String(html ?? '').replace(SOFT_BREAK_MARKER, '<br>')
}

/**
 * Quill writes the id onto whatever inline tag wraps the text (`<strong id>`) and
 * repeats it on every formatted run. The article allowlist keeps ids on spans only,
 * so the first run carries the anchor on its own span and the repeats go.
 */
export function keepAnchorIdsOnSpans(root: HTMLElement): void {
  const seen = new Set<string>()
  root.querySelectorAll<HTMLElement>('[id]').forEach((node) => {
    const { id } = node
    const isSpan = node.tagName === 'SPAN'
    if (isSpan && !seen.has(id)) {
      seen.add(id)
      return
    }
    if (!node.firstChild) return
    node.removeAttribute('id')
    if (seen.has(id)) {
      if (isSpan && node.attributes.length === 0) node.replaceWith(...Array.from(node.childNodes))
      return
    }
    seen.add(id)
    const anchor = document.createElement('span')
    anchor.id = id
    anchor.append(...Array.from(node.childNodes))
    node.append(anchor)
  })
}

export function ensureArticleQuillFormats(Quill: any) {
  if (formatsReady) return
  const Parchment = Quill.import('parchment')
  const Attributor = Parchment?.Attributor
  if (typeof Attributor !== 'function' || typeof Parchment?.EmbedBlot !== 'function') {
    throw new Error('Quill cannot store anchor ids')
  }
  Quill.register(new Attributor('id', 'id', {
    scope: Parchment.Scope.INLINE_ATTRIBUTE,
  }), true)

  class SoftBreak extends Parchment.EmbedBlot {
    static blotName = 'softbreak'
    static tagName = 'SPAN'
    static className = SOFT_BREAK_CLASS

    static create() {
      const node = document.createElement('span')
      node.className = SOFT_BREAK_CLASS
      return node
    }

    static value() {
      return true
    }
  }

  Quill.register(SoftBreak, true)
  formatsReady = true
}
