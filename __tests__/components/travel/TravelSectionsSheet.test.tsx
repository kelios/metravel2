import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { DeviceEventEmitter, Platform } from 'react-native'

import TravelSectionsSheet from '@/components/travel/TravelSectionsSheet'
import { useTravelSectionsStore } from '@/stores/travelSectionsStore'
import { requestArticleReadingSearch } from '@/components/travel/reading/articleReadingSearchRequest'
import * as responsiveness from '@/hooks/useResponsive'

jest.mock('@/components/travel/reading/articleReadingSearchRequest', () => ({ requestArticleReadingSearch: jest.fn(() => true) }))

describe('TravelSectionsSheet', () => {
  const links = [
    { key: 'gallery', label: 'Галерея', icon: 'image' },
    { key: 'map', label: 'Карта маршрута', icon: 'map', meta: '3' },
  ]

  beforeEach(() => {
    useTravelSectionsStore.setState({ pendingOpen: false })
  })

  it('shows the active section in the trigger, groups sections, and navigates', async () => {
    const onNavigate = jest.fn()
    const { getByTestId, getByText, queryByTestId } = await render(
      <TravelSectionsSheet links={links} activeSection="gallery" onNavigate={onNavigate} />
    )

    expect(getByText('Раздел')).toBeTruthy()
    expect(getByText('Галерея')).toBeTruthy()

    await fireEvent.press(getByTestId('travel-sections-trigger'))
    expect(getByTestId('travel-sections-sheet')).toBeTruthy()
    expect(getByText('Основное')).toBeTruthy()
    expect(getByText('Маршрут')).toBeTruthy()

    await fireEvent.press(getByTestId('travel-sections-item-map'))

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('map')
      expect(queryByTestId('travel-sections-sheet')).toBeNull()
    })
  })

  it('delegates native section navigation exactly once without an event bridge duplicate', async () => {
    const oldPlatform = Platform.OS
    Platform.OS = 'android'
    const emit = jest.spyOn(DeviceEventEmitter, 'emit')
    const onNavigate = jest.fn()
    try {
      const { getByTestId } = await render(
        <TravelSectionsSheet links={links} activeSection="gallery" onNavigate={onNavigate} />
      )
      await fireEvent.press(getByTestId('travel-sections-trigger'))
      await fireEvent.press(getByTestId('travel-sections-item-map'))
      expect(onNavigate.mock.calls).toEqual([['map']])
      expect(emit).not.toHaveBeenCalledWith('open-section', 'map')
    } finally {
      emit.mockRestore()
      Platform.OS = oldPlatform
    }
  })

  it('opens on a header request and does not re-open itself on a later mount', async () => {
    const first = await render(
      <TravelSectionsSheet links={links} activeSection="gallery" onNavigate={jest.fn()} />
    )
    expect(first.queryByTestId('travel-sections-sheet')).toBeNull()

    await act(() => {
      useTravelSectionsStore.getState().requestOpen()
    })
    expect(first.getByTestId('travel-sections-sheet')).toBeTruthy()
    expect(useTravelSectionsStore.getState().pendingOpen).toBe(false)

    // Следующая статья: шит монтируется заново, запрос уже обработан — меню
    // должно остаться закрытым (иначе оно открывается сразу при входе).
    await first.unmount()
    const next = await render(
      <TravelSectionsSheet links={links} activeSection="gallery" onNavigate={jest.fn()} />
    )
    expect(next.queryByTestId('travel-sections-sheet')).toBeNull()
  })

  it('honours a request made before it mounted', async () => {
    await act(() => {
      useTravelSectionsStore.getState().requestOpen()
    })

    const { getByTestId } = await render(
      <TravelSectionsSheet links={links} activeSection="gallery" onNavigate={jest.fn()} />
    )

    expect(getByTestId('travel-sections-sheet')).toBeTruthy()
  })

  it('offers published mobile web article search through exactly one existing description navigation', async () => {
    const priorPlatform = Platform.OS
    const priorUrl = window.location.href
    window.history.replaceState({}, '', '/travels/public-article')
    Platform.OS = 'web'
    const mobile = jest.spyOn(responsiveness, 'useResponsive')
    mobile.mockReturnValue({ isMobile: true } as ReturnType<typeof responsiveness.useResponsive>)
    const onNavigate = jest.fn()
    const articleLinks = [...links, { key: 'description', label: 'Описание', icon: 'book' }]
    try {
      jest.mocked(requestArticleReadingSearch).mockClear()
      const current = await render(<TravelSectionsSheet links={articleLinks} activeSection="gallery" onNavigate={onNavigate} readingTarget={{ articleId: 42, path: "/travels/public-article" }} />)
      await fireEvent.press(current.getByTestId('travel-sections-trigger'))
      await fireEvent.press(current.getByTestId('travel-sections-search-article'))
      expect(requestArticleReadingSearch).toHaveBeenCalledTimes(1)
      expect(requestArticleReadingSearch).toHaveBeenCalledWith(42, "/travels/public-article")
      expect(onNavigate.mock.calls).toEqual([['description']])
      await current.unmount()
      // Лист есть и на планшете: липкой кнопки поиска над текстом больше нет ни на одной ширине.
      mobile.mockReturnValue({ isMobile: false } as ReturnType<typeof responsiveness.useResponsive>)
      const tablet = await render(<TravelSectionsSheet links={articleLinks} activeSection="gallery" onNavigate={onNavigate} readingTarget={{ articleId: 42, path: "/travels/public-article" }} />)
      await fireEvent.press(tablet.getByTestId('travel-sections-trigger'))
      expect(tablet.getByTestId('travel-sections-search-article')).toBeTruthy()
      await tablet.unmount()
      mobile.mockReturnValue({ isMobile: true } as ReturnType<typeof responsiveness.useResponsive>)
      const unpublished = await render(<TravelSectionsSheet links={articleLinks} activeSection="gallery" onNavigate={onNavigate} />)
      await fireEvent.press(unpublished.getByTestId('travel-sections-trigger'))
      expect(unpublished.queryByTestId('travel-sections-search-article')).toBeNull()
      await unpublished.unmount()
      window.history.replaceState({}, '', '/travels/42')
      const preview = await render(<TravelSectionsSheet links={articleLinks} activeSection="gallery" onNavigate={onNavigate} readingTarget={{ articleId:42, path:"/travels/42" }} />)
      await fireEvent.press(preview.getByTestId('travel-sections-trigger'))
      expect(preview.queryByTestId('travel-sections-search-article')).toBeNull()
      await preview.unmount()
    } finally { mobile.mockRestore(); Platform.OS = priorPlatform; window.history.replaceState({}, '', priorUrl) }
  })

})
