import { useEffect, useMemo, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'
import type { Message } from '@/api/messages'
import { useTranslation } from '@/i18n/LocaleProvider'
import { getActiveLocale } from '@/i18n/format'
import { buildMessageTimeline, timelineClockKey, type MessageTimeline } from './messageTimeline'

/** Invalidate labels at midnight, locale change, or focus after a timezone change. */
export const useMessageTimeline = (messages: readonly Message[]) => {
  useTranslation()
  const locale = getActiveLocale()
  const [clock, setClock] = useState(() => {
    const now = new Date()
    return { key: timelineClockKey(now), now }
  })
  const hasMessages = messages.length > 0
  useEffect(() => {
    if (!hasMessages) return
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      clearTimeout(timer)
      const now = new Date()
      const key = timelineClockKey(now)
      setClock(previous => previous.key === key ? previous : { key, now })
      const midnight = new Date(now)
      midnight.setHours(24, 0, 0, 0)
      timer = setTimeout(refresh, Math.max(1000, midnight.getTime() - now.getTime()))
    }
    refresh()
    const subscription = Platform.OS === 'web' ? undefined : AppState.addEventListener('change', state => {
      if (state === 'active') refresh()
    })
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      subscription?.remove()
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('focus', refresh)
    }
  }, [hasMessages])

  const previous = useRef<MessageTimeline | undefined>(undefined)
  const timeline = useMemo(() => {
    // Calendar boundaries still apply to changed messages before a suspended
    // timer can fire; otherwise reuse the observed day/zone clock snapshot.
    const now = new Date()
    return buildMessageTimeline(messages, locale, timelineClockKey(now) === clock.key ? clock.now : now, previous.current)
  }, [messages, locale, clock])
  useEffect(() => { previous.current = timeline }, [timeline])
  return timeline.items
}
