const ROW_SELECTOR = '[data-testid^="trip-chat-row-"]'

export type WebChatAnchor = {
  list: HTMLElement
  viewport: HTMLElement
  rowId: string
  offset: number
}

function scrollViewport(list: HTMLElement): HTMLElement | null {
  const doc = list.ownerDocument
  for (let node: HTMLElement | null = list; node; node = node.parentElement) {
    const overflow = doc.defaultView?.getComputedStyle(node).overflowY
    if ((overflow === 'auto' || overflow === 'scroll') && node.clientHeight > 0 && node.scrollHeight > node.clientHeight + 1) {
      return node
    }
  }
  return doc.scrollingElement as HTMLElement | null
}

function visibleBounds(viewport: HTMLElement) {
  const doc = viewport.ownerDocument
  const screenHeight = doc.defaultView?.innerHeight ?? 0
  if (viewport === doc.scrollingElement) return { top: 0, bottom: screenHeight }
  const rect = viewport.getBoundingClientRect()
  return { top: Math.max(0, rect.top), bottom: Math.min(screenHeight, rect.bottom) }
}

/** Measure a real visible message, not the height of the virtualized list. */
export function captureWebChatAnchor(list: HTMLElement | null): WebChatAnchor | null {
  if (!list?.isConnected) return null
  const viewport = scrollViewport(list)
  if (!viewport) return null
  const bounds = visibleBounds(viewport)
  const rows = Array.from(list.querySelectorAll<HTMLElement>(ROW_SELECTOR))
  const row = rows.find(node => {
    const rect = node.getBoundingClientRect()
    return rect.height > 0 && rect.top >= bounds.top && rect.bottom <= bounds.bottom
  }) ?? rows.find(node => {
    const rect = node.getBoundingClientRect()
    return rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom
  })
  const rowId = row?.getAttribute('data-testid')
  return row && rowId ? { list, viewport, rowId, offset: row.getBoundingClientRect().top - bounds.top } : null
}

/** Preserve the same row's viewport offset, including when the page itself scrolls. */
export function restoreWebChatAnchor(anchor: WebChatAnchor): boolean {
  const { list, viewport, rowId } = anchor
  if (!list.isConnected || !viewport.isConnected || !viewport.contains(list) || scrollViewport(list) !== viewport) return false
  const row = Array.from(list.querySelectorAll<HTMLElement>(ROW_SELECTOR)).find(node => node.getAttribute('data-testid') === rowId)
  if (!row || row.getBoundingClientRect().height <= 0) return false
  const delta = row.getBoundingClientRect().top - visibleBounds(viewport).top - anchor.offset
  if (Math.abs(delta) > 0.5) {
    // Explicit instant movement also avoids inheriting a smooth-scroll style.
    viewport.scrollTo({ top: viewport.scrollTop + delta, behavior: 'instant' })
  }
  return true
}
