import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react-native'

import { ARTICLE_SLOT_PANEL_ID } from '@/components/games/slot/articleSlotSource'
import { ACTIVITY_SLOT_MAX } from '@/components/games/slot/activitySlotRules'
import { articleSlotSource } from '@/components/games/slot/articleSlotSource'
import TravelInTripPanel, {
  IN_TRIP_MAX_ROWS, inTripReservedHeight,
} from '@/components/travel/details/sections/TravelInTripPanel.web'
import { TravelLoaderDataContext, type TravelLoaderPayload } from '@/components/travel/details/travelLoaderData'
import { trackQuestCardClicked } from '@/utils/growthFunnelAnalytics'

jest.mock('@/utils/growthFunnelAnalytics', () => ({ trackQuestCardClicked: jest.fn() }))
// Содержимое блока проверяет свой набор (`ActivitySlotSection.test.tsx`); здесь — что рамка
// статьи передаёт ему и когда вообще его грузит.
const mockSection = jest.fn()
jest.mock('@/components/games/slot/ActivitySlotSection', () => {
  const { Pressable, Text } = require('react-native')
  return {
    __esModule: true,
    default: (props: any) => {
      mockSection(props)
      return (
        <Pressable testID="in-trip-quest" onPress={props.quest?.onPress}>
          <Text>{props.quest?.label ?? 'no quest'}</Text>
        </Pressable>
      )
    },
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

const renderPanel = (travel: Record<string, unknown>, quests: unknown[], onUnavailable = jest.fn()) => render(
  <TravelInTripPanel travel={travel as any} onUnavailable={onUnavailable} />,
  { wrapper: ({ children }: { children: ReactNode }) => (
    <TravelLoaderDataContext.Provider value={payload(quests)}>{children}</TravelLoaderDataContext.Provider>
  ) },
)

describe('the «В дорогу» panel frame of an article (#4275)', () => {
  beforeEach(() => {
    mockSection.mockClear()
    jest.mocked(trackQuestCardClicked).mockClear()
  })

  it('draws nothing and loads nothing for an article without activities', async () => {
    const view = await renderPanel({ id: 42, slug: 'grodno', activities_count: 0 }, [quest('grodno-royal')])

    expect(view.toJSON()).toBeNull()
    expect(mockSection).not.toHaveBeenCalled()
  })

  it('gives the entry line a focusable target and hands the article context to the block', async () => {
    const onUnavailable = jest.fn()
    const travel = { id: 201, slug: 'nesvizh-i-mir', travelAddress: [{ id: 1 }] }
    await renderPanel(travel, [], onUnavailable)

    expect(await screen.findByText('no quest')).toBeTruthy()
    const frame = screen.getByTestId('travel-in-trip')
    expect(frame.props.nativeID).toBe(ARTICLE_SLOT_PANEL_ID)
    expect(frame.props.tabIndex).toBe(-1)
    expect(mockSection.mock.calls.at(-1)?.[0]).toMatchObject({
      context: {
        kind: 'travel',
        source: { travelId: 201, catalogCount: 0, firstRelease: ['coloring', 'route-tasks'] },
        points: travel.travelAddress,
        // Статья без объявленного языка написана по-русски.
        pageLocale: 'ru',
      },
      quest: null,
      onUnavailable,
    })
  })

  it('adds the city quest as one row and reports its click with the block as the source', async () => {
    await renderPanel({ id: 201, slug: 'nesvizh-i-mir' }, [quest('nesvizh-castle')])

    await fireEvent.press(await screen.findByTestId('in-trip-quest'))

    expect(mockSection.mock.calls.at(-1)?.[0].quest).toMatchObject({ href: '/quests/11/nesvizh-castle' })
    expect(trackQuestCardClicked).toHaveBeenCalledWith({
      source: 'travel_detail_in_trip',
      questId: 'nesvizh-castle',
      cityId: '11',
      contextId: 201,
    })
  })
})

describe('the height the frame keeps for the block before it loads (#4275)', () => {
  it('counts the same number of rows the block shows', () => {
    expect(IN_TRIP_MAX_ROWS).toBe(ACTIVITY_SLOT_MAX)
  })

  it('grows with the rows and stops at the limit of the block', () => {
    const sheet = articleSlotSource({ id: 133 })!
    const both = articleSlotSource({ id: 201 })!
    const many = articleSlotSource({ id: 42, activities_count: 7 })!

    expect(inTripReservedHeight(both, false) - inTripReservedHeight(sheet, false)).toBe(96)
    expect(inTripReservedHeight(sheet, true)).toBe(inTripReservedHeight(both, false))
    expect(inTripReservedHeight(many, true)).toBe(inTripReservedHeight(both, true))
  })
})
