// Новая выборка каталога открывается с первой карточки: после длинного списка
// срез страны из трёх квестов показывал только последнюю (прокрутка оставалась прежней).
import React from 'react'
import { FlatList, Platform, ScrollView } from 'react-native'
import { render, renderHook, screen } from '@testing-library/react-native'

jest.mock('@/hooks/useQuestPlayersCount', () => ({ useQuestPlayersCount: () => null }))
jest.mock('@/screens/tabs/QuestsSeoIntroFaq', () => ({ __esModule: true, default: () => null }))

import QuestsContentPanel from '@/screens/tabs/QuestsContentPanel'
import { useQuestCatalogScrollReset } from '@/screens/tabs/useQuestCatalogScrollReset'

type Target = { scrollTo: jest.Mock; getScrollableNode?: () => unknown }

const mount = async (initialKey: string, target: Target) => renderHook(
  ({ selectionKey }: { selectionKey: string }) => {
    const ref = useQuestCatalogScrollReset<Target>(selectionKey)
    ref.current = target
    return ref
  },
  { initialProps: { selectionKey: initialKey } },
)

describe('useQuestCatalogScrollReset', () => {
  it('keeps the first render where it is', async () => {
    const target = { scrollTo: jest.fn() }
    await mount('country:BY', target)
    expect(target.scrollTo).not.toHaveBeenCalled()
  })

  it('returns to the top when the selection changes', async () => {
    const target = { scrollTo: jest.fn() }
    const hook = await mount('country:BY', target)
    await hook.rerender({ selectionKey: 'country:JP' })
    expect(target.scrollTo).toHaveBeenCalledTimes(1)
    expect(target.scrollTo).toHaveBeenCalledWith({ y: 0, animated: false })
  })

  it('leaves the reader in place while the selection is the same', async () => {
    const target = { scrollTo: jest.fn() }
    const hook = await mount('country:JP', target)
    await hook.rerender({ selectionKey: 'country:JP' })
    expect(target.scrollTo).not.toHaveBeenCalled()
  })
})

describe('useQuestCatalogScrollReset on the phone list in the app', () => {
  type ListTarget = { scrollToOffset: jest.Mock }

  const mountList = async (initialKey: string, target: ListTarget) => renderHook(
    ({ selectionKey }: { selectionKey: string }) => {
      const ref = useQuestCatalogScrollReset<ListTarget>(selectionKey)
      ref.current = target
      return ref
    },
    { initialProps: { selectionKey: initialKey } },
  )

  it('returns the list to its start when the selection changes', async () => {
    const target = { scrollToOffset: jest.fn() }
    const hook = await mountList('country:BY', target)
    expect(target.scrollToOffset).not.toHaveBeenCalled()

    await hook.rerender({ selectionKey: 'country:JP' })
    expect(target.scrollToOffset).toHaveBeenCalledTimes(1)
    expect(target.scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: false })

    await hook.rerender({ selectionKey: 'country:JP' })
    expect(target.scrollToOffset).toHaveBeenCalledTimes(1)
  })
})

