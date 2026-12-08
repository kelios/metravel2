/** @jest-environment jsdom */
import { hasRelatedTravelReturn, observeRelatedTravelRoute, rememberRelatedTravelDeparture, restoreRelatedTravelReturn } from '@/components/travel/details/relatedTravelReturn'

jest.mock('@/utils/sectionScrollOffset', () => ({ resolveSectionScrollOffset: () => 75 }))

const box = (top: number, bottom: number) => ({ top, bottom }) as DOMRect
const sourcePath = '/travels/source?returnTo=%2Fsearch'
const targetPath = '/travels/target'

function article() {
  document.body.innerHTML = '<main data-testid="travel-details-scroll"><nav data-travel-related-links><a href="/travels/target">Chosen route</a><a href="/travels/other">Other</a></nav></main>'
  const owner = document.querySelector('main')!
  const nav = document.querySelector('nav')!
  const link = nav.querySelector('a')!
  Object.defineProperty(owner, 'clientHeight', { value: 500 })
  jest.spyOn(owner, 'getBoundingClientRect').mockReturnValue(box(30, 530))
  jest.spyOn(link, 'getBoundingClientRect').mockImplementation(() => box(5300 - owner.scrollTop, 5320 - owner.scrollTop))
  owner.scrollTop = 5000
  return { owner, nav, link }
}

function activation(target: HTMLElement, overrides: Partial<MouseEvent> = {}) {
  rememberRelatedTravelDeparture({
    target, button: 0, detail: 0, defaultPrevented: false,
    altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...overrides,
  })
}

function emulateBack() {
  const entry = history.state
  history.pushState({ id: 'target-id' }, '', targetPath)
  observeRelatedTravelRoute(targetPath)
  expect(hasRelatedTravelReturn()).toBe(false)
  history.replaceState(entry, '', sourcePath)
  window.dispatchEvent(new PopStateEvent('popstate', { state: entry }))
}

describe('article related route Back (#3665)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    history.replaceState({ id: 'source-id', state: { routes: [] } }, '', sourcePath)
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
  })
  afterEach(() => {
    document.body.innerHTML = ''
    jest.useRealTimers()
  })

  it('retains Expo history state, then positions the chosen link and restores keyboard focus on Back', () => {
    const { owner, nav, link } = article()
    activation(link)
    expect(history.state).toMatchObject({ id: 'source-id', state: { routes: [] } })
    expect(hasRelatedTravelReturn()).toBe(false)
    emulateBack()
    expect(hasRelatedTravelReturn()).toBe(true)
    owner.scrollTop = 0
    const clean = restoreRelatedTravelReturn(nav)
    jest.advanceTimersByTime(110)
    expect(owner.scrollTop).toBe(5000)
    expect(document.activeElement).toBe(link)
    clean?.()
  })

  it('leaves a restored pointer position and focus alone, and stops retries after new reader input', () => {
    const { owner, nav, link } = article()
    activation(link, { detail: 1 })
    emulateBack()
    const clean = restoreRelatedTravelReturn(nav)
    jest.advanceTimersByTime(110)
    expect(owner.scrollTop).toBe(5000)
    expect(document.activeElement).not.toBe(link)
    window.dispatchEvent(new Event('wheel'))
    owner.scrollTop = 180
    expect(restoreRelatedTravelReturn(nav)).toBeUndefined()
    jest.advanceTimersByTime(920)
    expect(owner.scrollTop).toBe(180)
    clean?.()
  })

  it('does not restore after skipping the related destination entry in a browser without Navigation API', () => {
    const { nav, link } = article()
    activation(link)
    const sourceEntry = history.state
    history.pushState({ id: 'target-id' }, '', targetPath)
    observeRelatedTravelRoute(targetPath)
    history.pushState({ id: 'other-id' }, '', '/travels/other')
    observeRelatedTravelRoute('/travels/other')
    history.replaceState(sourceEntry, '', sourcePath)
    window.dispatchEvent(new PopStateEvent('popstate', { state: sourceEntry }))
    expect(hasRelatedTravelReturn()).toBe(false)
    expect(restoreRelatedTravelReturn(nav)).toBeUndefined()
  })

  it('ignores modified new-tab clicks, and does not restore an unrelated entry at the same source URL', () => {
    const { owner, nav, link } = article()
    activation(link, { metaKey: true })
    emulateBack()
    expect(hasRelatedTravelReturn()).toBe(false)
    expect(restoreRelatedTravelReturn(nav)).toBeUndefined()
    owner.scrollTop = 0
    jest.advanceTimersByTime(110)
    expect(owner.scrollTop).toBe(0)
  })
})
