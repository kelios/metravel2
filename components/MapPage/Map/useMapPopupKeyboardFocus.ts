import { useEffect } from 'react'

type LeafletPopupLike = {
  getElement?: () => HTMLElement | undefined
  _source?: { getElement?: () => HTMLElement | undefined; _icon?: HTMLElement } | null
}

type LeafletMapLike = {
  on?: (event: string, handler: (event: any) => void) => void
  off?: (event: string, handler: (event: any) => void) => void
  getContainer?: () => HTMLElement | undefined
  closePopup?: (popup?: LeafletPopupLike) => void
}

const sourceElementOf = (popup: LeafletPopupLike | null): HTMLElement | null => {
  const source = popup?._source
  const element = source?.getElement?.() ?? source?._icon
  return typeof HTMLElement !== 'undefined' && element instanceof HTMLElement ? element : null
}

const isFocusLost = (active: Element | null) =>
  !active || (typeof document !== 'undefined' && active === document.body)

/**
 * #3594 — keyboard contract for Leaflet place popups (web).
 *
 * A marker opened with Enter used to keep focus on itself, so Tab jumped to the
 * next marker instead of the card's actions, and Escape did nothing (Leaflet only
 * listens for it while the map container itself is focused). One map-level
 * listener covers every popup source (react-leaflet markers, the imperative
 * cluster group), instead of wiring each marker:
 *  - keyboard-opened popup → focus moves into the card (a labelled dialog
 *    wrapper), so Tab walks its actions in DOM order;
 *  - Escape inside the card, or on the marker that opened it → the popup closes
 *    and focus returns to the opener (the marker, or the list card that opened
 *    the popup via `openPopupForCoord`);
 *  - a popup closed from the keyboard (e.g. its ✕) hands focus back to the marker
 *    instead of dropping it on <body>.
 * Pointer use is untouched: focus is moved/restored only when the last input was
 * the keyboard.
 */
export function useMapPopupKeyboardFocus(map: LeafletMapLike | null | undefined) {
  useEffect(() => {
    if (!map || typeof map.on !== 'function' || typeof document === 'undefined') return
    const container = map.getContainer?.()
    if (!container || typeof container.addEventListener !== 'function') return

    let keyboardModality = false
    let openPopup: LeafletPopupLike | null = null
    let returnTarget: HTMLElement | null = null
    let focusFrame = 0

    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      keyboardModality = true
    }
    const onDocumentPointerDown = () => {
      keyboardModality = false
    }

    const cancelFocusFrame = () => {
      if (focusFrame && typeof window !== 'undefined') window.cancelAnimationFrame(focusFrame)
      focusFrame = 0
    }

    const onPopupOpen = (event: { popup?: LeafletPopupLike }) => {
      const popup = event?.popup ?? null
      if (!popup) return
      openPopup = popup
      const popupEl = popup.getElement?.()
      const source = sourceElementOf(popup)
      // The opener is the control that still holds focus: the marker itself, or a
      // list card outside the map (`openPopupForCoord`) — return there, not to the
      // marker, so a keyboard user keeps their place in the list.
      const active = document.activeElement
      const opener =
        active instanceof HTMLElement &&
        !isFocusLost(active) &&
        !(popupEl instanceof HTMLElement && popupEl.contains(active))
          ? active
          : null
      if (!keyboardModality) {
        returnTarget = source ?? (opener && container.contains(opener) ? opener : null)
        return
      }
      returnTarget = opener ?? source

      if (!(popupEl instanceof HTMLElement)) return
      const focusTarget =
        popupEl.querySelector<HTMLElement>('.leaflet-popup-content-wrapper') ?? popupEl
      if (!focusTarget.hasAttribute('tabindex')) focusTarget.setAttribute('tabindex', '-1')
      if (!focusTarget.getAttribute('role')) focusTarget.setAttribute('role', 'dialog')
      const nameSource = source ?? returnTarget
      const name = nameSource?.getAttribute('aria-label') || nameSource?.getAttribute('title')
      if (name) focusTarget.setAttribute('aria-label', name)

      cancelFocusFrame()
      const focusCard = () => {
        focusFrame = 0
        if (openPopup !== popup || !focusTarget.isConnected) return
        focusTarget.focus({ preventScroll: true })
      }
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        focusFrame = window.requestAnimationFrame(focusCard)
      } else {
        focusCard()
      }
    }

    const onPopupClose = (event: { popup?: LeafletPopupLike }) => {
      const popup = event?.popup ?? null
      if (!popup || popup !== openPopup) return
      openPopup = null
      cancelFocusFrame()
      const target = returnTarget
      returnTarget = null
      if (!keyboardModality || !target?.isConnected) return
      // Leaflet removes the popup DOM before `popupclose`, so focus that lived in
      // the card is already on <body>; never pull focus the user moved elsewhere.
      const popupEl = popup.getElement?.()
      const active = document.activeElement
      const focusWasInCard = popupEl instanceof HTMLElement && active instanceof Node && popupEl.contains(active)
      if (!focusWasInCard && !isFocusLost(active)) return
      target.focus({ preventScroll: true })
    }

    const onContainerKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !openPopup) return
      const popupEl = openPopup.getElement?.()
      const target = event.target
      const fromCard = popupEl instanceof HTMLElement && target instanceof Node && popupEl.contains(target)
      const fromSource = Boolean(returnTarget) && target === returnTarget
      if (!fromCard && !fromSource) return
      event.preventDefault()
      event.stopPropagation()
      const focusBackTo = returnTarget
      map.closePopup?.(openPopup as LeafletPopupLike)
      if (focusBackTo?.isConnected) focusBackTo.focus({ preventScroll: true })
    }

    document.addEventListener('keydown', onDocumentKeyDown, true)
    document.addEventListener('pointerdown', onDocumentPointerDown, true)
    container.addEventListener('keydown', onContainerKeyDown)
    map.on('popupopen', onPopupOpen)
    map.on?.('popupclose', onPopupClose)

    return () => {
      cancelFocusFrame()
      document.removeEventListener('keydown', onDocumentKeyDown, true)
      document.removeEventListener('pointerdown', onDocumentPointerDown, true)
      container.removeEventListener('keydown', onContainerKeyDown)
      try {
        map.off?.('popupopen', onPopupOpen)
        map.off?.('popupclose', onPopupClose)
      } catch {
        // map already torn down
      }
    }
  }, [map])
}
