import { useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'

const PREFIX = 'metravel:advent-local-task:v1:'
const MAX_BYTES = 16_000
const pendingWrites = new Map<string, Promise<void>>()

/** Local only: per owner/year/door/region/game, not adopted or server synced. */
export function adventLocalDraftKey(owner: string, year: number, day: number, region: string, kind: string): string {
  return PREFIX + encodeURIComponent(JSON.stringify([owner, year, day, region, kind]))
}

const storage = () => Platform.OS === 'web' && typeof localStorage !== 'undefined' ? localStorage : AsyncStorage

function write(key: string, value: string) {
  if (value.length > MAX_BYTES) return
  const destination = storage()
  // Web commits synchronously before closing the sheet/reloading. Native
  // serializes each key; a reopened sheet waits for the previous write.
  if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
    try { destination.setItem(key, value) } catch { /* local storage unavailable */ }
    return
  }
  const task = (pendingWrites.get(key) ?? Promise.resolve())
    .then(() => Promise.resolve(destination.setItem(key, value))).then(() => undefined, () => undefined)
  pendingWrites.set(key, task)
  void task.then(() => { if (pendingWrites.get(key) === task) pendingWrites.delete(key) })
}

export function useAdventLocalDraft<T>(key: string | undefined, signature: string,
  initial: T, decode: (raw: unknown) => T | null) {
  const options = useRef({ initial, decode })
  options.current = { initial, decode }
  const [snapshot, setSnapshot] = useState<{ key?: string; signature: string; value: T } | null>(
    key ? null : { key, signature, value: initial },
  )
  const current = useRef(snapshot)
  useEffect(() => {
    let active = true
    const apply = (value: T) => {
      if (!active) return
      const next = { key, signature, value }
      current.current = next
      setSnapshot(next)
    }
    if (!key) apply(options.current.initial)
    else void (async () => {
      let value = options.current.initial
      try {
        await pendingWrites.get(key)
        const raw = await storage().getItem(key)
        if (raw && raw.length <= MAX_BYTES) {
          const parsed = JSON.parse(raw) as { signature?: unknown; value?: unknown }
          if (parsed?.signature === signature) value = options.current.decode(parsed.value) ?? value
        }
      } catch { /* no valid persisted data */ }
      apply(value)
    })()
    return () => { active = false; current.current = null }
  }, [key, signature])
  const ready = snapshot !== null && snapshot.key === key && snapshot.signature === signature
  const save = (next: T) => {
    if (!ready || current.current?.key !== key || current.current?.signature !== signature) return false
    current.current = { key, signature, value: next }
    setSnapshot(current.current)
    if (key) write(key, JSON.stringify({ signature, value: next }))
    return true
  }
  return { ready, value: ready && snapshot ? snapshot.value : initial, save }
}
