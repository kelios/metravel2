const SOFT_BREAK_CLASS = 'ql-softbreak'

let formatsReady = false

/** Quill drops an id span that has no character. Keep the same zero-width anchor the insert button writes. */
export function preserveEmptyAnchorHtml(html: string): string {
  return String(html ?? '').replace(
    /<span\b([^>]*\bid\s*=\s*(["'])[^"']+\2[^>]*)>\s*<\/span>/gi,
    '<span$1>&#8203;</span>',
  )
}

/**
 * A `<br>` with siblings is an inline break. Quill's break blot turns that into
 * a new paragraph, so the load path parks it on a span the soft-break embed owns.
 * A paragraph whose only child is `<br>` stays Quill's empty line.
 */
export function protectInlineBreaks(html: string): string {
  if (typeof DOMParser === 'undefined') return String(html ?? '')
  const root = new DOMParser().parseFromString(String(html ?? ''), 'text/html').body
  root.querySelectorAll('br').forEach((br) => {
    const parent = br.parentElement
    if (!parent) return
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
  return String(html ?? '').replace(
    /<span\b[^>]*class=(["'])[^"']*\bql-softbreak\b[^"']*\1[^>]*>\s*<\/span>/gi,
    '<br>',
  )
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
