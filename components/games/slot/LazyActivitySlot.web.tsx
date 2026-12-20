import { lazy, memo, Suspense, useCallback, useState } from 'react'
import { View } from 'react-native'

import ErrorBoundary from '@/components/ui/ErrorBoundary'
import type { LazyActivitySlotProps } from './lazyActivitySlotTypes'

export type { LazyActivitySlotProps } from './lazyActivitySlotTypes'

const ActivitySlotBody = lazy(() => Promise.resolve(import('./gamesEmbedModules')).then(m => ({ default: m.ActivitySlotBody })))

/**
 * Рамка блока занятий на чужой поверхности — интро и финал квеста, город квестов, карточка
 * места и попап карты (#4278, #4281). В чанке страницы остаётся только она: содержимое,
 * правила и API игр приходят одним игровым чанком `ActivitySlotBody`, и только когда у
 * поверхности есть контекст. Показать нечего, тихий контекст или сбой — рамка исчезает
 * целиком и места не держит.
 */
function LazyActivitySlot({ target, placement, variant, pageLocale = null, reserveHeight = 0, pendingFallback, unavailableFallback = null, testID }: LazyActivitySlotProps) {
  const key = target ? `${placement}:${target.type}:${target.id}` : null
  const [unavailableKey, setUnavailableKey] = useState<string | null>(null)
  const onUnavailable = useCallback(() => setUnavailableKey(key), [key])
  if (!target) return null
  if (key === unavailableKey) return unavailableFallback

  const reserve = pendingFallback ?? (reserveHeight > 0 ? <View style={{ minHeight: reserveHeight }} /> : null)

  return (
    <View testID={testID ?? `activity-slot-frame-${placement}`}>
      <ErrorBoundary fallback={<></>} onError={onUnavailable}>
        <Suspense fallback={reserve}>
          <ActivitySlotBody
            target={target}
            placement={placement}
            variant={variant}
            pageLocale={pageLocale}
            reserve={reserve}
            onUnavailable={onUnavailable}
          />
        </Suspense>
      </ErrorBoundary>
    </View>
  )
}

export default memo(LazyActivitySlot)
