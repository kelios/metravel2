/** @jest-environment jsdom */
import type { Root } from 'react-dom/client'

let mockOverlayOpen = false
let mockReducedMotion = false

describe('кнопка «Наверх» (#5476)', () => {
  let act: typeof import('react').act
  let createElement: typeof import('react').createElement
  let createRoot: typeof import('react-dom/client').createRoot
  let BackToTop: typeof import('@/components/layout/BackToTop').default
  let container: HTMLDivElement
  let root: Root
  let scrollTo: jest.Mock

  const button = () => document.querySelector<HTMLButtonElement>('[data-testid="back-to-top"]')
  const owner = (screen = 'active') =>
    document.querySelector<HTMLElement>(`[data-screen-boundary="${screen}"] [data-testid]`)!
  const scroll = (node: HTMLElement, top: number) =>
    act(async () => {
      node.scrollTop = top
      node.dispatchEvent(new Event('scroll'))
    })
  const mount = (pathname: string) => act(async () => root.render(createElement(BackToTop, { pathname })))

  // Общий `IconButton` рисует настоящий react-native-web: пресет Jest подменяет RN
  // нативными заглушками, поэтому модули берутся из чистого реестра.
  beforeAll(() => {
    jest.resetModules()
    jest.doMock('react-native', () => jest.requireActual('react-native-web'))
    jest.doMock('@expo/vector-icons/Feather', () => () => null)
    jest.doMock('@/hooks/useResponsive', () => ({ useBreakpoints: () => ({ isDesktop: false }) }))
    jest.doMock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReducedMotion }))
    jest.doMock('@/hooks/useWebKeyboardInset', () => ({
      useFooterOverlayOpen: () => mockOverlayOpen,
      useWebKeyboardInset: () => 0,
    }))
    ;({ act, createElement } = require('react'))
    ;({ createRoot } = require('react-dom/client'))
    BackToTop = require('@/components/layout/BackToTop').default
  })

  beforeEach(() => {
    jest.useFakeTimers()
    mockOverlayOpen = false
    mockReducedMotion = false
    document.body.innerHTML = `
      <div id="route-main-content" tabindex="-1"></div>
      <div data-screen-boundary="inactive"><div data-testid="right-column-scrollview"></div></div>
      <div data-screen-boundary="active"><div data-testid="travel-details-scroll"></div></div>
      <div id="menu"></div>`
    scrollTo = jest.fn()
    document.querySelectorAll<HTMLElement>('[data-testid]').forEach((node) => {
      Object.defineProperty(node, 'clientHeight', { value: 800 })
      Object.defineProperty(node, 'scrollHeight', { value: 9000 })
      node.scrollTo = scrollTo
    })
    container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    jest.useRealTimers()
  })

  it('появляется после двух экранов и уходит при возврате', async () => {
    await mount('/travels/ozera')
    await scroll(owner(), 1600)
    expect(button()).toBeNull()
    await scroll(owner(), 1601)
    expect(button()?.getAttribute('aria-label')).toBe('Наверх')
    expect(button()?.tagName).toBe('BUTTON')
    await scroll(owner(), 100)
    expect(button()).toBeNull()
  })

  it('не слушает ушедший экран, чужую прокрутку и чужие страницы', async () => {
    await mount('/travels/ozera')
    await scroll(owner('inactive'), 5000)
    await scroll(document.getElementById('menu')!, 5000)
    expect(button()).toBeNull()
    await scroll(owner(), 5000)
    expect(button()).not.toBeNull()
    await mount('/quests')
    expect(button()).toBeNull()
  })

  it.each(['/search', '/travelsby'])('после возврата на %s считается по текущей прокрутке', async (pathname) => {
    owner().scrollTop = 5000
    await mount(pathname)
    await act(async () => { jest.advanceTimersByTime(50) })
    expect(button()).not.toBeNull()
  })

  it('переводит фокус к началу содержимого до плавной прокрутки', async () => {
    await mount('/search')
    await scroll(owner(), 5000)
    scrollTo.mockImplementation(() => expect(document.activeElement?.id).toBe('route-main-content'))
    await act(async () => button()!.click())
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  // `pointerdown` — это и захват полосы прокрутки мышью: ни `wheel`, ни `touchstart` там нет.
  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])('дотягивает оборванную прокрутку, но не спорит с жестом человека: %s', async (gesture) => {
    await mount('/search')
    await scroll(owner(), 5000)
    await act(async () => button()!.click())
    owner().scrollTop = 700
    owner().dispatchEvent(new Event('scrollend'))
    expect(owner().scrollTop).toBe(0)

    await scroll(owner(), 5000)
    await act(async () => button()!.click())
    owner().scrollTop = 700
    document.dispatchEvent(new Event(gesture))
    owner().dispatchEvent(new Event('scrollend'))
    jest.advanceTimersByTime(5000)
    expect(owner().scrollTop).toBe(700)
  })

  it('без анимации при prefers-reduced-motion', async () => {
    mockReducedMotion = true
    await mount('/search')
    await scroll(owner(), 5000)
    await act(async () => button()!.click())
    expect(scrollTo).not.toHaveBeenCalled()
    expect(owner().scrollTop).toBe(0)
  })

  it('прячется под меню «Ещё» и отступает от всех нижних панелей', async () => {
    await mount('/search')
    await scroll(owner(), 5000)
    // jsdom не разбирает вложенный calc с var(), поэтому формула читается из исходника.
    const source = jest.requireActual('fs').readFileSync(require.resolve('@/components/layout/BackToTop'), 'utf8')
    expect(source).toMatch(/const BOTTOM = .*webFloatingAnchor\(\).*--mt-consent-h.*--mt-article-actions-h/)
    expect(source).toMatch(/data-back-to-top=""[^>]*position: 'fixed'[^>]*bottom: BOTTOM\b/)
    mockOverlayOpen = true
    await mount('/search')
    expect(button()).toBeNull()
  })
})
