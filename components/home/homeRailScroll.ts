// The weekend grid and its games can settle in separate commits. Keep the
// reader in place when a short response removes a row already above the clip.
// Observe the outer slots so this also covers Suspense and empty/error states.
export function observeHomeRailScroll(root: HTMLElement) {
  if (typeof ResizeObserver === 'undefined') return
  const slots = Array.from(root.querySelectorAll<HTMLElement>('[data-home-route-slot]'))
  const measure = () => {
    const top = root.getBoundingClientRect().top
    const scroll = root.scrollTop
    return {
      width: root.clientWidth,
      height: root.clientHeight,
      scrollHeight: root.scrollHeight,
      scroll,
      rails: slots.map(slot => {
        const rect = slot.getBoundingClientRect()
        return { height: rect.height, end: rect.bottom - top + scroll }
      }),
    }
  }
  let previous = measure()
  const onScroll = () => {
    // An automatic anchor scroll can arrive before ResizeObserver. In that
    // case retain the pre-resize offset to account for it exactly once.
    if (root.scrollHeight === previous.scrollHeight) previous.scroll = root.scrollTop
  }
  const observer = new ResizeObserver(() => {
    const next = measure()
    if (next.width && next.height && next.width === previous.width && next.height === previous.height) {
      let delta = 0
      next.rails.forEach(({ height, end }, i) => {
        const before = previous.rails[i]
        if (before.end <= previous.scroll && end <= next.scroll) delta += height - before.height
      })
      // Only compensate the part of this batch the browser didn't handle.
      // A simultaneous user scroll must never be unwound.
      const direction = Math.sign(delta)
      const anchored = Math.max(0, direction * (next.scroll - previous.scroll))
      const remainder = Math.abs(delta) - anchored
      if (remainder >= 1) {
        root.scrollTop += direction * remainder
        next.scroll = root.scrollTop
      }
    }
    previous = next
  })
  slots.forEach(slot => observer.observe(slot))
  observer.observe(root)
  if (root.firstElementChild) observer.observe(root.firstElementChild)
  root.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    observer.disconnect()
    root.removeEventListener('scroll', onScroll)
  }
}
