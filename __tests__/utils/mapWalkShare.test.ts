import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { selectBuiltWalk, useRouteStore } from '@/stores/routeStore'
import { WALK_RECEIVER, copyWalkIfReady, receiverReady, walkSnapshot } from '@/utils/mapWalkShare'
import type { RoutePoint } from '@/types/route'

const html = readFileSync('public/map-share-v1/receiver.html', 'utf8')
const source = (tag: string) => html.split('<' + tag + '>')[1].split('</' + tag + '>')[0]
const hash = (tag: string) => createHash('sha256').update(source(tag)).digest('base64')
const points: RoutePoint[] = [
  { coordinates: { lat: 49.98238, lng: 20.06021 }, address: 'Private start', id: 'secret', timestamp: 1, type: 'start' },
  { coordinates: { lat: 49.98456, lng: 20.065432 }, address: 'Private finish', id: 'secret2', timestamp: 2, type: 'end' },
]
const route = {
  coordinates: [points[0].coordinates, { lat: 49.98456, lng: 20.06021 }, points[1].coordinates],
  distance: 552, duration: 367, isOptimal: true,
}
const link = walkSnapshot(points, route)!

function open(url: string, language = 'ru') {
  const page = new DOMParser().parseFromString(html, 'text/html')
  const location = new URL(url)
  const replaceState = jest.fn((_state, _title, path) => { location.href = new URL(path, location).href })
  const events: Record<string, () => void> = {}
  const frame = { addEventListener: (type: string, handler: () => void) => { events[type] = handler }, top: {} }
  frame.top = frame
  // Only provide the receiver's required capabilities. Network/storage access fails the test.
  runInNewContext(source('script'), { window: frame, history: { replaceState }, document: page, location, navigator: { language } })
  expect(replaceState).toHaveBeenCalledWith(null, '', '/map-share-v1')
  return Object.assign((key: string) => page.getElementById(key)!, {
    changeLink(next: string) {
      location.href = next
      events.hashchange()
      expect(location.href).toBe(WALK_RECEIVER)
    },
    hidePage() { events.pagehide() },
  })
}

it.each(['ru', 'be', 'uk', 'pl', 'en', 'fr'])('renders the supplied sketch after consent (%s)', language => {
  expect(link.startsWith(WALK_RECEIVER + '#foot.')).toBe(true)
  expect(link).not.toMatch(/secret|Private|\?/)
  const el = open(link, language)
  expect(el('heading').ownerDocument.documentElement.lang).toBe(language === 'fr' ? 'ru' : language)
  expect(el('show').hidden).toBe(false)
  expect(el('walk').hidden).toBe(true)
  expect(el('a').textContent).toBe('')
  el('show').click()
  expect(el('walk').hidden).toBe(false)
  expect(el('a').textContent).toBe('49.982380, 20.060210')
  expect(el('b').textContent).toBe('49.984560, 20.065432')
  expect(el('line').getAttribute('points')).toMatch(/^6,200 6,0 314,0$/)
  expect(el('stats').textContent).toContain('552')
})

it('requires fresh confirmation on same-tab links and clears the walk before history restoration', () => {
  const el = open(link)
  const expectCleared = () => {
    expect(el('walk').hidden).toBe(true)
    for (const id of ['a', 'b', 'stats']) expect(el(id).textContent).toBe('')
    expect(el('line').hasAttribute('points')).toBe(false)
    for (const id of ['start', 'end']) expect(el(id).hasAttribute('transform')).toBe(false)
  }
  el('show').click()
  el.changeLink(link.replace('49982380', '49982381'))
  expectCleared()
  expect(el('show').hidden).toBe(false)
  el('show').click()
  expect(el('a').textContent).toBe('49.982381, 20.060210')
  el.hidePage()
  expectCleared()
  expect(el('show').hidden).toBe(true)
  expect(el('message').textContent).toContain('Ссылка неполная')
  el('show').click()
  expectCleared()
  el.changeLink(link)
  expect(el('show').hidden).toBe(false)
  el.changeLink(link.slice(0, -4))
  expect(el('show').hidden).toBe(true)
  el('show').click()
  expectCleared()
})

