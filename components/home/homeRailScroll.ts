// The weekend grid and its games can settle in separate commits. Keep the
// reader in place when a short response removes a row already above the clip.
// Observe the outer slots so this also covers Suspense and empty/error states.
export function observeHomeRailScroll(root: HTMLElement) {
  if (typeof ResizeObserver !== 'function') return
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
  let disposed = false
  let readerIntent = false
  let touching = false
  const pointers = new Set<number>()
  const document = root.ownerDocument
  // Input can precede a delayed resize callback (including wheel/touch inertia
  // and a scrollbar drag). Do not expire intent on an arbitrary timer.
  const markReaderIntent = () => { readerIntent = true }
  const onTouchStart = () => { touching = true; markReaderIntent() }
  const onTouchEnd = (event: TouchEvent) => {
    if (!touching) return
    touching = event.touches.length > 0
    markReaderIntent()
  }
  const onPointerDown = (event: PointerEvent) => {
    pointers.add(event.pointerId)
    markReaderIntent()
  }
  const onPointerEnd = (event: PointerEvent) => {
    if (pointers.delete(event.pointerId)) markReaderIntent()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (['Tab', ' ', 'Spacebar', 'PageUp', 'PageDown', 'Home', 'End',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) markReaderIntent()
  }
  const onPointerMove = (event: PointerEvent) => {
    if (event.buttons !== 0 || event.pointerType === 'touch') markReaderIntent()
  }
  const onScroll = () => {
    // An automatic anchor scroll can arrive before ResizeObserver. In that
    // case retain the pre-resize offset to account for it exactly once.
    if (root.scrollHeight === previous.scrollHeight) previous.scroll = root.scrollTop
  }
  const observer = new ResizeObserver(() => {
    if (disposed) return
    const next = measure()
    const layoutChanged = next.width !== previous.width || next.height !== previous.height ||
      next.scrollHeight !== previous.scrollHeight ||
      next.rails.some((rail, i) => rail.height !== previous.rails[i].height || rail.end !== previous.rails[i].end)
    if ((readerIntent || touching || pointers.size > 0) && layoutChanged) {
      // The input and layout may both have moved the viewport. There is no
      // reliable attribution; leave the reader's actual position untouched.
      previous = next
      readerIntent = false
      return
    }
    if (next.width && next.height && next.width === previous.width && next.height === previous.height) {
      let delta = 0
      next.rails.forEach(({ height, end }, i) => {
        const before = previous.rails[i]
        if (before.end <= previous.scroll && end <= next.scroll) delta += height - before.height
      })
      // Only compensate the part of this batch the browser didn't handle.
      // A simultaneous user scroll must never be unwound.
      const direction = Math.sign(delta)
      const movement = direction * (next.scroll - previous.scroll)
      // Opposite movement is not browser compensation for this delta. Do not
      // override an unobserved input or another scroll owner.
      const remainder = Math.abs(delta) - Math.max(0, movement)
      if (movement >= 0 && remainder >= 1) {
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
  root.addEventListener('wheel', markReaderIntent, { capture: true, passive: true })
  root.addEventListener('touchstart', onTouchStart, { capture: true, passive: true })
  root.addEventListener('touchmove', markReaderIntent, { capture: true, passive: true })
  root.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true })
  root.addEventListener('pointermove', onPointerMove, { capture: true, passive: true })
  root.addEventListener('keydown', onKeyDown, true)
  document.addEventListener('pointerup', onPointerEnd, true)
  document.addEventListener('pointercancel', onPointerEnd, true)
  document.addEventListener('touchend', onTouchEnd, true)
  document.addEventListener('touchcancel', onTouchEnd, true)
  return () => {
    disposed = true
    observer.disconnect()
    root.removeEventListener('scroll', onScroll)
    root.removeEventListener('wheel', markReaderIntent, true)
    root.removeEventListener('touchstart', onTouchStart, true)
    root.removeEventListener('touchmove', markReaderIntent, true)
    root.removeEventListener('pointerdown', onPointerDown, true)
    root.removeEventListener('pointermove', onPointerMove, true)
    root.removeEventListener('keydown', onKeyDown, true)
    document.removeEventListener('pointerup', onPointerEnd, true)
    document.removeEventListener('pointercancel', onPointerEnd, true)
    document.removeEventListener('touchend', onTouchEnd, true)
    document.removeEventListener('touchcancel', onTouchEnd, true)
    pointers.clear()
  }
}
