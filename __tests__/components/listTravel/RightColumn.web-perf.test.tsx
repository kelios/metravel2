import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Platform, StyleSheet } from 'react-native'

import { ThemeProvider } from '@/hooks/useTheme'
import { WEB_ROW_HEIGHT_DESKTOP } from '@/components/listTravel/rightColumnModel'

jest.mock('@shopify/flash-list', () => {
  const React = require('react')
  const { View } = require('react-native')

  return {
    FlashList: React.forwardRef((props: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({ scrollToOffset: jest.fn() }), [])
      return (
        <View testID={props.testID} onScroll={props.onScroll}>
          {props.ListHeaderComponent ?? null}
          {Array.isArray(props.data)
            ? props.data.map((item: any, index: number) => (
                <React.Fragment key={`flashlist-item-${index}`}>
                  {props.renderItem?.({ item, index })}
                </React.Fragment>
              ))
            : null}
          {props.ListFooterComponent ?? null}
        </View>
      )
    }),
  }
})

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
  }),
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
  }),
}))

jest.mock('@/components/mainPage/StickySearchBar', () => {
  const React = require('react')
  const { Text } = require('react-native')
  return function MockStickySearchBar() {
    return React.createElement(Text, { testID: 'sticky-search-bar-mock' }, 'search')
  }
})

jest.mock('@/components/listTravel/RecommendationsTabs', () => {
  const React = require('react')
  const { Text } = require('react-native')
  return function MockRecommendationsTabs() {
    return React.createElement(Text, { testID: 'recommendations-tabs-mock' }, 'recommendations')
  }
})

jest.mock('@/components/ui/SkeletonLoader', () => {
  const React = require('react')
  const { Text } = require('react-native')
  return {
    // Каркас каталога — TravelListItemSkeleton на SkeletonLoader (#2253).
    SkeletonLoader: () => React.createElement(Text, { testID: 'skeleton-loader-mock' }, 'skeleton'),
  }
})

jest.mock('@/components/ui/EmptyState', () => {
  const React = require('react')
  const { Text } = require('react-native')
  return function MockEmptyState(props: any) {
    return React.createElement(Text, { testID: 'empty-state-mock' }, props?.title ?? 'empty')
  }
})

let RightColumn: any

const renderWithProviders = async (ui: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  const rendered = await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>{ui}</ThemeProvider>
    </QueryClientProvider>
  )

  return {
    ...rendered,
    rerenderWithProviders: async (nextUi: React.ReactElement) => {
      const nextTree = (
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>{nextUi}</ThemeProvider>
        </QueryClientProvider>
      )
      const rerenderAsync = (rendered as { rerenderAsync?: (ui: React.ReactElement) => Promise<void> }).rerenderAsync
      if (rerenderAsync) {
        await rerenderAsync(nextTree)
        return
      }
      await rendered.rerender(nextTree)
    },
  }
}

const baseTravels: any[] = [
  { id: 1, name: 'A' },
  { id: 2, name: 'B' },
  { id: 3, name: 'C' },
]

const renderItem = (travel: any) => {
  const { Text } = require('react-native')
  return <Text testID={`travel-card-${String(travel.id)}`}>{travel.name}</Text>
}

const createRightColumn = (props: Record<string, unknown> = {}) => (
  <RightColumn
    search=""
    setSearch={jest.fn()}
    isRecommendationsVisible={false}
    handleRecommendationsVisibilityChange={jest.fn()}
    activeFiltersCount={0}
    total={baseTravels.length}
    contentPadding={16}
    showInitialLoading={false}
    isError={false}
    showEmptyState={false}
    getEmptyStateMessage={null}
    travels={baseTravels as any}
    gridColumns={2}
    isMobile={false}
    showNextPageLoading={false}
    refetch={jest.fn()}
    renderItem={renderItem as any}
    {...props}
  />
)

const getFlattenedRowStyle = (index = 0) => {
  const row = screen.getByTestId(`travel-row-${index}`)
  return StyleSheet.flatten(row.props.style) as Record<string, unknown>
}

