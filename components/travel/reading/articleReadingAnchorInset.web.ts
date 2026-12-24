import { DESIGN_TOKENS } from '@/constants/designSystem'
import { articleScrollOwner } from './articleReadingModel.web'

export const READING_ANCHOR_INSET = '--article-reading-anchor-inset'
const ALIGNMENT_TOLERANCE = 2
const bindings = new WeakMap<HTMLElement, { previous: string }>()

function activeHeading(body: HTMLElement, view: Window) {
  try {
    const fragment = decodeURIComponent(view.location.hash.slice(1))
    if (!fragment) return null
    const target = body.ownerDocument.getElementById(fragment)
    return target && body.contains(target) && target.matches('h2[id],h3[id],h4[id],h2 span[id],h3 span[id],h4 span[id]') ? target : null
  } catch {
    return null
  }
}

/** Share the actual depth of this article's sticky tools with author-anchor CSS.
 * Mobile quick jumps can stack above the reading tools. Measuring the actual
 * sticky top includes that stack once; CSS keeps the larger of this measured
 * depth and the existing anchor reserve. No page-wide scroll mutation.
 */
export function bindArticleReadingAnchorInset(root: HTMLElement, body: HTMLElement, toolbar: HTMLElement) {
  const view = root.ownerDocument.defaultView
  if (!view) return () => {}
  let active = true
  const previous = bindings.get(root)?.previous ?? root.style.getPropertyValue(READING_ANCHOR_INSET)
  const binding = { previous }
  bindings.set(root, binding)
  let written = root.style.getPropertyValue(READING_ANCHOR_INSET)

  function update() {
    if (!active || bindings.get(root) !== binding || !root.contains(body) || !root.contains(toolbar)) return
    const style = view!.getComputedStyle(toolbar)
    const height = toolbar.getBoundingClientRect().height
    const top = Number.parseFloat(style.top)
    const inset = style.position === 'sticky' && style.display !== 'none' && style.visibility !== 'hidden'
      && Number.isFinite(height) && height > 0 && Number.isFinite(top)
      ? Math.ceil(Math.max(0, top) + height + DESIGN_TOKENS.spacing.xs) : 0
    const next = inset ? `${inset}px` : previous
    if (next === written) return

    // A late-mounted toolbar may cover a heading which was already aligned by
    // a hash jump. Correct only that exact alignment, not an ordinary scroll
    // or a restored Back position (whose heading is elsewhere).
    const target = activeHeading(body, view!)
    const owner = target ? articleScrollOwner(body) : null
    const before = target && owner ? target.getBoundingClientRect().top - owner.getBoundingClientRect().top : NaN
    const oldMargin = target ? Number.parseFloat(view!.getComputedStyle(target).scrollMarginTop) : NaN

    if (next) root.style.setProperty(READING_ANCHOR_INSET, next)
    else root.style.removeProperty(READING_ANCHOR_INSET)
    written = next

    if (target && owner && Number.isFinite(oldMargin) && Math.abs(before - oldMargin) <= ALIGNMENT_TOLERANCE) {
      const newMargin = Number.parseFloat(view!.getComputedStyle(target).scrollMarginTop)
      if (Number.isFinite(newMargin) && newMargin > oldMargin && before < newMargin) {
        owner.scrollTop = Math.max(0, owner.scrollTop + before - newMargin)
      }
    }
  }

  update() // synchronous layout read: ready for the first click after mount
  const observer = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(update) : null
  observer?.observe(toolbar)
  // The hero's deferred quick-jumps can mount after the reading tools. Their
  // presence changes sticky top without changing toolbar height.
  const owner = articleScrollOwner(body)
  const quickJumps = '[data-travel-quick-jumps="true"]'
  const includesQuickJumps = (node: Node) => node instanceof view.Element
    && (node.matches(quickJumps) || Boolean(node.querySelector(quickJumps)))
  const quickObserver = owner && typeof view.MutationObserver === 'function'
    ? new view.MutationObserver(records => {
      if (records.some(record => record.type === 'attributes'
        || Array.from(record.addedNodes).some(includesQuickJumps)
        || Array.from(record.removedNodes).some(includesQuickJumps))) update()
    }) : null
  if (owner) quickObserver?.observe(owner, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-travel-quick-jumps'] })
  view.addEventListener('resize', update)
  return () => {
    active = false
    observer?.disconnect()
    quickObserver?.disconnect()
    view.removeEventListener('resize', update)
    // An obsolete cleanup must not overwrite a newer owner of the property.
    if (bindings.get(root) !== binding) return
    bindings.delete(root)
    if (root.style.getPropertyValue(READING_ANCHOR_INSET) !== written) return
    if (previous) root.style.setProperty(READING_ANCHOR_INSET, previous)
    else root.style.removeProperty(READING_ANCHOR_INSET)
  }
}
