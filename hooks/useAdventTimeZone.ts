import { useEffect, useState } from 'react'
import { onlineManager } from '@tanstack/react-query'

import { subscribeAppResume } from '@/utils/appResume'
import { resolveAdventTimeZone } from '@/utils/advent/adventTimezone'

/** Refresh a device's zone on foreground/focus/reconnect, even on the same calendar day. */
export function useAdventTimeZone(enabled: boolean): string | null {
  const [timeZone, setTimeZone] = useState(resolveAdventTimeZone)
  useEffect(() => {
    if (!enabled) return
    const refresh = () => setTimeZone(resolveAdventTimeZone())
    refresh()
    const detachResume = subscribeAppResume({ onResume: refresh })
    const detachOnline = onlineManager.subscribe(online => { if (online) refresh() })
    return () => { detachResume(); detachOnline() }
  }, [enabled])
  return timeZone
}
