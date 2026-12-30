import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react-native'

import { ARTICLE_SLOT_PANEL_ID } from '@/components/games/slot/articleSlotSource'
import { ACTIVITY_SLOT_MAX } from '@/components/games/slot/activitySlotRules'
import { articleSlotSource } from '@/components/games/slot/articleSlotSource'
import { scrollToInTripPanel } from '@/components/travel/details/sections/TravelInTripBody.web'
import { readFileSync } from 'fs'
import { join } from 'path'
import TravelInTripPanel, {
  IN_TRIP_MAX_ROWS, inTripReserveLayout, inTripReserveTokens,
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

  it('puts a long place name and quest count on separate lines, and reports the click source (#4421)', async () => {
    const cityName = 'урочище Вялое (Налибокская пуща)'
    const match = quest('nesvizh-castle')
    await renderPanel({ id: 201, slug: 'nesvizh-i-mir' }, [{ ...match, quest: { ...match.quest, city_name: cityName } }])

    await fireEvent.press(await screen.findByTestId('in-trip-quest'))

    expect(mockSection.mock.calls.at(-1)?.[0].quest).toMatchObject({
      href: '/quests/11/nesvizh-castle', label: cityName, note: 'Квесты: 1',
    })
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

  it('counts link rows and route-task rows the way the block composes them', () => {
    const sheet = articleSlotSource({ id: 133 })!
    const both = articleSlotSource({ id: 201 })!
    const catalog = articleSlotSource({ id: 42, activities_count: 7 })!
    const single = articleSlotSource({ id: 42, activities_count: 1 })!

    expect(inTripReserveLayout(sheet, false)).toEqual({ links: 1, tasks: 0, summary: false, print: true })
    expect(inTripReserveLayout(sheet, true)).toEqual({ links: 2, tasks: 0, summary: true, print: true })
    expect(inTripReserveLayout(both, false)).toEqual({ links: 1, tasks: 1, summary: true, print: true })
    expect(inTripReserveLayout(both, true)).toEqual({ links: 2, tasks: 1, summary: true, print: true })
    // Квесту место гарантировано: лишними отбрасываются занятия.
    expect(inTripReserveLayout(catalog, true)).toEqual({ links: IN_TRIP_MAX_ROWS, tasks: 0, summary: true })
    expect(inTripReserveLayout(catalog, false)).toEqual({ links: IN_TRIP_MAX_ROWS, tasks: 0, summary: true })
    expect(inTripReserveLayout(single, false)).toEqual({ links: 1, tasks: 0, summary: false })
    // Занятия каталога сверх первого выпуска добавляются после его видов.
    expect(inTripReserveLayout({ ...both, catalogCount: 4 }, false)).toEqual({ links: 2, tasks: 1, summary: true, print: true })
    expect(inTripReserveTokens(inTripReserveLayout(both, true))).toBe('links-2 tasks-1 summary print')
    expect(inTripReserveTokens(inTripReserveLayout(sheet, false))).toBe('links-1 tasks-0 print')
  })

  // Высоты живут в `app/global.css` (`[data-in-trip-reserve]`): ширину знает CSS, поэтому
  // серверная разметка и гидратация совпадают.
  const css = readFileSync(join(__dirname, '../../../app/global.css'), 'utf8')
  const px = (block: string, name: string) => Number(new RegExp(`--in-trip-${name}:(\\d+)px`).exec(block)?.[1])
  const base = /\[data-in-trip-reserve\]\{([^}]*)\}/.exec(css)![1]
  const wide = /@media \(min-width: 768px\) \{\s*\[data-in-trip-reserve\]\{([^}]*)\}/.exec(css)![1]
  const reservedHeight = (block: string, id: number, withQuest: boolean) => {
    const layout = inTripReserveLayout(articleSlotSource({ id })!, withQuest)
    return px(block, 'chrome') + (layout.summary ? px(block, 'summary') : 0) + layout.links * px(block, 'link')
      + layout.tasks * px(block, 'tasks') + (layout.print ? px(block, 'print') : 0)
  }

  // #4410: замер прода 20.12.2026 — готовая панель (с полями) по статьям и ширинам.
  it.each([
    ['coloring + quest (133, 200)', 133, true, { phone: 375, wide: [345, 346] }],
    ['coloring + route tasks + quest (201)', 201, true, { phone: 507, wide: [405, 406] }],
  ])('keeps the reserve within 8 px of the measured panel: %s', (_name, id, withQuest, measured) => {
    expect(Math.abs(reservedHeight(base, id, withQuest) - measured.phone)).toBeLessThanOrEqual(8)
    for (const height of measured.wide) expect(Math.abs(reservedHeight(wide, id, withQuest) - height)).toBeLessThanOrEqual(8)
  })

  it('takes the heights from app/global.css by width, so the server markup and the hydration agree', () => {
    expect(base).toContain('min-height:calc(var(--in-trip-chrome) + var(--in-trip-has-summary) * var(--in-trip-summary) + var(--in-trip-links) * var(--in-trip-link) + var(--in-trip-task-rows) * var(--in-trip-tasks) + var(--in-trip-has-print) * var(--in-trip-print))')
    expect(css).toContain('[data-in-trip-reserve~="summary"]{--in-trip-has-summary:1}')
    for (let rows = 1; rows <= IN_TRIP_MAX_ROWS; rows += 1) {
      expect(css).toContain(`[data-in-trip-reserve~="links-${rows}"]{--in-trip-links:${rows}}`)
      expect(css).toContain(`[data-in-trip-reserve~="tasks-${rows}"]{--in-trip-task-rows:${rows}}`)
    }
  })

  it('marks the placeholder with the composition the server already knows', async () => {
    await renderPanel({ id: 201, slug: 'nesvizh-i-mir' }, [quest('nesvizh-castle')])
    await screen.findByTestId('in-trip-quest')
    const { reserve } = mockSection.mock.calls.at(-1)![0]
    expect(reserve.props).toMatchObject({ testID: 'travel-in-trip-reserve', dataSet: { inTripReserve: 'links-2 tasks-1 summary print' } })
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
