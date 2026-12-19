/** @jest-environment jsdom */
import { rememberTravelRegisterBackFocus, TRAVEL_REGISTER_SAVE_CTA } from '@/components/travel/details/sections/travelRegisterBackFocus'

const SOURCE = '/travels/source?returnTo=%2Fsearch'
const AUTH = '/registration?intent=favorite'
const box = (top: number, height: number) => ({ top, bottom: top + height, height }) as DOMRect
type Entry = { url: string; key: string; index: number }
const entry = (path: string, key: string, index: number): Entry => ({
  url: new URL(path, window.location.origin).href, key, index,
})

function article(scrollHeight = 1500) {
  document.body.innerHTML = `<main data-testid="travel-details-scroll"><button data-testid="${TRAVEL_REGISTER_SAVE_CTA}">Zapisz trasę</button></main>`
  const owner = document.querySelector('main')!
  const button = document.querySelector('button')!
  Object.defineProperty(owner, 'clientHeight', { value: 500 })
  Object.defineProperty(owner, 'scrollHeight', { value: scrollHeight, configurable: true })
  jest.spyOn(owner, 'getBoundingClientRect').mockReturnValue(box(80, 500))
  jest.spyOn(button, 'getBoundingClientRect').mockImplementation(() => box(700 - owner.scrollTop, 44))
  return { owner, button }
}

function historyModel(start: Entry) {
  const events = new EventTarget()
  const nav = Object.assign(events, { currentEntry: start })
  Object.defineProperty(window, 'navigation', { value: nav, configurable: true })
  history.replaceState(null, '', start.url)
  return (navigationType: string, destination: Entry, sameDocument = true) => {
    const from = nav.currentEntry
    nav.dispatchEvent(Object.assign(new Event('navigate'), { navigationType, destination: { ...destination, sameDocument } }))
    nav.currentEntry = destination
    history.replaceState(null, '', destination.url)
    nav.dispatchEvent(Object.assign(new Event('currententrychange'), { navigationType, from }))
  }
}

describe('article registration Back (#4179)', () => {
  const source = entry(SOURCE, 'source', 0)
  const registration = entry(AUTH, 'registration', 1)
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => {
    Reflect.deleteProperty(window, 'navigation')
    document.body.innerHTML = ''
    jest.useRealTimers()
  })

  it.each([false, true])('restores the offset and focus after delayed remount (Expo replace: %s)', (replace) => {
    const move = historyModel(source)
    article().owner.scrollTop = 500
    rememberTravelRegisterBackFocus(AUTH)
    move('push', registration)
    document.body.innerHTML = ''
    move('traverse', source)
    jest.advanceTimersByTime(60)
    if (replace) move('replace', source)
    const { owner, button } = article()
    const activate = jest.fn()
    button.addEventListener('click', activate)
    jest.advanceTimersByTime(60)
    expect(owner.scrollTop).toBe(500)
    expect(document.activeElement).toBe(button)
    expect(activate).not.toHaveBeenCalled()
  })

  it.each(['/login', '/registration'])('restores focus after choosing %s in the adjacent entry', (form) => {
    const move = historyModel(source)
    article().owner.scrollTop = 500
    const query = new URLSearchParams({ redirect: SOURCE, intent: 'favorite', subject: 'Route' })
    const choice = `/login?${query}&choose=1`
    rememberTravelRegisterBackFocus(choice)
    move('push', entry(choice, 'choice', 1))
    move('replace', entry(`${form}?${query}`, 'chosen', 1))
    const { owner, button } = article()
    move('traverse', source)
    jest.advanceTimersByTime(60)
    expect(owner.scrollTop).toBe(500)
    expect(document.activeElement).toBe(button)
  })

  it('focuses a partially visible trigger at the maximum feasible scroll offset', () => {
    const move = historyModel(source)
    article().owner.scrollTop = 500
    rememberTravelRegisterBackFocus(AUTH)
    move('push', registration)
    const { owner, button } = article()
    Object.defineProperty(owner, 'scrollHeight', { value: 900 })
    move('traverse', source)
    jest.advanceTimersByTime(60)
    expect(owner.scrollTop).toBe(400)
    expect(document.activeElement).toBe(button)
  })

  it.each(['unowned', 'other entry', 'login route', 'cross-document', 'reader input'])('does not restore for %s', (scenario) => {
    const move = historyModel(source)
    article().owner.scrollTop = 500
    if (scenario !== 'unowned') rememberTravelRegisterBackFocus(AUTH)
    if (scenario === 'login route') move('push', entry('/login', 'login', 1))
    else move('push', registration, scenario !== 'cross-document')
    const { owner, button } = article()
    move('traverse', scenario === 'other entry' ? { ...source, key: 'other' } : source)
    if (scenario === 'reader input') window.dispatchEvent(new Event('wheel'))
    jest.advanceTimersByTime(2600)
    expect(owner.scrollTop).toBe(0)
    expect(document.activeElement).not.toBe(button)
  })
})
