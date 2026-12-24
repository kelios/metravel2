const SOFT_BREAK_CLASS = 'ql-softbreak'

const formatRegistrations = new WeakMap<object, { id: unknown; softbreak: unknown }>()

/** Quill drops an id span that has no character. Keep the same zero-width anchor the insert button writes. */
export function preserveEmptyAnchorHtml(html: string): string {
  return String(html ?? '').replace(
    /<span\b([^>]*\bid\s*=\s*(["'])[^"']+\2[^>]*)>\s*<\/span>/gi,
    '<span$1>&#8203;</span>',
  )
}

/**
 * A `<br>` with siblings is an inline break. Quill's break blot turns that into
 * a new paragraph, so the load path imports a marker span for the soft-break embed (rendered as a real BR).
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
