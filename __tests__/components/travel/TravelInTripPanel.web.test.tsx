import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react-native'

import { ARTICLE_SLOT_PANEL_ID } from '@/components/games/slot/articleSlotSource'
import { ACTIVITY_SLOT_MAX } from '@/components/games/slot/activitySlotRules'
import { articleSlotSource } from '@/components/games/slot/articleSlotSource'
import { scrollToInTripPanel } from '@/components/travel/details/sections/TravelInTripBody.web'
import { readFileSync } from 'fs'
import { join } from 'path'
import TravelInTripPanel, {
  IN_TRIP_MAX_ROWS, IN_TRIP_RESERVE, IN_TRIP_RESERVE_WIDE_MIN, inTripReservedHeight, inTripReservedRows,
} from '@/components/travel/details/sections/TravelInTripPanel.web'
import { TravelLoaderDataContext, type TravelLoaderPayload } from '@/components/travel/details/travelLoaderData'
import { trackQuestCardClicked } from '@/utils/growthFunnelAnalytics'
import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset'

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
    expect(inTripReservedRows(many, true)).toBe(IN_TRIP_MAX_ROWS)
  })

  // #4410: замер статьи 201 — панель 389 px на 390 и 306 px на 1440; резерв с 768 px ниже.
  it('keeps a lower reserve from 768 px, close to the measured panel at both widths', () => {
    const both = articleSlotSource({ id: 201 })!
    expect(Math.abs(inTripReservedHeight(both, false, 'phone') - 389)).toBeLessThanOrEqual(8)
    expect(Math.abs(inTripReservedHeight(both, false, 'wide') - 306)).toBeLessThanOrEqual(8)
  })

  it('takes the heights from app/global.css by width, so the server markup and the hydration agree', () => {
    const css = readFileSync(join(__dirname, '../../../app/global.css'), 'utf8')
    const px = (block: string, name: string) => Number(new RegExp(`--in-trip-${name}:(\\d+)px`).exec(block)?.[1])
    const base = /\[data-in-trip-reserve\]\{([^}]*)\}/.exec(css)![1]
    expect(base).toContain('min-height:calc(var(--in-trip-chrome) + var(--in-trip-rows) * var(--in-trip-row))')
    expect([px(base, 'chrome'), px(base, 'row')]).toEqual([IN_TRIP_RESERVE.phone.chrome, IN_TRIP_RESERVE.phone.row])
    const wide = new RegExp(`@media \\(min-width: ${IN_TRIP_RESERVE_WIDE_MIN}px\\) \\{\\s*\\[data-in-trip-reserve\\]\\{([^}]*)\\}`).exec(css)![1]
    expect([px(wide, 'chrome'), px(wide, 'row')]).toEqual([IN_TRIP_RESERVE.wide.chrome, IN_TRIP_RESERVE.wide.row])
    for (const rows of [2, IN_TRIP_MAX_ROWS]) expect(css).toContain(`[data-in-trip-reserve="${rows}"]{--in-trip-rows:${rows}}`)
  })
})

// Приёмка на проде: после прыжка разделы выше панели дорисовывались и уводили её из вида.
describe('the jump from the entry line to the panel (#4275)', () => {
  const OWNER_TOP = 54
  let owner: HTMLDivElement
  let panel: HTMLDivElement
  /** Расстояние от начала прокручиваемого содержимого до панели: меняется, когда страница дорисовывается. */
  let panelOffset: number
  const panelTop = () => Math.round(panel.getBoundingClientRect().top)
  /** Линия чтения: верх прокручиваемой области плюс часть, закрытая липкой шапкой. */
  const readingLine = () => OWNER_TOP + resolveSectionScrollOffset(owner)

  beforeEach(() => {
    jest.useFakeTimers()
    owner = document.createElement('div')
    owner.setAttribute('data-testid', 'travel-details-scroll')
    panel = document.createElement('div')
    panel.id = ARTICLE_SLOT_PANEL_ID
    panel.tabIndex = -1
    owner.appendChild(panel)
    document.body.appendChild(owner)
    panelOffset = 20_000
    owner.getBoundingClientRect = () => ({ top: OWNER_TOP, bottom: OWNER_TOP + 790 } as DOMRect)
    panel.getBoundingClientRect = () => ({ top: OWNER_TOP + panelOffset - owner.scrollTop } as DOMRect)
  })

  afterEach(() => {
    jest.runOnlyPendingTimers()
    jest.useRealTimers()
    owner.remove()
  })

  it('puts the panel at the reading line and moves focus to it', () => {
    scrollToInTripPanel()

    expect(owner.scrollTop).toBeGreaterThan(19_000)
    expect(panelTop()).toBe(readingLine())
    expect(document.activeElement).toBe(panel)
  })

  it('keeps the panel in place while the page above it is still being drawn', () => {
    scrollToInTripPanel()
    panelOffset += 1_075
    expect(panelTop()).toBe(readingLine() + 1_075)

    jest.advanceTimersByTime(200)
    expect(panelTop()).toBe(readingLine())

    panelOffset -= 147
    jest.advanceTimersByTime(2_000)
    expect(panelTop()).toBe(readingLine())
  })

  it('stops following the panel once the reader scrolls on their own', () => {
    scrollToInTripPanel()
    window.dispatchEvent(new Event('wheel'))
    owner.scrollTop = 500
    panelOffset += 1_075

    jest.advanceTimersByTime(3_000)
    expect(owner.scrollTop).toBe(500)
  })

  it('waits for a frame that has not been mounted yet', () => {
    owner.removeChild(panel)
    scrollToInTripPanel()
    jest.advanceTimersByTime(250)
    owner.appendChild(panel)

    jest.advanceTimersByTime(100)
    expect(panelTop()).toBe(readingLine())
  })
})
