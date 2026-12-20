import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import { ARTICLE_SLOT_PANEL_ID } from '@/components/games/slot/articleSlotSource'
import TravelInTripLine from '@/components/travel/details/sections/TravelInTripLine.web'
import { TravelLoaderDataContext, type TravelLoaderPayload } from '@/components/travel/details/travelLoaderData'

jest.mock('@/utils/growthFunnelAnalytics', () => ({ trackQuestCardClicked: jest.fn() }))
jest.mock('expo-router', () => {
  const mockReact = require('react')
  return {
    router: { push: jest.fn() },
    Link: ({ href, asChild, children, ...props }: any) => (asChild
      ? mockReact.cloneElement(mockReact.Children.only(children), { ...props, href })
      : mockReact.createElement('a', { ...props, href }, children)),
  }
})

const quest = (questId: string) => ({
  quest: { id: 1, quest_id: questId, title: questId, city_id: '11', city_name: 'Несвиж', city_alias: 'nesvizh' },
  score: 160,
  distance_km: 0.4,
})
const payload = (quests: unknown[]): TravelLoaderPayload => ({
  travel: { id: 201, slug: 'nesvizh-i-mir' },
  routeKey: 'nesvizh-i-mir',
  mediaPartial: false,
  serverDescriptionSanitized: true,
  linkGraph: { state: 'available', quests, related: [] },
} as unknown as TravelLoaderPayload)

const renderLine = (travel: Record<string, unknown>, quests: unknown[], unavailable = false) => render(
  <TravelInTripLine travel={travel as any} unavailable={unavailable} />,
  { wrapper: ({ children }: { children: ReactNode }) => (
    <TravelLoaderDataContext.Provider value={payload(quests)}>{children}</TravelLoaderDataContext.Provider>
  ) },
)

describe('the «В дорогу» entry line at the top of an article (#4275)', () => {
  it('is one line for the activities of the article and the city quest', async () => {
    await renderLine({ id: 201, slug: 'nesvizh-i-mir' }, [quest('nesvizh-castle'), quest('nesvizh-park')])

    const line = screen.getByTestId('travel-in-trip-line')
    expect(line.props.accessibilityLabel).toBe('В дорогу: раскраска, задания по маршруту и квест')
    // Якорная ссылка на панель под текстом.
    expect(line.props.href).toBe(`/travels/nesvizh-i-mir#${ARTICLE_SLOT_PANEL_ID}`)
    // Вторая строка над текстом не появляется: квест стоит элементом панели.
    expect(screen.queryByTestId('travel-quest-teaser')).toBeNull()
  })

  it('lists only the activities when the city has no quest', async () => {
    await renderLine({ id: 133, slug: 'isloch' }, [])

    expect(screen.getByText('В дорогу: раскраска')).toBeTruthy()
  })

  it('says «games» for an article whose activities are known only by their number', async () => {
    await renderLine({ id: 42, slug: 'grodno', activities_count: 2 }, [])

    expect(screen.getByText('В дорогу: игры')).toBeTruthy()
  })

  it('keeps the plain quest line for an article without activities', async () => {
    await renderLine({ id: 42, slug: 'grodno', activities_count: 0 }, [quest('grodno-royal')])

    expect(screen.queryByTestId('travel-in-trip-line')).toBeNull()
    expect(screen.getByTestId('travel-quest-teaser').props.href).toBe('/quests/11/grodno-royal')
  })

  it('draws nothing for an article without activities and without quests', async () => {
    const view = await renderLine({ id: 42, slug: 'grodno' }, [])

    expect(view.toJSON()).toBeNull()
  })

  it('gives way to the quest line when the block turned out to be empty', async () => {
    await renderLine({ id: 201, slug: 'nesvizh-i-mir' }, [quest('nesvizh-castle')], true)

    expect(screen.queryByTestId('travel-in-trip-line')).toBeNull()
    expect(screen.getByTestId('travel-quest-teaser')).toBeTruthy()
  })

  it('scrolls the article to the block and moves focus there', async () => {
    const panel = { closest: jest.fn(() => null), scrollIntoView: jest.fn(), focus: jest.fn(), isConnected: true }
    const getElementById = jest.spyOn(document, 'getElementById')
      .mockImplementation((id: string) => (id === ARTICLE_SLOT_PANEL_ID ? panel as unknown as HTMLElement : null))
    try {
      await renderLine({ id: 201, slug: 'nesvizh-i-mir' }, [])
      const event = { preventDefault: jest.fn() }
      await fireEvent.press(screen.getByTestId('travel-in-trip-line'), event)
      // Переход по якорю заменён своей прокруткой: под липкую шапку и с переносом фокуса.
      expect(event.preventDefault).toHaveBeenCalled()
      // Прокрутка живёт в отложенном чанке панели: нажатие дожидается его загрузки.
      await waitFor(() => expect(panel.focus).toHaveBeenCalledWith({ preventScroll: true }))
    } finally {
      getElementById.mockRestore()
    }

    expect(panel.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  })

  it('leaves a modified click (new tab) to the browser', async () => {
    const getElementById = jest.spyOn(document, 'getElementById')
    try {
      await renderLine({ id: 201, slug: 'nesvizh-i-mir' }, [])
      const event = { preventDefault: jest.fn(), ctrlKey: true, button: 0 }
      await fireEvent.press(screen.getByTestId('travel-in-trip-line'), event)

      expect(event.preventDefault).not.toHaveBeenCalled()
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(getElementById).not.toHaveBeenCalledWith(ARTICLE_SLOT_PANEL_ID)
    } finally {
      getElementById.mockRestore()
    }
  })
})
