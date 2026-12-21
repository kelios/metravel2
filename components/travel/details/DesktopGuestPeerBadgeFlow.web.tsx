import React, { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { View, type ViewInstance } from 'react-native'

import type { DesktopGuestPeerBadgeFlowProps } from './desktopGuestPeerBadgeFlowTypes'
import { publishNaturalDeferredGrowth } from './TravelDetailsDeferredTransition'
import { connectedDOMView, findMeasuredScrollOwner, watchOwnerScroll } from './travelDetailsDeferredGeometry'

// The first late guest payload owns a quiet-frame natural-flow commit. No
// independent height, reserve, hidden runtime or delayed authorization.
export default function DesktopGuestPeerBadgeFlow({ received, children }: DesktopGuestPeerBadgeFlowProps) {
  const rootRef = useRef<ViewInstance>(null)
  const [published, setPublished] = useState(received.length > 0)

  useLayoutEffect(() => {
    if (published || received.length === 0) return
    const node = connectedDOMView(rootRef.current)
    if (!node) { setPublished(true); return }
    const view = node.ownerDocument.defaultView
    if (!view) { setPublished(true); return }
    const owner = findMeasuredScrollOwner(node)
    if (owner) watchOwnerScroll(owner)
    let cancelled = false
    let frame: number | null = null
    const attempt = (frameTime: number) => {
      frame = null
      if (cancelled || connectedDOMView(rootRef.current) !== node) return
      // RAF, never from an effect. The outer registry must read committed DOM
      // before another observer/frame can move the drawn footer.
      if (!publishNaturalDeferredGrowth(node, frameTime, () => flushSync(() => setPublished(true)))) {
        if (!cancelled) frame = view.requestAnimationFrame(attempt)
      }
    }
    frame = view.requestAnimationFrame(attempt)
    return () => {
      cancelled = true
      if (frame !== null) view.cancelAnimationFrame(frame)
    }
  }, [published, received])

  return <View ref={rootRef} collapsable={false} testID="travel-details-peer-badges-natural-flow">{published ? children(received) : null}</View>
}
