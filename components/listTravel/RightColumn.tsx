import React, { memo, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  View,
  ViewStyle,
  Text,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native'
import { FlashList } from '@shopify/flash-list'
import Feather from '@expo/vector-icons/Feather'

import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { restoreCatalogCardAfterPop } from '@/utils/catalogReturnHistory'
import StickySearchBar from '@/components/mainPage/StickySearchBar'
import ContributionBanner, { type ContributionBannerVariant } from '@/components/common/ContributionBanner'
import { useThemedColors } from '@/hooks/useTheme'
import type { Travel } from '@/types/types'
import { BELARUS_CATALOG_CHROME, type BelarusCatalogChrome } from '@/components/listTravel/belarusCatalogChrome'
import {
  areRightColumnPropsEqual,
  buildTravelRows,
  getRightColumnHeaderMinHeight,
  getRightColumnScrollOwnerOverride,
  getRightColumnVirtualizationConfig,
  RECOMMENDATIONS_TOTAL_HEIGHT,
  TOP_SCROLL_PADDING,
  shouldAutoContinueCatalog,
} from '@/components/listTravel/rightColumnModel'
import {
  RecommendationsPlaceholder,
  RecommendationsTabs,
} from '@/components/listTravel/RightColumn.parts'
import RightColumnListStatus from '@/components/listTravel/RightColumnListStatus'
import { SearchCatalogPageContext } from '@/components/listTravel/searchCatalogPageContext'
import ListCatalogToolbar, {
  type ListStatusMode,
  type ListSortOption,
} from '@/components/listTravel/ListCatalogToolbar'
import type { ListDensity } from '@/stores/listViewStore'
import {
  isWeb,
  useRightColumnStyles,
} from '@/components/listTravel/useRightColumnStyles'
import { translate as i18nT } from '@/i18n'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'


export interface RightColumnProps {
  contributionBannerVariant?: ContributionBannerVariant
  belarusCatalogChrome?: BelarusCatalogChrome
  listIntroContent?: React.ReactNode
  /** #4110: Belarus hub after the result or the empty state, not above it. */
  listAfterContent?: React.ReactNode
  search: string
  setSearch: (value: string) => void
  onSearchSubmit?: (value: string) => void
  shortSearchDraft?: boolean
  onClearAll?: () => void
  activeConditionChips?: Array<{
    key: string
    label: string
    onRemove: () => void
  }>
  topContent?: React.ReactNode
  relaxationNotice?: React.ReactNode
  preserveIntroScroll?: boolean
  monthlyHighlightsCountryId?: number
  monthlyRecommendationsOnly?: boolean
  isRecommendationsVisible: boolean
  handleRecommendationsVisibilityChange: (visible: boolean) => void
  activeFiltersCount: number
  total?: number
  searchCountInToolbar?: boolean
  contentPadding: number
  showInitialLoading: boolean
  isSearchPending?: boolean
  isError: boolean
  showEmptyState: boolean
  getEmptyStateMessage: {
    icon: string
    title: string
    description: string
    variant: 'search' | 'error' | 'default' | 'empty' | 'inspire'
    suggestions?: string[]
    popularFallback?: boolean
    action?: { label: string; onPress: () => void }
    secondaryAction?: { label: string; onPress: () => void }
  } | null
  travels: Travel[]
  gridColumns: number
  isMobileViewport?: boolean
  isCompactToolbar?: boolean
  isMobile: boolean
  showNextPageLoading: boolean
  boundedMobileCatalog?: boolean
  hasMore?: boolean
  loadedPageCount?: number
  paginationIdentity?: readonly unknown[]
  nextPageFailed?: boolean
  onLoadMore?: () => void
  refetch: () => void
  onEndReached?: () => void
  onEndReachedThreshold?: number
  onFiltersPress?: () => void
  containerStyle?: ViewStyle | ViewStyle[]
  searchHeaderStyle?: ViewStyle | ViewStyle[]
  cardsContainerStyle?: ViewStyle | ViewStyle[]
  cardsGridStyle?: ViewStyle | ViewStyle[]
  footerLoaderStyle?: ViewStyle | ViewStyle[]
  /**
   * #1400: `hasUserScrolled` сообщает, что начальный показ закончился. После
   * первого скролла ремоунт первого ряда не должен возвращать eager-загрузку
   * обложек: на разворотах быстрой прокрутки она стартует и тут же отменяется.
   */
  renderItem: (travel: Travel, index: number, hasUserScrolled?: boolean) => React.ReactNode
  cardSpacing?: number
  testID?: string
  listRef?: React.RefObject<any>
  isExport?: boolean
  sortOptions?: ListSortOption[]
  sortValue?: string
  onSortChange?: (id: string) => void
  density?: ListDensity
  onDensityChange?: (density: ListDensity) => void
  showDensityToggle?: boolean
  statusMode?: ListStatusMode
  onStatusModeChange?: (mode: ListStatusMode) => void
  showStatusModeToggle?: boolean
  primaryAction?: {
    accessibilityHint?: string
    iconName: React.ComponentProps<typeof Feather>['name']
    label: string
    onPress: () => void
    testID: string
  }
}

const EMPTY_ROWS: Travel[][] = []

const RightColumn: React.FC<RightColumnProps> = (
  ({
     listIntroContent,
     listAfterContent,
     search,
     setSearch,
     onSearchSubmit,
     shortSearchDraft,
     onClearAll,
     activeConditionChips = [],
     topContent,
     relaxationNotice,
     preserveIntroScroll = false,
     monthlyHighlightsCountryId,
     monthlyRecommendationsOnly = false,
     isRecommendationsVisible,
     handleRecommendationsVisibilityChange,
     activeFiltersCount,
     total,
     contentPadding,
     showInitialLoading,
     isSearchPending = false,
     searchCountInToolbar = false,
     contributionBannerVariant = 'search',
     belarusCatalogChrome = 'regular',
     isError,
     showEmptyState,
     getEmptyStateMessage,
     travels,
     gridColumns,
     isMobileViewport: isMobileViewportProp,
     isCompactToolbar: isCompactToolbarProp,
     isMobile,
     showNextPageLoading,
     boundedMobileCatalog = false,
     hasMore = false,
     loadedPageCount = 0,
     paginationIdentity,
     nextPageFailed = false,
     onLoadMore,
     refetch,
     onEndReached,
     onEndReachedThreshold = 0.5,
     onFiltersPress,
     containerStyle,
     searchHeaderStyle,
     cardsContainerStyle,
     cardsGridStyle,
     footerLoaderStyle,
     renderItem,
     cardSpacing = 16,
     testID,
     listRef: externalListRef,
     isExport = false,
     sortOptions = [],
     sortValue = '',
     onSortChange,
     density = 'comfortable',
     onDensityChange,
     showDensityToggle = false,
     statusMode = 'all',
     onStatusModeChange,
     showStatusModeToggle = false,
     primaryAction,
   }) => {
    const colors = useThemedColors()

    // Native pull-to-refresh + offline awareness. Web keeps its existing infinite
    // scroll / error UX untouched (no RefreshControl, no NetInfo gating).
    const { isConnected } = useNetworkStatus()
    const isOffline = !isWeb && !isConnected
    const [isRefreshing, setIsRefreshing] = useState(false)
    const handleRefresh = useCallback(() => {
      if (isWeb) return
      setIsRefreshing(true)
      try {
        refetch()
      } finally {
        // refetch() is fire-and-forget here (void return); drop the spinner shortly
        // after so it doesn't hang if the query resolves from cache instantly.
        setTimeout(() => setIsRefreshing(false), 600)
      }
    }, [refetch])

    const localListRef = useRef<any>(null)
    const listRef = externalListRef ?? localListRef
    const cardsOwnerRef = useRef<React.ComponentRef<typeof View>>(null)
    useEffect(() => {
      if (Platform.OS !== 'web') return undefined
      return restoreCatalogCardAfterPop(() => {
        const owner = cardsOwnerRef.current
        return owner instanceof HTMLElement ? owner : null
      })
    }, [])

    const recommendationsOffsetRef = useRef<number | null>(null)
    const pendingRecommendationsScrollRef = useRef(false)
    const scheduledRafRef = useRef<number | null>(null)
    const scheduledTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const lastEndReachedAtRef = useRef(0)
    const lastEndReachedHeightRef = useRef(0)
    const scrollNodeRef = useRef<any>(null)
    // #1400: один флип на визит — после первого реального скролла ремоунты
    // первого ряда переходят с eager на lazy (см. renderItem prop doc).
    const [hasUserScrolled, setHasUserScrolled] = useState(false)
    const hasUserScrolledRef = useRef(false)

    const cancelScheduledAfterLayout = useCallback(() => {
      if (scheduledRafRef.current != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(scheduledRafRef.current)
      }
      scheduledRafRef.current = null
      if (scheduledTimeoutRef.current != null) {
        clearTimeout(scheduledTimeoutRef.current)
      }
      scheduledTimeoutRef.current = null
    }, [])

    const scheduleAfterLayout = useCallback((callback: () => void) => {
      cancelScheduledAfterLayout()
      if (typeof requestAnimationFrame === 'function') {
        scheduledRafRef.current = requestAnimationFrame(() => {
          scheduledRafRef.current = null
          callback()
        })
        return
      }
      scheduledTimeoutRef.current = setTimeout(() => {
        scheduledTimeoutRef.current = null
        callback()
      }, 0)
    }, [cancelScheduledAfterLayout])

    useEffect(() => cancelScheduledAfterLayout, [cancelScheduledAfterLayout])

    const scrollToRecommendations = useCallback(() => {
      const offset = recommendationsOffsetRef.current
      if (offset == null) return false

      const targetOffset = Math.max(offset - TOP_SCROLL_PADDING, 0)
      const scrollNode = listRef.current

      if (typeof scrollNode?.scrollTo === 'function') {
        scrollNode.scrollTo({ y: targetOffset, animated: true })
        return true
      }

      if (typeof scrollNode?.scrollToOffset === 'function') {
        scrollNode.scrollToOffset({ offset: targetOffset, animated: true })
        return true
      }

      if (typeof scrollNode?.getNativeScrollRef === 'function') {
        const nativeScrollRef = scrollNode.getNativeScrollRef()
        if (typeof nativeScrollRef?.scrollTo === 'function') {
          nativeScrollRef.scrollTo({ y: targetOffset, animated: true })
          return true
        }
      }

      return false
    }, [listRef])

    const handleRecommendationsLayout = useCallback((event: LayoutChangeEvent) => {
      recommendationsOffsetRef.current = event.nativeEvent.layout.y

      if (!pendingRecommendationsScrollRef.current) return

      scheduleAfterLayout(() => {
        // Сбрасываем pending только при УСПЕШНОМ скролле: если offset ещё не измерен
        // (layout не пришёл), флаг должен сохраниться, чтобы скролл сработал позже.
        if (scrollToRecommendations()) {
          pendingRecommendationsScrollRef.current = false
        }
      })
    }, [scheduleAfterLayout, scrollToRecommendations])

    // isMobile (single-column, width < tablet breakpoint) already covers the old
    // `windowWidth <= 420` case, so we avoid useWindowDimensions() — it would
    // subscribe this list container to mobile address-bar height changes and
    // re-render the whole FlashList on every scroll frame (scroll jank).
    const isMobileViewport = isMobileViewportProp ?? isMobile
    const isCompactToolbar = isCompactToolbarProp ?? isMobileViewport
    // Desktop web: search, sort and view controls share one row (#2755).
    const shortPhoneChrome = isWeb && isMobileViewport && belarusCatalogChrome === 'shortPhone'
    const showToolbarSearchStatus = searchCountInToolbar && isMobileViewport
    const isToolbarInline = isWeb && (!isCompactToolbar || shortPhoneChrome)
    const headerMinHeight = isWeb && belarusCatalogChrome !== 'regular'
      ? BELARUS_CATALOG_CHROME[belarusCatalogChrome].height
      : getRightColumnHeaderMinHeight(isMobileViewport)
    const isWebMobile = isWeb && isMobileViewport
    const hasTextSearch = search.trim().length > 0
    const showRecommendations =
      isRecommendationsVisible && !(Platform.OS !== 'web' && isMobileViewport && hasTextSearch)

    useEffect(() => {
      if (!showRecommendations || !pendingRecommendationsScrollRef.current) return

      scheduleAfterLayout(() => {
        if (scrollToRecommendations()) {
          pendingRecommendationsScrollRef.current = false
        }
      })
    }, [scheduleAfterLayout, scrollToRecommendations, showRecommendations])

    const {
      cardsWrapperStyle,
      webContentContainerStyle,
      nativeContentContainerStyle,
      paddingHorizontalStyle,
      recommendationsSkeletonStyle,
      activeConditionChipStyles,
      rowLayout,
    } = useRightColumnStyles({
      colors,
      cardSpacing,
      contentPadding,
      gridColumns,
      isMobile,
      isMobileViewport,
      isExport,
      isWebMobile,
      cardsContainerStyle,
      cardsGridStyle,
    })

    const rows = useMemo(() => buildTravelRows(travels, gridColumns, isMobile), [travels, gridColumns, isMobile])
    const virtualizationConfig = useMemo(
      () => getRightColumnVirtualizationConfig(isWeb, isMobile),
      [isMobile],
    )

    const { rowSeparatorStyle } = rowLayout
    // Разделитель рядов есть только там, где его задаёт rowLayout (web); каркас
    // в RightColumnListStatus читает тот же стиль.
    const RowSeparator = useMemo(
      () => (rowSeparatorStyle ? () => <View style={rowSeparatorStyle} /> : undefined),
      [rowSeparatorStyle],
    )

    // If an early continuation fails, expose the footer and its real links with
    // an explicit retry. Once a user retries, keep the same query manual so
    // the footer never disappears again after successful recovery.
    const [manualPagination, setManualPagination] = useState<{ key: typeof paginationIdentity } | null>(null)
    const manualForCurrentQuery = manualPagination !== null && manualPagination.key === paginationIdentity
    const autoContinue = !manualForCurrentQuery && shouldAutoContinueCatalog(hasMore, loadedPageCount, nextPageFailed)
    const handleLoadMore = useCallback(() => {
      setManualPagination({ key: paginationIdentity })
      onLoadMore?.()
    }, [paginationIdentity, onLoadMore])

    // Web: infinite scroll via onScroll instead of FlashList's onEndReached
    const evaluateEndReached = useCallback((contentHeight: number, viewportHeight: number, offsetY: number) => {
      if (!onEndReached || (boundedMobileCatalog && (!autoContinue || showNextPageLoading))) return
      if (!viewportHeight) return
      const distanceFromEnd = contentHeight - viewportHeight - offsetY
      // #4373: the mobile automatic continuation must reach the recycler
      // before its fixed footer slot enters the viewport. The live trace shows
      // old visible rows and scrollTop stable, but a reused first new row
      // entering the viewport is counted as a shift. Fetch one viewport plus
      // the existing virtualization lookahead earlier; desktop/native and
      // the manual page limit retain their previous behavior.
      const threshold = boundedMobileCatalog
        ? viewportHeight + virtualizationConfig.drawDistance
        : (onEndReachedThreshold ?? 0.5) * viewportHeight
      if (distanceFromEnd >= threshold) return

      // Guard against firing onEndReached on every scroll event: skip if a
      // request was made for the same scroll height, or more often than ~800ms.
      const now = Date.now()
      const sameHeight = contentHeight === lastEndReachedHeightRef.current
      if (sameHeight && now - lastEndReachedAtRef.current < 800) return

      lastEndReachedAtRef.current = now
      lastEndReachedHeightRef.current = contentHeight
      onEndReached()
    }, [onEndReached, onEndReachedThreshold, boundedMobileCatalog, autoContinue, showNextPageLoading, virtualizationConfig.drawDistance])

    const webScrollHandler = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent
      const node = (e as any)?.target
      if (node && typeof node.scrollHeight === 'number') scrollNodeRef.current = node
      if (!hasUserScrolledRef.current && contentOffset.y > 0) {
        hasUserScrolledRef.current = true
        setHasUserScrolled(true)
      }
      evaluateEndReached(contentSize.height, layoutMeasurement.height, contentOffset.y)
    }, [evaluateEndReached])

    // Подгрузка на web висела только на событии `scroll`. Пока новая страница
    // едет, пользователь стоит внизу и не скроллит — событий нет, и если высота
    // выдачи выросла меньше порога (последняя короткая страница, широкий
    // экран, перестроение сетки), следующий onEndReached уже никто не позовёт:
    // «Загружаем ещё» висит до нового жеста. Перепроверяем геометрию после
    // каждого прихода данных.
    useEffect(() => {
      if (!isWeb || !onEndReached) return
      const node = scrollNodeRef.current
      if (!node) return
      const raf = requestAnimationFrame(() => {
        evaluateEndReached(node.scrollHeight, node.offsetHeight, node.scrollTop)
      })
      return () => cancelAnimationFrame(raf)
    }, [evaluateEndReached, onEndReached, travels.length])

    const topContentNodes = useMemo(() => {
      if (!topContent) return null
      const nodes = React.Children.toArray(topContent).filter((child) => {
        return typeof child !== 'string'
      })
      return nodes.length ? nodes : null
    }, [topContent])

    const renderRow = useCallback((item: { item: Travel[]; index: number }) => {
        const { item: rowItems, index: rowIndex } = item;
        const { cols, rowStyle, firstRowStyle, itemWrapperStyle, placeholderStyle } = rowLayout;
        const missingSlots = Math.max(0, cols - rowItems.length);
        return (
          <View
            testID={`travel-row-${rowIndex}`}
            style={rowIndex === 0 ? firstRowStyle : rowStyle}
          >
            {rowItems.map((travel, itemIndex) => (
              // Slot-stable key (position in the row), NOT travel.id. FlashList
              // recycles the row component in place with new data on scroll; keying
              // by travel.id would remount the whole cell subtree (incl. the <img>)
              // for the new travel, painting an empty frame until decode ("мигание").
              // A slot key lets React reuse the cell and just swap the image src, so
              // the browser holds the previous decoded frame until the new one decodes.
              <View
                key={`slot-${itemIndex}`}
                testID={`travel-row-${rowIndex}-item-${itemIndex}`}
                style={itemWrapperStyle}
              >
                {renderItem(travel, rowIndex * cols + itemIndex, hasUserScrolled)}
              </View>
            ))}

            {Platform.OS === 'web' && !isMobile && missingSlots > 0
              ? Array.from({ length: missingSlots }).map((_, placeholderIndex) => (
                  <View
                    key={`placeholder-${rowIndex}-${placeholderIndex}`}
                    testID={`travel-row-${rowIndex}-placeholder-${placeholderIndex}`}
                    style={placeholderStyle}
                  />
                ))
              : null}

            {!isWeb && showNextPageLoading && rowIndex === rows.length - 1 && (
              <View style={footerLoaderStyle}>
                <ActivityIndicator size="small" />
              </View>
            )}
          </View>
        )
      },
      [
        rowLayout,
        renderItem,
        hasUserScrolled,
        isMobile,
        showNextPageLoading,
        rows.length,
        footerLoaderStyle,
      ]
    )

    // #2179: один владелец прокрутки во всех фазах — FlashList смонтирован
    // всегда, до результатов его содержимое — состояние списка (ListEmptyComponent).
    const hasLoadedResults =
      !showInitialLoading && !isError && !showEmptyState && travels.length > 0

    const recommendationsId = React.useId()
    const monthlyRecommendationsPanelId = monthlyRecommendationsOnly ? `belarus-monthly-${recommendationsId}` : undefined

    const ListHeader = useMemo(() => {
      // minHeight, а не height+overflow:hidden: вкладки с собственной шапкой
      // («Хочу поехать»/«История» — заголовок, счётчик, «Смотреть все») выше
      // резерва 376px, и фиксированная высота срезала низ карточек. Резерв под
      // плейсхолдер/CLS сохраняется, рост — по контенту активной вкладки.
      const desktopMinHeight =
        Platform.OS === 'web' && !isMobile ? RECOMMENDATIONS_TOTAL_HEIGHT : undefined

      return (
        <>
          {/* Шапка — внутри списка, а его contentContainer уже даёт поле
              `contentPadding`: вторая обёртка с тем же отступом сдвигала её на
              16px правее карточек (#3918). */}
          {listIntroContent ?? null}
          {/* Публичные подборки веб-каталога доступны при любом результате поиска. */}
          {hasLoadedResults || monthlyRecommendationsPanelId || (isWeb && showRecommendations) ? (
          <View
            testID="recommendations-list-header"
            nativeID={monthlyRecommendationsPanelId}
            aria-hidden={monthlyRecommendationsPanelId && !showRecommendations ? true : undefined}
            onLayout={showRecommendations ? handleRecommendationsLayout : undefined}
            style={
              showRecommendations
                ? {
                    marginBottom: 24,
                    ...(desktopMinHeight ? { minHeight: desktopMinHeight } : {}),
                  }
                : { height: 0, overflow: 'hidden' }
            }
          >
            {showRecommendations && (
              <Suspense fallback={<RecommendationsPlaceholder />}>
                <RecommendationsTabs monthlyHighlightsCountryId={monthlyHighlightsCountryId} />
              </Suspense>
            )}
          </View>
          ) : null}
          {relaxationNotice ?? null}
        </>
      )
    }, [
      handleRecommendationsLayout,
      hasLoadedResults,
      isMobile,
      listIntroContent,
      monthlyHighlightsCountryId,
      monthlyRecommendationsPanelId,
      relaxationNotice,
      showRecommendations,
    ]);

    const handleRecommendationsToggle = useCallback(() => {
      const nextVisible = !showRecommendations
      pendingRecommendationsScrollRef.current = nextVisible
      handleRecommendationsVisibilityChange(nextVisible)
    }, [handleRecommendationsVisibilityChange, showRecommendations])

    const shouldShowSkeleton = showInitialLoading && travels.length === 0
    const initialSkeletonCount = useMemo(() => {
      if (isMobile) return 4
      return Math.max(gridColumns * 2, 6)
    }, [gridColumns, isMobile])

    // Always render the search bar, even on mobile

    // #3335: указатель страницы каталога /search?page=N — последним в подвале.
    const catalogPageFooter = useContext(SearchCatalogPageContext)?.footer ?? null
    const listFooter = useMemo(
      () => boundedMobileCatalog ? (
        <>
          {hasMore ? (
            <View
              testID="catalog-pagination-slot"
              style={{ height: 64, justifyContent: 'center', alignItems: 'center' }}
            >
              {showNextPageLoading ? (
                <ActivityIndicator size="small" accessibilityLabel={i18nT('travel:components.listTravel.RightColumn.zagruzhaem_esche_marshruty_bcf67a00')} />
              ) : !autoContinue ? (
                <Pressable
                  testID="catalog-show-more-routes"
                  accessibilityRole="button"
                  onPress={handleLoadMore}
                  style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 8, backgroundColor: colors.primary }}
                >
                  <Text style={{ color: colors.textOnPrimary, fontWeight: '600' }}>
                    {i18nT(nextPageFailed ? 'travel:components.listTravel.RightColumn.povtorit_340c3e03' : 'travel:components.listTravel.RightColumn.showMoreRoutes')}
                  </Text>
                </Pressable>
              ) : <View testID="catalog-auto-footer-placeholder" />}
            </View>
          ) : null}
          {!autoContinue ? (
            <>
              {listAfterContent}
              <ContributionBanner variant={contributionBannerVariant} />
              {catalogPageFooter}
            </>
          ) : null}
        </>
      ) : (
        <>
          {showNextPageLoading ? (
            <View
              style={[
                footerLoaderStyle,
                isWeb ? { flexDirection: 'row', alignItems: 'center', gap: 8 } : null,
              ]}
            >
              <ActivityIndicator size="small" accessibilityLabel={i18nT('travel:components.listTravel.RightColumn.zagruzhaem_esche_marshruty_bcf67a00')} />
              {isWeb ? (
                <Text style={{ fontSize: 13, color: colors.textMuted }}>{i18nT('travel:components.listTravel.RightColumn.zagruzhaem_esche_3a0d6373')}</Text>
              ) : null}
            </View>
          ) : null}
          {listAfterContent}
          <ContributionBanner variant={contributionBannerVariant} />
          {catalogPageFooter}
        </>
      ),
      [boundedMobileCatalog, hasMore, autoContinue, nextPageFailed, handleLoadMore, showNextPageLoading, footerLoaderStyle, colors.textMuted, colors.primary, colors.textOnPrimary, contributionBannerVariant, catalogPageFooter, listAfterContent]
    )
    const restingFooter = useMemo(
      () => (listAfterContent || catalogPageFooter ? (
        <>
          {listAfterContent}
          {catalogPageFooter}
        </>
      ) : null),
      [catalogPageFooter, listAfterContent],
    )

    // Стабильная ссылка: новый массив на каждом рендере заставил бы FlashList
    // перерисовывать все смонтированные ряды при любом родительском рендере.
    const flashListExtraData = useMemo(
      () => [gridColumns, hasUserScrolled] as const,
      [gridColumns, hasUserScrolled]
    )

    const listStatus = useMemo(() => hasLoadedResults ? null : (
      <RightColumnListStatus
        shouldShowSkeleton={shouldShowSkeleton}
        isRecommendationsVisible={!isWeb && isRecommendationsVisible}
        showInitialLoading={showInitialLoading}
        isError={isError}
        isOffline={isOffline}
        refetch={refetch}
        showEmptyState={showEmptyState}
        getEmptyStateMessage={getEmptyStateMessage}
        activeFiltersCount={activeFiltersCount}
        search={search}
        onClearAll={onClearAll}
        setSearch={setSearch}
        initialSkeletonCount={initialSkeletonCount}
        recommendationsSkeletonStyle={recommendationsSkeletonStyle}
        rowLayout={rowLayout}
      />
    ), [
      activeFiltersCount,
      getEmptyStateMessage,
      hasLoadedResults,
      initialSkeletonCount,
      isError,
      isOffline,
      isRecommendationsVisible,
      onClearAll,
      recommendationsSkeletonStyle,
      refetch,
      rowLayout,
      search,
      setSearch,
      shouldShowSkeleton,
      showEmptyState,
      showInitialLoading,
    ])

    // Chromium anchors to a result below the intro when the newly mounted
    // alternatives notice reflows (#2179). Keep the existing viewport offset
    // in the desktop Belarus read-first state; normal results retain anchoring.
    const suppressBrowserScrollAnchoring = isWeb && !isMobileViewport &&
      preserveIntroScroll && (showInitialLoading || Boolean(relaxationNotice))

    const listContent = useMemo(() => {
      // Web also uses FlashList to virtualize the grid and avoid unbounded DOM
      // growth across paginated pages. FlashList's internal ScrollView is the
      // single scroll container on web, so infinite scroll is driven through its
      // onScroll prop (webScrollHandler) — the same trigger used before — while
      // native relies on onEndReached.
      return (
        <FlashList
          ref={listRef as any}
          data={hasLoadedResults ? rows : EMPTY_ROWS}
          renderItem={renderRow as any}
          extraData={flashListExtraData}
          keyExtractor={(_, index) => `row-${(isMobile ? 1 : gridColumns) || 1}-${index}`}
          ListHeaderComponent={ListHeader}
          ListEmptyComponent={listStatus}
          ListFooterComponent={hasLoadedResults ? listFooter : restingFooter}
          ItemSeparatorComponent={RowSeparator}
          onEndReached={isWeb ? undefined : onEndReached}
          onEndReachedThreshold={onEndReachedThreshold}
          onScroll={isWeb ? webScrollHandler : undefined}
          refreshControl={
            isWeb ? undefined : (
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={handleRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            )
          }
          drawDistance={virtualizationConfig.drawDistance}
          contentContainerStyle={isWeb ? webContentContainerStyle : nativeContentContainerStyle}
          style={
            isWeb
              ? ({
                  flex: 1,
                  minHeight: 0,
                  WebkitOverflowScrolling: 'touch',
                  touchAction: isExport ? 'auto' : 'pan-y',
                  overscrollBehaviorY: 'contain',
                } as any)
              : undefined
          }
          overrideProps={getRightColumnScrollOwnerOverride(suppressBrowserScrollAnchoring)}
          testID={isWeb ? 'right-column-scrollview' : 'right-column-flashlist'}
          scrollEventThrottle={isWeb ? 32 : 16}
          removeClippedSubviews={!isWeb}
        />
      )
    }, [
      ListHeader,
      RowSeparator,
      restingFooter,
      listFooter,
      flashListExtraData,
      gridColumns,
      hasLoadedResults,
      isExport,
      isMobile,
      isRefreshing,
      handleRefresh,
      colors.primary,
      listRef,
      listStatus,
      nativeContentContainerStyle,
      suppressBrowserScrollAnchoring,
      onEndReached,
      onEndReachedThreshold,
      renderRow,
      rows,
      virtualizationConfig,
      webContentContainerStyle,
      webScrollHandler,
    ])

    const catalogToolbar =
      !isExport && (sortOptions.length > 0 || (showDensityToggle && onDensityChange)) ? (
        <ListCatalogToolbar
          sortOptions={sortOptions}
          sortValue={sortValue}
          onSortChange={onSortChange ?? (() => {})}
          density={density}
          onDensityChange={onDensityChange ?? (() => {})}
          showDensityToggle={showDensityToggle && !!onDensityChange}
          statusMode={statusMode}
          onStatusModeChange={onStatusModeChange}
          showStatusModeToggle={showStatusModeToggle && !!onStatusModeChange}
          contentPadding={contentPadding}
          resultsCount={isError ? undefined : total}
          resultsPending={showToolbarSearchStatus && isSearchPending}
          showResultsCount={
            isMobileViewport && !shortPhoneChrome && !isSearchPending && !showInitialLoading && !isError
          }
          compactLayout={isCompactToolbar}
          inline={isToolbarInline}
        />
      ) : null

    return (
      <View testID={testID} style={containerStyle}>
        {/* Search Header - Sticky */}
        <View
          testID="travel-catalog-search-header"
          style={[searchHeaderStyle, { minHeight: headerMinHeight }]}
        >
          <StickySearchBar
            search={search}
            onSearchChange={setSearch}
            onSearchSubmit={onSearchSubmit}
            shortSearchDraft={shortSearchDraft}
            flush={Platform.OS === 'web'}
            compactMode={isWeb ? isCompactToolbar : undefined}
            onFiltersPress={onFiltersPress}
            onToggleRecommendations={handleRecommendationsToggle}
            isRecommendationsVisible={showRecommendations}
            monthlyRecommendationsPanelId={monthlyRecommendationsPanelId}
            hasActiveFilters={activeFiltersCount > 0}
            isSearchPending={!showToolbarSearchStatus && isSearchPending}
            resultsCount={isError || (shortPhoneChrome && showInitialLoading) ? undefined : total}
            compactResultsBelow={shortPhoneChrome}
            activeFiltersCount={activeFiltersCount}
            onClearAll={onClearAll ?? (() => setSearch(''))}
            primaryAction={primaryAction}
            inlineControls={isToolbarInline ? catalogToolbar : undefined}
          />
        </View>

        {catalogToolbar && !isToolbarInline ? catalogToolbar : null}

        {topContentNodes ? (
          <View style={paddingHorizontalStyle}>{topContentNodes}</View>
        ) : null}

        {activeConditionChips.length > 0 ? (
          <View style={[paddingHorizontalStyle, activeConditionChipStyles.wrapper]}>
            {activeConditionChips.map((chip) => (
              <Pressable
                key={chip.key}
                accessibilityRole="button"
                accessibilityLabel={i18nT('travel:components.listTravel.RightColumn.ubrat_uslovie_value1_0b9ee9b1', { value1: chip.label })}
                onPress={chip.onRemove}
                style={activeConditionChipStyles.chip as any}
                testID={`active-condition-chip-${chip.key}`}
              >
                <Text numberOfLines={1} style={activeConditionChipStyles.chipText}>
                  {chip.label}
                </Text>
                <Feather name="x" size={14} color={colors.textMuted} />
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Cards + Recommendations */}
        <View
          ref={cardsOwnerRef}
          testID="cards-scroll-container"
          {...SCREEN_CONTENT_FIRST_PROPS}
          style={cardsWrapperStyle}
        >
          {listContent}
        </View>
      </View>
    )
  }
)

export default memo(RightColumn, areRightColumnPropsEqual)
