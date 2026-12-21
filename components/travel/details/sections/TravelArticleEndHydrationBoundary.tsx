import React, { Suspense, useCallback, useMemo, useState } from 'react'
import { Platform } from 'react-native'

/**
 * A completed server boundary already contains meaningful article-end content
 * (or its real, CSS-sized loading panel). A parent refresh must not replace it
 * with the empty lazy fallback before the actual child commits. Keep its first
 * document props/element for that article rather than reserve a guessed height.
 * Callers key this boundary by article and conditional widget ownership.
 */
export default function TravelArticleEndHydrationBoundary<P extends object>({
  component: Component,
  props,
}: {
  component: React.ComponentType<P & { onHydrated?: () => void }>
  props: P
}) {
  const [initial] = useState(() => props)
  const [hydrated, setHydrated] = useState(false)
  const onHydrated = useCallback(() => setHydrated(true), [])
  const presentation = Platform.OS === 'web' && !hydrated ? initial : props
  return useMemo(() => (
    <Suspense fallback={null}><Component {...presentation} onHydrated={onHydrated} /></Suspense>
  ), [Component, presentation, onHydrated])
}