describe('useQuestCatalogScrollReset on web', () => {
  const originalPlatform = Platform.OS
  beforeEach(() => { Platform.OS = 'web' })
  afterEach(() => { Platform.OS = originalPlatform })

  /** jsdom не считает layout: геометрию и изменяемый scrollTop задаём руками. */
  const scrolledColumn = (scrollTop: number, behaviorAtWrite: string[]) => {
    const node = document.createElement('div')
    node.style.scrollBehavior = 'smooth'
    Object.defineProperty(node, 'clientHeight', { value: 690, configurable: true })
    Object.defineProperty(node, 'scrollHeight', { value: 1232, configurable: true })
    let top = scrollTop
    Object.defineProperty(node, 'scrollTop', {
      get: () => top,
      set: (next: number) => {
        behaviorAtWrite.push(node.style.scrollBehavior)
        top = next
      },
      configurable: true,
    })
    return node
  }

  it('jumps the smooth-scrolling column to the top at once and restores its style', async () => {
    const behaviorAtWrite: string[] = []
    const node = scrolledColumn(542, behaviorAtWrite)
    const target = { scrollTo: jest.fn(), getScrollableNode: () => node }
    const hook = await mount('country:BY', target)

    await hook.rerender({ selectionKey: 'country:JP' })

    expect(node.scrollTop).toBe(0)
    // Смещение записано при снятом smooth — иначе колонка анимировалась бы через старую позицию.
    expect(behaviorAtWrite).toEqual(['auto'])
    expect(node.style.scrollBehavior).toBe('smooth')
    expect(target.scrollTo).not.toHaveBeenCalled()
  })

  it('does not touch a column that is already at the top', async () => {
    const behaviorAtWrite: string[] = []
    const node = scrolledColumn(0, behaviorAtWrite)
    const hook = await mount('country:BY', { scrollTo: jest.fn(), getScrollableNode: () => node })
    await hook.rerender({ selectionKey: 'country:JP' })
    expect(behaviorAtWrite).toEqual([])
  })
})

describe('QuestsContentPanel scroll on selection change', () => {
  const baseProps = {
    styles: new Proxy({}, { get: () => ({}) }),
    colors: new Proxy({}, { get: () => '#000' }),
    dataLoaded: true,
    viewMode: 'map' as const,
    mapSlot: <></>,
    selectedCityId: 'country:BY',
    selectedCityName: 'Беларусь',
    nearbyId: '__nearby__',
    onSearchChange: jest.fn(),
    questsAll: [],
    questCardWidth: 300,
    userLoc: null,
    isMapAreaActive: false,
    geoMessage: null,
    geoRequesting: false,
    radiiLg: 12,
    isMobile: false,
    filtersActive: true,
    onResetFilters: jest.fn(),
    onShowNearby: jest.fn(),
    onOpenFilterDrawer: jest.fn(),
    onToggleViewMode: jest.fn(),
  }

  it('scrolls the catalog to the top for a new place and not for a rerender of the same place', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {})
    const view = await render(<QuestsContentPanel {...baseProps} />)
    await screen.findByTestId('quests-content')
    expect(scrollTo).not.toHaveBeenCalled()

    await view.rerender(<QuestsContentPanel {...baseProps} geoRequesting />)
    expect(scrollTo).not.toHaveBeenCalled()

    await view.rerender(<QuestsContentPanel {...baseProps} selectedCityId="country:JP" selectedCityName="Япония" />)
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false })
    scrollTo.mockRestore()
  })

  // Телефон в приложении: выдача — виртуализированный список, а не ScrollView.
  it('returns the phone list to its start for a new place, search or order', async () => {
    const scrollToOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {})
    const phoneProps = { ...baseProps, viewMode: 'list' as const, isMobile: true }
    const view = await render(<QuestsContentPanel {...phoneProps} />)
    await screen.findByTestId('quests-virtualized-list')
    expect(scrollToOffset).not.toHaveBeenCalled()

    await view.rerender(<QuestsContentPanel {...phoneProps} geoRequesting />)
    expect(scrollToOffset).not.toHaveBeenCalled()

    await view.rerender(<QuestsContentPanel {...phoneProps} selectedCityId="country:JP" selectedCityName="Япония" />)
    expect(scrollToOffset).toHaveBeenCalledTimes(1)
    expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 0, animated: false })

    await view.rerender(
      <QuestsContentPanel {...phoneProps} selectedCityId="country:JP" selectedCityName="Япония" searchQuery="tokyo" appliedSearchTerm="tokyo" />,
    )
    expect(scrollToOffset).toHaveBeenCalledTimes(2)

    await view.rerender(
      <QuestsContentPanel
        {...phoneProps}
        selectedCityId="country:JP"
        selectedCityName="Япония"
        searchQuery="tokyo"
        appliedSearchTerm="tokyo"
        activeSortOrder="popular"
      />,
    )
    expect(scrollToOffset).toHaveBeenCalledTimes(3)
    scrollToOffset.mockRestore()
  })
})
