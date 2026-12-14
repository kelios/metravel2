/** @jest-environment jsdom */
import { canTraverseToCatalog, rememberCatalogArticleDeparture, restoreCatalogCardAfterPop } from '@/utils/catalogReturnHistory.web'

const catalog = '/search?search=Wieliczka'
const article = '/travels/wieliczka?returnTo=%2Fsearch%3Fsearch%3DWieliczka'
const initialY = 230
const initialOffset = 1178

const bounds = (top: number, height: number) => ({ top, height }) as DOMRect
function fixture() {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'navigation')
  const root = document.createElement('main')
  const owner = document.createElement('div')
  const anchor = document.createElement('a')
  owner.dataset.testid = 'right-column-scrollview'
  anchor.dataset.catalogCardKey = '123'
  anchor.href = article
  root.appendChild(owner).appendChild(anchor)
  document.body.appendChild(root)
  owner.scrollTop = initialOffset
  jest.spyOn(owner, 'getBoundingClientRect').mockImplementation(() => bounds(0, 600))
  jest.spyOn(anchor, 'getBoundingClientRect').mockImplementation(() => bounds(initialY + initialOffset - owner.scrollTop, 180))
  jest.spyOn(anchor, 'getClientRects').mockReturnValue([bounds(initialY, 180)] as unknown as DOMRectList)

  const source = { key: 'catalog-0', url: location.origin + catalog, index: 0 }
  const destination = { key: 'article-1', url: location.origin + article, index: 1 }
  const navigation = Object.assign(new EventTarget(), {
    currentEntry: source,
    entries: () => [source, destination],
  })
  Object.defineProperty(window, 'navigation', { configurable: true, value: navigation })
  history.replaceState(null, '', source.url)

  const commit = (navigationType: 'push' | 'traverse', entry: typeof source) => {
    const from = navigation.currentEntry
    navigation.dispatchEvent(Object.assign(new Event('navigate'), { navigationType, destination: { ...entry, sameDocument: true } }))
    navigation.currentEntry = entry
    history.replaceState(null, '', entry.url)
    navigation.dispatchEvent(Object.assign(new Event('currententrychange'), { navigationType, from }))
  }
  const depart = () => {
    rememberCatalogArticleDeparture(article, catalog, anchor)
    commit('push', destination)
    owner.scrollTop = 0
  }
  const subscriptions: Array<() => void> = []
  const mount = () => {
    const unsubscribe = restoreCatalogCardAfterPop(() => root)
    subscriptions.push(unsubscribe)
    return unsubscribe
  }
  const close = () => {
    for (const unsubscribe of subscriptions) unsubscribe()
    jest.advanceTimersByTime(2500)
    if (descriptor) Object.defineProperty(window, 'navigation', descriptor)
    else Reflect.deleteProperty(window, 'navigation')
    root.remove()
    history.replaceState(null, '', '/')
  }
  return { anchor, owner, source, depart, commit, mount, close }
}

beforeEach(() => jest.useFakeTimers())
afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

it('restores the card offset and focus after a confirmed ordinary return and late list mount', () => {
  const f = fixture()
  try {
    f.depart()
    expect(canTraverseToCatalog(catalog)).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })) // explicit action, before POP
    f.commit('traverse', f.source)
    jest.advanceTimersByTime(700)
    f.mount()
    jest.advanceTimersByTime(20)
    expect(f.owner.scrollTop).toBe(initialOffset)
    expect(f.anchor.getBoundingClientRect().top).toBe(initialY)
    expect(document.activeElement).toBe(f.anchor)
  } finally { f.close() }
})

it('honours reader input between the confirmed POP and the first subscription', () => {
  const f = fixture()
  try {
    f.depart()
    f.commit('traverse', f.source)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    f.mount()
    jest.advanceTimersByTime(300)
    expect(f.owner.scrollTop).toBe(0)
    expect(document.activeElement).not.toBe(f.anchor)
  } finally { f.close() }
})

it('does not renew the original deadline when the list is remounted', () => {
  const f = fixture()
  try {
    f.depart()
    f.commit('traverse', f.source)
    const ownerRect = jest.spyOn(f.owner, 'getBoundingClientRect').mockReturnValue(bounds(0, 0))
    const unmount = f.mount()
    jest.advanceTimersByTime(1700)
    unmount()
    const unmountAgain = f.mount()
    jest.advanceTimersByTime(900)
    unmountAgain()
    ownerRect.mockReturnValue(bounds(0, 600))
    f.mount()
    jest.advanceTimersByTime(200)
    expect(f.owner.scrollTop).toBe(0)
    expect(document.activeElement).not.toBe(f.anchor)
  } finally { f.close() }
})

it.each(['key', 'query'])('does not restore when the return has changed %s', (which) => {
  const f = fixture()
  try {
    f.depart()
    const changed = which === 'key'
      ? { ...f.source, key: 'other-entry' }
      : { ...f.source, url: f.source.url + '&sort=rating' }
    f.commit('traverse', changed)
    f.mount()
    jest.advanceTimersByTime(300)
    expect(f.owner.scrollTop).toBe(0)
    expect(document.activeElement).not.toBe(f.anchor)
  } finally { f.close() }
})
