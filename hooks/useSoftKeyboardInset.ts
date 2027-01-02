import { useEffect, useMemo, useState } from 'react'
import { Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { currentKeyboardFrame, subscribeKeyboardFrame } from '@/hooks/nativeKeyboardFrame'
import { useWebKeyboardInset } from '@/hooks/useWebKeyboardInset'

type ResolveSoftKeyboardInsetsParams = {
  nativeKeyboardHeight: number
  platform: string
  safeAreaBottom: number
  webKeyboardOverlap: number
}

export type SoftKeyboardInsets = {
  /**
   * Full root-window overlap. Scroll containers whose viewport extends behind
   * Android's navigation bar need this value as their reachable bottom spacer.
   */
  rootBottomOverlap: number
}

const finiteNonNegative = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, value) : 0

export function resolveSoftKeyboardInsets({
  nativeKeyboardHeight,
  platform,
  safeAreaBottom,
  webKeyboardOverlap,
}: ResolveSoftKeyboardInsetsParams): SoftKeyboardInsets {
  const nativeHeight = finiteNonNegative(nativeKeyboardHeight)
  const webOverlap = finiteNonNegative(webKeyboardOverlap)
  const safeBottom = finiteNonNegative(safeAreaBottom)

  if (platform === 'web') return { rootBottomOverlap: webOverlap }
  if (nativeHeight <= 0) return { rootBottomOverlap: 0 }
  return { rootBottomOverlap: platform === 'android' ? nativeHeight + safeBottom : nativeHeight }
}

/**
 * Real soft-keyboard overlap for the app's edge-to-edge root.
 *
 * Android's root view does not resize under IME even with adjustResize. RN
 * reports IME height without the navigation-bar inset, while mobile web needs
 * visualViewport overlap. Keep those platform details in one reusable hook.
 */
export function useSoftKeyboardInset(): SoftKeyboardInsets {
  const insets = useSafeAreaInsets()
  const webKeyboardOverlap = useWebKeyboardInset()
  const [nativeKeyboardHeight, setNativeKeyboardHeight] = useState(() => currentKeyboardFrame()?.height ?? 0)

  useEffect(() => subscribeKeyboardFrame((frame) => setNativeKeyboardHeight(frame?.height ?? 0)), [])

  return useMemo(
    () =>
      resolveSoftKeyboardInsets({
        nativeKeyboardHeight,
        platform: Platform.OS,
        safeAreaBottom: insets.bottom,
        webKeyboardOverlap,
      }),
    [insets.bottom, nativeKeyboardHeight, webKeyboardOverlap],
  )
}
