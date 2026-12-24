import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { RUNTIME_SETTLE_HEIGHT_EPSILON_PX } from './travelDetailsDeferredGeometry'

// A deferred section is "settled" once its real frame stops resizing, not when
// it first paints: comments render their header long before the thread, and the
// sidebar keeps growing while `Рядом`/`Популярные` resolve. The timeout is the
// fail-open valve — a section whose data never arrives must still become
// interactive instead of staying behind an inert placeholder forever.
const RUNTIME_SETTLE_QUIET_MS = 320
const RUNTIME_SETTLE_TIMEOUT_MS = 6000

/**
 * Latches "the real frame stopped moving" for a deferred section. The caller
 * hands `onRuntimeFrameLayout` to the section's own outer frame — never to the
 * grid layer, which CSS stretches to the reserved row height and would report
 * the reserve instead of the content.
 */
type RuntimeSettleVisit = {
  active: boolean
  resetKey: unknown
  disposed: boolean
  measuredHeight: number | null
  quietTimer: ReturnType<typeof setTimeout> | null
}

export function useDeferredSectionRuntimeSettle({
  active,
  resetKey,
}: {
  active: boolean
  resetKey: unknown
}) {
  const currentVisitRef = useRef<RuntimeSettleVisit | null>(null)
  // The readiness belongs to this exact active/key visit already in render.
  // A passive reset cannot safely fence the first new travel commit.
  if (!currentVisitRef.current || currentVisitRef.current.active !== active || !Object.is(currentVisitRef.current.resetKey, resetKey)) {
    currentVisitRef.current = { active, resetKey, disposed: false, measuredHeight: null, quietTimer: null }
  }
  const visit = currentVisitRef.current
  const [settledVisit, setSettledVisit] = useState<RuntimeSettleVisit | null>(null)

  const clearQuietTimer = useCallback((target: RuntimeSettleVisit) => {
    if (target.quietTimer == null) return
    clearTimeout(target.quietTimer)
    target.quietTimer = null
  }, [])

  useLayoutEffect(() => {
    visit.disposed = false
    return () => {
      visit.disposed = true
      visit.measuredHeight = null
      clearQuietTimer(visit)
    }
  }, [clearQuietTimer, visit])

  useEffect(() => {
    if (!visit.active) return undefined
    const timeoutId = setTimeout(() => {
      if (!visit.disposed && currentVisitRef.current === visit) setSettledVisit(visit)
    }, RUNTIME_SETTLE_TIMEOUT_MS)
    return () => {
      clearTimeout(timeoutId)
    }
  }, [visit])

  const onRuntimeFrameLayout = useCallback(
    (event: { nativeEvent: { layout: { width: number; height: number } } }) => {
      if (!visit.active || visit.disposed || currentVisitRef.current !== visit) return
      const { height, width } = event.nativeEvent.layout
      if (height <= 0 || width <= 0) return
      const previousHeight = visit.measuredHeight
      if (previousHeight != null && Math.abs(previousHeight - height) <= RUNTIME_SETTLE_HEIGHT_EPSILON_PX) return
      visit.measuredHeight = height
      clearQuietTimer(visit)
      visit.quietTimer = setTimeout(() => {
        if (!visit.disposed && currentVisitRef.current === visit) setSettledVisit(visit)
      }, RUNTIME_SETTLE_QUIET_MS)
    },
    [clearQuietTimer, visit],
  )

  // A request started after the frame went quiet: only a later report may settle it.
  const onRuntimeFrameBusy = useCallback(() => {
    visit.measuredHeight = null
    clearQuietTimer(visit)
  }, [clearQuietTimer, visit])

  return { onRuntimeFrameLayout, onRuntimeFrameBusy, settled: active && settledVisit === visit }
}
