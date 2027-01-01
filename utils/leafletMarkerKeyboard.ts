const keyboardEnabled = new WeakSet<HTMLElement>()

/** Add keyboard parity to a Leaflet div icon without changing pointer handling. */
export function bindLeafletMarkerKeyboard(
  element: HTMLElement,
  { allowShift = false, onActivate }: { allowShift?: boolean; onActivate?: () => void } = {},
): (() => void) | undefined {
  if (keyboardEnabled.has(element)) return
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      (event.key !== 'Enter' && event.key !== ' ') ||
      event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey || (!allowShift && event.shiftKey)
    ) return
    // Suppress Leaflet's keypress to avoid a second activation (e.g. bound popups).
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    if (onActivate) onActivate()
    else element.click()
  }
  element.addEventListener('keydown', onKeyDown)
  keyboardEnabled.add(element)
  return () => {
    element.removeEventListener('keydown', onKeyDown)
    keyboardEnabled.delete(element)
  }
}
