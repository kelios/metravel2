import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { FlatList, ListViewToken } from 'react-native'
import type { ChatListItem } from './messageTimeline'

const viewabilityConfig = { viewAreaCoveragePercentThreshold: 5 }
type Target = { key: string; index: number }

// Variable-height inverted rows cannot use getItemLayout. The first scroll may
// only bring the row into the measurement window. Confirm the actual message key.
export function useMessageJump(target?: Target) {
  const ref = useRef<FlatList<ChatListItem>>(null)
  const visible = useRef(new Set<string>())
  const pending = useRef<Target | null>(null)
  const [missedKey, setMissedKey] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = target?.key
  const index = target?.index

  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    visible.current = new Set(viewableItems.map(item => item.key))
    const current = pending.current
    if (current && visible.current.has(current.key)) {
      pending.current = null
      setMissedKey(null)
    }
  }, [])

  const onScrollToIndexFailed = ({ index: failed, averageItemLength }: {
    index: number; averageItemLength: number
  }) => {
    if (!key || pending.current?.key !== key || pending.current.index !== failed || failed !== index) return
    ref.current?.scrollToOffset({ offset: averageItemLength * failed, animated: false })
  }

  useLayoutEffect(() => {
    setMissedKey(null)
    if (!key || index === undefined) return
    const request = { key, index }
    pending.current = request
    let timer: ReturnType<typeof setTimeout>
    let remaining = 4
    const go = () => {
      if (pending.current !== request) return
      if (remaining-- === 0) {
        setMissedKey(key)
        return
      }
      ref.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 })
      if (visible.current.has(key)) {
        pending.current = null
        return
      }
      // Allow the virtualized list to measure its new window before retrying.
      timer = setTimeout(go, 180)
    }
    go()
    return () => {
      clearTimeout(timer)
      pending.current = null
    }
  }, [key, index, attempt])

  return {
    jumpProps: { ref, viewabilityConfig, onViewableItemsChanged, onScrollToIndexFailed },
    missed: !!key && missedKey === key,
    retry: () => setAttempt(value => value + 1),
  }
}
