import { act, createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { Platform } from 'react-native'

import TravelAdventTeaserLine from '@/components/travel/details/sections/TravelAdventTeaserLine'
import { TravelLoaderDataContext, type TravelLoaderPayload } from '@/components/travel/details/travelLoaderData'
import { i18n } from '@/i18n'
import { fakeToday } from '../../advent/fakeToday'

const { renderToString }: typeof import('react-dom/server') = require('react-dom/server.node')

jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn(), queueAnalyticsEvent: jest.fn() }))
jest.mock('expo-router', () => {
  const mockReact = require('react')
  return {
    router: { push: jest.fn() },
    Link: ({ href, asChild, children, ...props }: any) => (asChild
      ? mockReact.cloneElement(mockReact.Children.only(children), { ...props, href })
      : mockReact.createElement('a', { ...props, href }, children)),
  }
})

const payload = (renderedOn?: string): TravelLoaderPayload => ({
  travel: { id: 42, slug: 'krakov' },
  routeKey: 'krakov',
  mediaPartial: false,
  serverDescriptionSanitized: true,
  ...(renderedOn ? { renderedOn } : null),
} as unknown as TravelLoaderPayload)

const tree = (value: TravelLoaderPayload) => createElement(
  TravelLoaderDataContext.Provider,
  { value },
  createElement(TravelAdventTeaserLine),
)

/** Серверный HTML, затем гидратация с местной датой клиента; возвращает узел и ошибки гидратации. */
async function serverThenHydrate(value: TravelLoaderPayload, clientNow: Date) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  host.innerHTML = renderToString(tree(value))
  const serverHtml = host.innerHTML
  fakeToday(clientNow)
  const errors: unknown[] = []
  let root: ReturnType<typeof hydrateRoot> | undefined
  await act(async () => {
    root = hydrateRoot(host, tree(value), { onRecoverableError: (error) => errors.push(error) })
  })
  return { host, serverHtml, errors, unmount: () => act(() => root?.unmount()) }
}

// jest рисует хост-компоненты react-native как одноимённые теги, `testID` — атрибутом `testid`.
const teaser = (host: HTMLElement) => host.querySelector('[testid="travel-advent-teaser"]')

describe('TravelAdventTeaserLine на сайте (#3563)', () => {
  // Ветка сайта: первый кадр — по дате сервера, местная дата — после монтирования.
  // Нажатие и событие аналитики проверяет тест приложения: вид у них общий.
  const nativeOS = Platform.OS
  beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' }) })
  afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => nativeOS }) })
  beforeEach(async () => {
    jest.clearAllMocks()
    await i18n.changeLanguage('ru')
  })
  afterEach(() => {
    jest.useRealTimers()
    document.body.innerHTML = ''
  })

  it('is in the server HTML on the render day and hydrates without a mismatch', async () => {
    const view = await serverThenHydrate(payload('2026-12-05'), new Date(2026, 11, 5, 15))
    expect(view.serverHtml).toContain('Сегодня открыта дверца 5 в адвент-календаре')
    expect(view.errors).toEqual([])
    expect(teaser(view.host)?.getAttribute('href')).toBe('/advent')
    await view.unmount()
  })

  it('renders the server day first and the local day after mount', async () => {
    // HTML снят вечером 5-го по Минску, а у читателя уже 6-е: номер дверцы меняется, строка остаётся.
    const view = await serverThenHydrate(payload('2026-12-05'), new Date(2026, 11, 6, 1))
    expect(view.serverHtml).toContain('дверца 5')
    expect(view.errors).toEqual([])
    expect(view.host.textContent).toContain('Сегодня открыта дверца 6 в адвент-календаре')
    await view.unmount()
  })

  it('without a server date renders nothing in HTML and appears after mount', async () => {
    const view = await serverThenHydrate(payload(), new Date(2026, 11, 2, 12))
    expect(view.serverHtml).toBe('')
    expect(view.errors).toEqual([])
    expect(view.host.textContent).toContain('Сегодня открыта дверца 2 в адвент-календаре')
    await view.unmount()
  })

  it('stays hidden outside the announce and campaign window', async () => {
    const before = await serverThenHydrate(payload('2026-11-20'), new Date(2026, 10, 20, 12))
    expect(before.serverHtml).toBe('')
    expect(teaser(before.host)).toBeNull()
    await before.unmount()
    const after = await serverThenHydrate(payload('2027-01-08'), new Date(2027, 0, 8, 12))
    expect(teaser(after.host)).toBeNull()
    await after.unmount()
  })

})
