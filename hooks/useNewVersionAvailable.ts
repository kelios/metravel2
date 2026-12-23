import { useCallback, useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { createReleaseChecker } from './releaseChecker'

const isWeb = Platform.OS === 'web'

/** Poll interval: re-check the deployed bundle fingerprint at most this often. */
const POLL_INTERVAL_MS = 15 * 60 * 1000

/**
 * Parses the hash of the main JS bundle out of an HTML document string.
 *
 * Expo web emits the app entry as `/_expo/static/js/web/entry-<hash>.js`. The
 * hash changes on every deploy, so it is a reliable "version" fingerprint that
 * already ships with the build — no extra build artifact / version.json needed.
 */
export function parseEntryBundleHash(html: string): string | null {
  const match = html.match(/\/_expo\/static\/js\/web\/entry-([a-z0-9]+)\.js/i)
  return match ? match[1] : null
}

/**
 * Reads the entry bundle hash from the currently loaded document by inspecting
 * the live `<script src>` tags. This is what the running tab booted with.
 */
function readCurrentEntryHash(): string | null {
  if (typeof document === 'undefined') return null
  const scripts = document.getElementsByTagName('script')
  for (let i = 0; i < scripts.length; i += 1) {
    const src = scripts[i]?.getAttribute('src') ?? ''
    const hash = parseEntryBundleHash(src)
    if (hash) return hash
  }
  return null
}

export interface NewVersionState {
  /** True once a newer deployed bundle hash is detected. */
  available: boolean
  /** Reloads the page to pick up the new bundle. */
  reload: () => void
  /** Hides the prompt until the next time a (different) new version is detected. */
  dismiss: () => void
}

let checker: ReturnType<typeof createReleaseChecker> | undefined

function getBrowserChecker() {
  if (!isWeb || typeof window === 'undefined' || typeof document === 'undefined' || typeof fetch === 'undefined') return undefined
  return checker ??= createReleaseChecker({
    now: Date.now,
    readHash: readCurrentEntryHash,
    intervalMs: POLL_INTERVAL_MS,
    async fetchHash(signal) {
      const response = await fetch('/', {
        cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'text/html' }, signal,
      })
      return response.ok ? parseEntryBundleHash(await response.text()) : null
    },
    afterIdle(start) {
      if (typeof window.requestIdleCallback === 'function' && typeof window.cancelIdleCallback === 'function') {
        const id = window.requestIdleCallback(start, { timeout: 3000 })
        return () => window.cancelIdleCallback(id)
      }
      const id = setTimeout(start, 3000)
      return () => clearTimeout(id)
    },
    subscribeVisibility(check) {
      const onVisibilityChange = () => { if (document.visibilityState === 'visible') check() }
      document.addEventListener('visibilitychange', onVisibilityChange)
      window.addEventListener('focus', check)
      return () => {
        document.removeEventListener('visibilitychange', onVisibilityChange)
        window.removeEventListener('focus', check)
      }
    },
  })
}

/** Web-only shared checker; never reloads automatically. */
export function useNewVersionAvailable(): NewVersionState {
  const [available, setAvailable] = useState(false)
  useEffect(() => getBrowserChecker()?.subscribe(setAvailable), [])
  const reload = useCallback(() => {
    if (isWeb && typeof window !== 'undefined') window.location.reload()
  }, [])
  const dismiss = useCallback(() => { getBrowserChecker()?.dismiss() }, [])
  return { available, reload, dismiss }
}