describe('RightColumn web row paint optimization', () => {
  beforeAll(() => {
    Platform.OS = 'web'
    Platform.select = (obj: Record<string, unknown>) => obj.web || obj.default
    RightColumn = require('@/components/listTravel/RightColumn').default
  })

  beforeEach(() => {
    Platform.OS = 'web'
  })

  it('paints the first visible row eagerly and defers later web rows', async () => {
    await renderWithProviders(createRightColumn())

    expect(getFlattenedRowStyle()).toMatchObject({
      contentVisibility: 'visible',
      containIntrinsicSize: 'none',
    })
    expect(getFlattenedRowStyle(1)).toMatchObject({
      contentVisibility: 'auto',
      containIntrinsicSize: `auto ${WEB_ROW_HEIGHT_DESKTOP}px`,
    })
  })

  it('keeps an open collection available when search has no matches', async () => {
    await renderWithProviders(createRightColumn({
      search: 'нет совпадений',
      isRecommendationsVisible: true,
      travels: [],
      total: 0,
      showEmptyState: true,
    }))

    expect(await screen.findByTestId('recommendations-tabs-mock')).toBeTruthy()
  })

  it('drops deferred paint hints when export mode is enabled', async () => {
    const { rerenderWithProviders } = await renderWithProviders(createRightColumn())

    expect(getFlattenedRowStyle().contentVisibility).toBe('visible')
    expect(getFlattenedRowStyle().containIntrinsicSize).toBe('none')

    await rerenderWithProviders(createRightColumn({ isExport: true }))

    expect(getFlattenedRowStyle().contentVisibility).toBeUndefined()
    expect(getFlattenedRowStyle().containIntrinsicSize).toBeUndefined()
  })

  it('demotes recycled card media after the first web scroll', async () => {
    const renderItemSpy = jest.fn((travel: any, _index: number, hasUserScrolled?: boolean) => {
      const { Text } = require('react-native')
      return <Text testID={`travel-card-${String(travel.id)}`}>{String(hasUserScrolled)}</Text>
    })

    await renderWithProviders(createRightColumn({ renderItem: renderItemSpy }))

    expect(renderItemSpy.mock.calls.some((call) => call[2] === false)).toBe(true)
    const callsBeforeScroll = renderItemSpy.mock.calls.length

    await fireEvent.scroll(screen.getByTestId('right-column-scrollview'), {
      nativeEvent: {
        layoutMeasurement: { height: 844 },
        contentOffset: { y: 120 },
        contentSize: { height: 2400 },
      },
    })

    await waitFor(() => {
      const callsAfterScroll = renderItemSpy.mock.calls.slice(callsBeforeScroll)
      expect(callsAfterScroll.length).toBeGreaterThan(0)
      expect(callsAfterScroll.every((call) => call[2] === true)).toBe(true)
    })
  })

  it.each([1, 3])('continues search past page three and resumes after retry with %i columns', async gridColumns => {
    const onEndReached = jest.fn()
    const props = {
      gridColumns, isMobile: gridColumns === 1, continuousCatalog: true,
      hasMore: true, onEndReached,
    }
    const { rerenderWithProviders } = await renderWithProviders(createRightColumn(props))
    const scroll = () => fireEvent.scroll(screen.getByTestId('right-column-scrollview'), {
      nativeEvent: { layoutMeasurement: { height: 800 }, contentOffset: { y: 1550 }, contentSize: { height: 2400 } },
    })
    expect(screen.getByTestId('catalog-auto-footer-placeholder')).toBeTruthy()
    await scroll()
    expect(onEndReached).toHaveBeenCalledTimes(1)
    await rerenderWithProviders(createRightColumn({ ...props, showNextPageLoading: true }))
    await scroll()
    await rerenderWithProviders(createRightColumn({ ...props, nextPageFailed: true }))
    await scroll()
    expect(onEndReached).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('travel-card-1')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('catalog-show-more-routes'))
    expect(onEndReached).toHaveBeenCalledTimes(2)
    await rerenderWithProviders(createRightColumn({ ...props, travels: [...baseTravels, { id: 4, name: 'D' }] }))
    expect(screen.queryByTestId('catalog-show-more-routes')).toBeNull()
    await scroll()
    expect(onEndReached).toHaveBeenCalledTimes(3)
    await rerenderWithProviders(createRightColumn({ ...props, hasMore: false }))
    await scroll()
    expect(onEndReached).toHaveBeenCalledTimes(3)
    expect(screen.queryByTestId('catalog-pagination-slot')).toBeNull()
  })

  it('rechecks a short page after RN Web scroll events without a DOM target', async () => {
    const onEndReached = jest.fn()
    const listRef = React.createRef<{ getScrollableNode?: () => unknown }>()
    const props = { continuousCatalog: true, hasMore: true, onEndReached, listRef }
    const { rerenderWithProviders } = await renderWithProviders(createRightColumn(props))
    const node = { scrollHeight: 2400, offsetHeight: 800, scrollTop: 1600 }
    await fireEvent.scroll(screen.getByTestId('right-column-scrollview'), {
      nativeEvent: { layoutMeasurement: { height: 800 }, contentOffset: { y: 1600 }, contentSize: { height: 2400 } },
    })
    await rerenderWithProviders(createRightColumn({ ...props, showNextPageLoading: true }))
    expect(onEndReached).toHaveBeenCalledTimes(1)
    listRef.current!.getScrollableNode = () => node
    node.scrollHeight += 180
    await rerenderWithProviders(createRightColumn({ ...props, travels: [...baseTravels, { id: 4, name: 'D' }] }))
    await waitFor(() => expect(onEndReached).toHaveBeenCalledTimes(2))
  })

  it('starts mobile continuation a viewport plus recycler lookahead before the end', async () => {
    const onEndReached = jest.fn()
    const { rerenderWithProviders } = await renderWithProviders(createRightColumn({
      gridColumns: 1, isMobile: true, isMobileViewport: true,
      continuousCatalog: true, hasMore: true, onEndReached,
    }))
    const scroll = (offset: number) => fireEvent.scroll(screen.getByTestId('right-column-scrollview'), {
      nativeEvent: { layoutMeasurement: { height: 676 }, contentOffset: { y: offset }, contentSize: { height: 4000 } },
    })
    // 676 viewport + actual mobile FlashList drawDistance 760 = 1436.
    await scroll(1800) // 1524 pixels left: not in the lookahead.
    expect(onEndReached).not.toHaveBeenCalled()
    await scroll(2000) // 1324 left: fetch before any footer can enter view.
    expect(onEndReached).toHaveBeenCalledTimes(1)
    await rerenderWithProviders(createRightColumn({
      continuousCatalog: true, hasMore: true, gridColumns: 2, isMobile: false, onEndReached,
    }))
    await scroll(2000)
    expect(onEndReached).toHaveBeenCalledTimes(1)
  })

  it('updates compact toolbar status props through the memo boundary', async () => {
    const onDensityChange = jest.fn()
    const onStatusModeChange = jest.fn()
    const refetch = jest.fn()
    const { rerenderWithProviders } = await renderWithProviders(
      createRightColumn({
        isCompactToolbar: true,
        showDensityToggle: true,
        onDensityChange,
        showStatusModeToggle: true,
        onStatusModeChange,
        statusMode: 'all',
        refetch,
      }),
    )

    expect(screen.getByTestId('travel-status-all').props.accessibilityState.selected).toBe(true)

    await rerenderWithProviders(
      createRightColumn({
        isCompactToolbar: true,
        showDensityToggle: true,
        onDensityChange,
        showStatusModeToggle: true,
        onStatusModeChange,
        statusMode: 'published',
        refetch,
      }),
    )

    expect(screen.getByTestId('travel-status-published').props.accessibilityState.selected).toBe(true)
  })
})