it('rejects missing, truncated, oversized, malformed or misplaced links', () => {
  for (const url of [WALK_RECEIVER, link.slice(0, -4), link + 'Q'.repeat(2000), link.replace('#foot', '#bike'),
    link.replace('49982380', '91000000'), link.replace('#', '?x=1#'), link.slice(0, -4) + '____',
    link.replace('/map-share-v1', '/map')]) {
    expect(open(url)('show').hidden).toBe(true)
  }
  expect(html).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|XMLHttpRequest|sendBeacon|innerHTML|document\.cookie)\b|\ssrc=|\son\w+=/)
})

it('bounds large sketches and rejects degraded or invalid route data', () => {
  const coordinates = Array.from({ length: 10_000 }, (_, i) => ({ lat: 49.98 + i / 1e6, lng: 20 + i / 1e6 }))
  const large = walkSnapshot(points, { ...route, coordinates })!
  expect(large.length).toBeLessThan(2048)
  expect(open(large)('show').hidden).toBe(false)
  expect(walkSnapshot(points, { ...route, isOptimal: false })).toBeNull()
  expect(walkSnapshot(points, { ...route, distance: NaN })).toBeNull()
  expect(walkSnapshot(points, { ...route, coordinates: [points[0].coordinates, { lat: 91, lng: 20 }] })).toBeNull()
  expect(walkSnapshot([...points, points[0]], route)).toBeNull()
})

it('requires the current successful two-endpoint walk', () => {
  const built = { ...useRouteStore.getState(), mode: 'route' as const, transportMode: 'foot' as const,
    points, route, routeKey: 'foot-20.06021,49.98238|20.065432,49.98456' }
  expect(selectBuiltWalk(built)).toBe(route)
  for (const change of [{ isBuilding: true }, { error: 'rate_limit' }, { routeKey: null },
    { points: [...points].reverse() }, { transportMode: 'bike' as const }, { mode: 'radius' as const }]) {
    expect(selectBuiltWalk({ ...built, ...change })).toBeNull()
  }
})

describe('delivery and copy', () => {
  const oldFetch = global.fetch
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const oldItem = Object.getOwnPropertyDescriptor(globalThis, 'ClipboardItem')
  const writeText = jest.fn()
  const response = {
    status: 200, url: WALK_RECEIVER,
    headers: new Headers({
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'X-MeTravel-Map-Share': 'v1', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; script-src 'sha256-" + hash('script') +
        "'; style-src 'sha256-" + hash('style') + "'; connect-src 'none'",
    }),
  }
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue(response)
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText } } })
  })
  afterEach(() => {
    global.fetch = oldFetch
    if (oldNavigator) Object.defineProperty(globalThis, 'navigator', oldNavigator)
    if (oldItem) Object.defineProperty(globalThis, 'ClipboardItem', oldItem)
    else Reflect.deleteProperty(globalThis, 'ClipboardItem')
    writeText.mockClear()
  })

  it('only probes the bare URL and refuses missing or unpinned receivers', async () => {
    expect(await receiverReady()).toBe(true)
    expect(global.fetch).toHaveBeenCalledWith(WALK_RECEIVER, expect.objectContaining({
      method: 'HEAD', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error',
    }))
    for (const change of [{ status: 410 }, { redirected: true }, { headers: new Headers() }, { url: 'https://metravel.by/map' }]) {
      global.fetch = jest.fn().mockResolvedValue({ ...response, ...change })
      expect(await copyWalkIfReady(() => link)).toBe(false)
    }
    expect(writeText).not.toHaveBeenCalled()
  })

  it('rechecks route freshness and reports denied access without fallback', async () => {
    expect(await copyWalkIfReady(() => null)).toBe(false)
    expect(writeText).not.toHaveBeenCalled()
    writeText.mockRejectedValueOnce(new Error('denied'))
    expect(await copyWalkIfReady(() => link)).toBe(false)
    expect(await copyWalkIfReady(() => link)).toBe(true)
    expect(writeText).toHaveBeenLastCalledWith(link)
  })

  it('starts write synchronously but never supplies data on rollback', async () => {
    const write = jest.fn(async ([item]) => { await item['text/plain'] })
    Object.defineProperty(globalThis, 'ClipboardItem', { configurable: true, value: class { constructor(data: object) { Object.assign(this, data) } } })
    Object.assign(navigator.clipboard, { write })
    const snapshot = jest.fn(() => link)
    global.fetch = jest.fn().mockResolvedValue({ ...response, status: 410 })
    const result = copyWalkIfReady(snapshot)
    expect(write).toHaveBeenCalled()
    expect(await result).toBe(false)
    expect(snapshot).not.toHaveBeenCalled()
  })
})
