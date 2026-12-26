import React, { Suspense, useMemo } from 'react'
import { Platform, View } from 'react-native'
import { usePathname } from 'expo-router'

import type { TravelSectionLink } from '@/components/travel/sectionLinks'
import ReadingProgressBar from '@/components/ui/ReadingProgressBar'
import TravelSectionsSheet from './TravelSectionsSheetSlot'
import { useThemedColors } from '@/hooks/useTheme'
import type { Travel } from '@/types/types'
import { publicArticleReadingTarget } from '@/components/travel/reading/articleReadingPublicPath'

import TravelStickyActionsSlot from './TravelStickyActionsSlot'
import { useTravelDetailsDeferredScroll } from './TravelDetailsDeferredScrollContext'
import { getTravelDetailsShellStyles } from './TravelDetailsShellStyles'
import {
  shouldShowTravelReadingProgress,
  shouldShowTravelSectionsSheet,
  shouldShowTravelStickyActions,
} from './travelDetailsPostLcpRuntimeModel'

/**
 * #2118: слой рантайм-хрома детали.
 * - `scroll` — то, что живёт в потоке статьи (лист разделов);
 * - `viewport` — то, что привязано к окну: полоска прогресса чтения и бар
 *   «Действия с путешествием». На native `position: absolute` относится к
 *   ближайшему родителю, а внутри ScrollView это колонка контента высотой во
 *   всю статью: бар стоял на y ≈ 57 800 (замер iPhone 17 Pro), полоска — в низу
 *   статьи. Поэтому этот слой монтируется вне ScrollView (`viewportOverlay`
 *   критической оболочки);
 * - `all` — web: окно держат портал бара (#2117) и `position: fixed` полоски.
 */
export type TravelDetailsRuntimeLayer = 'all' | 'scroll' | 'viewport'

type TravelDetailsScrollRuntimeProps = {
  criticalChromeReady: boolean
  layer?: TravelDetailsRuntimeLayer
  isMobile: boolean
  onNavigate: (key: string) => void
  screenWidth: number
  scrollToComments: () => void
  sectionLinks: TravelSectionLink[]
  travel: Travel
}

// #1499: выбор web/native переехал в платформенную пару
// `TravelStickyActionsSlot(.web).tsx` — статический импорт для native-ветки
// оставлял `TravelStickyActions` со всем поддеревом в стартовом графе web.
const TravelStickyActionsComponent = TravelStickyActionsSlot

function TravelDetailsScrollRuntime({
  criticalChromeReady,
  layer = 'all',
  isMobile,
  onNavigate,
  screenWidth,
  scrollToComments,
  sectionLinks,
  travel,
}: TravelDetailsScrollRuntimeProps) {
  const pathname = usePathname()
  const readingTarget = Platform.OS === 'web' ? publicArticleReadingTarget(travel, pathname) : undefined
  const { activeSection, contentHeight, scrollY, viewportHeight } =
    useTravelDetailsDeferredScroll()
  const themedColors = useThemedColors()
  const styles = useMemo(() => getTravelDetailsShellStyles(themedColors), [themedColors])

  const showScrollLayer = layer !== 'viewport'
  const showViewportLayer = layer !== 'scroll'
  const showReadingProgress = showViewportLayer && shouldShowTravelReadingProgress({
    contentHeight,
    criticalChromeReady,
    viewportHeight,
  })
  // The hydration-safe web width is zero until this consumer knows its viewport.
  // Loading the mobile-only picker then needlessly requests its chunk on desktop.
  // Keep the native path unchanged and let a real narrow width mount the picker.
  const showSectionsSheet = showScrollLayer && (Platform.OS !== 'web' || screenWidth > 0) && shouldShowTravelSectionsSheet({
    criticalChromeReady,
    screenWidth,
    sectionLinks,
  })
  const showStickyActions = showViewportLayer && shouldShowTravelStickyActions(isMobile)

  return (
    <>
      {showReadingProgress && (
        <ReadingProgressBar
          scrollY={scrollY}
          contentHeight={contentHeight}
          viewportHeight={viewportHeight}
        />
      )}

      {showSectionsSheet && (
        <View style={styles.sectionTabsContainer}>
          <Suspense fallback={null}>
            <TravelSectionsSheet
              links={sectionLinks}
              activeSection={activeSection ?? ''}
              onNavigate={onNavigate}
              testID="travel-sections-sheet-wrapper"
              readingTarget={readingTarget}
            />
          </Suspense>
        </View>
      )}

      {showStickyActions && (
        <Suspense fallback={null}>
          <TravelStickyActionsComponent
            travel={travel}
            scrollY={scrollY}
            scrollToComments={scrollToComments}
          />
        </Suspense>
      )}
    </>
  )
}

export default React.memo(TravelDetailsScrollRuntime)
