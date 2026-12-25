import { useEffect, useState, useSyncExternalStore } from 'react'
import { onlineManager } from '@tanstack/react-query'
import { AppState, Platform } from 'react-native'

import { subscribeAppResume } from '@/utils/appResume'
import { resolveAdventLocalDay, resolveAdventTimeZone } from '@/utils/advent/adventTimezone'
import { getAdventNow } from '@/constants/advent'
import { millisecondsUntilLocalMidnight } from '@/utils/seasonalThemeClock'
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'

const readClock = () => ({ timeZone: resolveAdventTimeZone(), localDay: resolveAdventLocalDay() })

/** The private view's clock changes on civil midnight (including DST), resume,
 * focus and network reconnect. No timer for guests or inactive native apps. */
export function useAdventClock(enabled: boolean) {
  const [clock, setClock] = useState(readClock)
  useEffect(() => {
    if (!enabled) return
    const isWeb = Platform.OS === 'web'
    if (isWeb && (typeof document === 'undefined' || typeof window === 'undefined')) return
    let midnightTimer: ReturnType<typeof setTimeout> | undefined
    let appState = isWeb ? null : AppState.currentState
    const refresh = () => {
      clearTimeout(midnightTimer)
      const current = readClock()
      setClock(previous => previous.timeZone === current.timeZone && previous.localDay === current.localDay ? previous : current)
      if (isWeb || appState == null || appState === 'active') {
        midnightTimer = setTimeout(refresh, millisecondsUntilLocalMidnight(getAdventNow()))
      }
    }
    refresh()
    const detachResume = subscribeAppResume({
      onResume: () => { if (!isWeb) appState = 'active'; refresh() },
      onPause: isWeb ? undefined : () => { appState = 'background'; clearTimeout(midnightTimer) },
    })
    const detachOnline = onlineManager.subscribe(online => { if (online) refresh() })
    return () => { clearTimeout(midnightTimer); detachResume(); detachOnline() }
  }, [enabled])
  return clock
}

/** Do not reuse a delayed private request after logout, credential change or A→B→A. */
export const useAdventSessionKey = () =>
  useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope)
