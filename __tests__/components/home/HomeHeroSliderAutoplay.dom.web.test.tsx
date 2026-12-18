import type React from 'react'
import type { Root } from 'react-dom/client'

// #4010: автосмену слайдов главной останавливают кнопка, наведение и фокус.
// #4307: таймер и пауза живут в отдельном чанке — пока он не пришёл, слайды
// сами не листаются; стрелки от него не зависят.
let act: typeof import('react').act
let createElement: typeof import('react').createElement
let useRef: typeof import('react').useRef
let createRoot: typeof import('react-dom/client').createRoot
let HomeHeroSliderAutoplay: React.ComponentType<any>
let HomeHeroBookLayout: React.ComponentType<any>
let AUTOPLAY_MS: number

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({
    useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
    usePathname: () => '/',
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  }))
  jest.doMock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/components/home/HomeHeroSearchBar', () => ({ __esModule: true, default: () => null }))
  ;({ act, createElement, useRef } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  const autoplayModule = require('@/components/home/HomeHeroSliderAutoplay')
  HomeHeroSliderAutoplay = autoplayModule.default
  AUTOPLAY_MS = autoplayModule.HOME_HERO_SLIDER_AUTOPLAY_MS
  HomeHeroBookLayout = require('@/components/home/HomeHeroBookLayout').default
})

describe('home slider autoplay and its pause (#4010, #4307)', () => {
  let container: HTMLDivElement
  let root: Root
  let onAdvance: jest.Mock

  beforeEach(() => {
    jest.useFakeTimers()
    onAdvance = jest.fn()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    jest.useRealTimers()
  })

  const Frame = ({ active }: { active: boolean }) => {
    const frameRef = useRef<HTMLDivElement>(null)
    return createElement(
      'div',
      { ref: frameRef, 'data-testid': 'frame' },
      createElement('a', { href: '/travels/ozero', 'data-testid': 'slide' }, 'slide'),
      createElement('button', { type: 'button', 'data-testid': 'next' }, 'next'),
      createElement(HomeHeroSliderAutoplay, {
        active,
        frameRef,
        isWeb: true,
        onAdvance,
        sliderIconColor: '#fff',
        styles: new Proxy({}, { get: () => ({}) }),
      }),
    )
  }

  const renderFrame = async (active = true) => {
    await act(async () => {
      root.render(createElement(Frame, { active }))
    })
  }
  const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement
  const pauseButton = () => byTestId('home-hero-slider-autoplay')
  const tick = (ms: number) => act(async () => {
    jest.advanceTimersByTime(ms)
  })
  const fire = (node: Element, event: Event) => act(async () => {
    node.dispatchEvent(event)
  })
  const click = (node: Element) => fire(node, new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))

  it('advances every interval until the pause button stops it, and resumes on the second press', async () => {
    await renderFrame()
    await tick(AUTOPLAY_MS)
    expect(onAdvance).toHaveBeenCalledTimes(1)
    expect(pauseButton().getAttribute('aria-pressed')).toBe('false')
    const pauseLabel = pauseButton().getAttribute('aria-label')

    await click(pauseButton())
    expect(pauseButton().getAttribute('aria-pressed')).toBe('true')
    const resumeLabel = pauseButton().getAttribute('aria-label')
    expect(resumeLabel).toBeTruthy()
    expect(resumeLabel).not.toBe(pauseLabel)
    await tick(AUTOPLAY_MS * 3)
    expect(onAdvance).toHaveBeenCalledTimes(1)

    await click(pauseButton())
    expect(pauseButton().getAttribute('aria-pressed')).toBe('false')
    await tick(AUTOPLAY_MS)
    expect(onAdvance).toHaveBeenCalledTimes(2)
  })

  it('holds the timer while the pointer is over the slider frame', async () => {
    await renderFrame()
    await fire(byTestId('frame'), new MouseEvent('mouseenter'))
    await tick(AUTOPLAY_MS * 2)
    expect(onAdvance).not.toHaveBeenCalled()

    await fire(byTestId('frame'), new MouseEvent('mouseleave'))
    await tick(AUTOPLAY_MS)
    expect(onAdvance).toHaveBeenCalledTimes(1)
  })

  it('holds the timer while the slide or an arrow has focus, but not while the pause button has it', async () => {
    await renderFrame()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    try {
      await fire(byTestId('next'), new FocusEvent('focusin', { bubbles: true }))
      await tick(AUTOPLAY_MS * 2)
      expect(onAdvance).not.toHaveBeenCalled()

      // Фокус переходит внутри кадра: пауза держится.
      await fire(byTestId('next'), new FocusEvent('focusout', { bubbles: true, relatedTarget: byTestId('slide') }))
      await tick(AUTOPLAY_MS)
      expect(onAdvance).not.toHaveBeenCalled()

      await fire(byTestId('slide'), new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }))
      await tick(AUTOPLAY_MS)
      expect(onAdvance).toHaveBeenCalledTimes(1)

      await fire(pauseButton(), new FocusEvent('focusin', { bubbles: true }))
      await tick(AUTOPLAY_MS)
      expect(onAdvance).toHaveBeenCalledTimes(2)
    } finally {
      outside.remove()
    }
  })

  it('draws no button and does not advance while inactive, and keeps the user pause across it', async () => {
    await renderFrame(false)
    expect(pauseButton()).toBeNull()
    await tick(AUTOPLAY_MS * 2)
    expect(onAdvance).not.toHaveBeenCalled()

    await renderFrame(true)
    await click(pauseButton())
    await renderFrame(false)
    expect(pauseButton()).toBeNull()
    await renderFrame(true)
    expect(pauseButton().getAttribute('aria-pressed')).toBe('true')
    await tick(AUTOPLAY_MS * 2)
    expect(onAdvance).not.toHaveBeenCalled()
  })

  const renderBook = async (props: Record<string, unknown>) => {
    const slide = { source: { uri: 'https://example.test/a.jpg' }, alt: 'a', title: 'Озеро', subtitle: 'Италия', href: '/travels/ozero' }
    await act(async () => {
      root.render(createElement(HomeHeroBookLayout, {
        colors: new Proxy({}, { get: () => '#000' }),
        styles: new Proxy({}, { get: () => ({}) }),
        isWeb: true, isNarrowLayout: false, isTabletLayout: false, bookHeight: 820, showSideSlider: true,
        width: 2200, sliderHeight: 300, sliderMediaWidth: 400, sliderIconColor: '#fff', disableHeroSliderBlur: true,
        heroSubtitle: 'x', moodCards: [], heroHighlights: [], bookImages: [slide, slide], currentSlide: slide,
        renderedSlideIndices: [0], visibleSlide: 0, loadedSlides: new Set<number>(), useStackedCtas: false,
        topWaveAnimatedStyle: {}, bottomWaveAnimatedStyle: {}, onQuickFilterPress: jest.fn(), onHighlightPress: jest.fn(),
        onOpenArticle: jest.fn(), onOpenSearch: jest.fn(), onSearchSubmit: jest.fn(), isMobile: false, pendingAction: null,
        onPrevSlide: jest.fn(), onNextSlide: onAdvance, onMarkSlideLoaded: jest.fn(),
        ...props,
      }))
    })
  }
  const settleImport = () => act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })

  it('the book starts without the control and without a timer, then loads both on the desktop book', async () => {
    const { renderToString } = require('react-dom/server')
    const slide = { source: { uri: 'https://example.test/a.jpg' }, alt: 'a', title: 'Озеро', subtitle: 'Италия', href: '/travels/ozero' }
    // Статический документ: кнопки паузы нет при любой ширине — гидратация не расходится.
    const html = renderToString(createElement(HomeHeroBookLayout, {
      colors: new Proxy({}, { get: () => '#000' }),
      styles: new Proxy({}, { get: () => ({}) }),
      isWeb: true, isNarrowLayout: false, isTabletLayout: false, bookHeight: 820, showSideSlider: true,
      width: 2200, sliderHeight: 300, sliderMediaWidth: 400, sliderIconColor: '#fff', disableHeroSliderBlur: true,
      heroSubtitle: 'x', moodCards: [], heroHighlights: [], bookImages: [slide, slide], currentSlide: slide,
      renderedSlideIndices: [0], visibleSlide: 0, loadedSlides: new Set<number>(), useStackedCtas: false,
      topWaveAnimatedStyle: {}, bottomWaveAnimatedStyle: {}, onQuickFilterPress: jest.fn(), onHighlightPress: jest.fn(),
      onOpenArticle: jest.fn(), onOpenSearch: jest.fn(), onSearchSubmit: jest.fn(), isMobile: false, pendingAction: null,
      onPrevSlide: jest.fn(), onNextSlide: jest.fn(), onMarkSlideLoaded: jest.fn(), sliderAutoplay: true,
    }))
    expect(html).toContain('home-hero-slider-frame')
    expect(html).not.toContain('home-hero-slider-autoplay')

    await renderBook({ sliderAutoplay: true })
    await settleImport()
    expect(pauseButton()).not.toBeNull()
    await tick(AUTOPLAY_MS)
    expect(onAdvance).toHaveBeenCalledTimes(1)

    // Наведение на настоящий кадр книги держит таймер.
    await fire(byTestId('home-hero-slider-frame'), new MouseEvent('mouseenter'))
    await tick(AUTOPLAY_MS * 2)
    expect(onAdvance).toHaveBeenCalledTimes(1)
  })

  it('never loads the control while autoplay is off (narrow book or reduced motion, gated by HomeHero) or with a single slide', async () => {
    await renderBook({ sliderAutoplay: false })
    await settleImport()
    expect(pauseButton()).toBeNull()
    await tick(AUTOPLAY_MS * 2)
    expect(onAdvance).not.toHaveBeenCalled()

    const slide = { source: { uri: 'https://example.test/a.jpg' }, alt: 'a', title: 'Озеро', subtitle: 'Италия', href: '/travels/ozero' }
    await renderBook({ sliderAutoplay: true, bookImages: [slide] })
    await settleImport()
    expect(pauseButton()).toBeNull()
    await tick(AUTOPLAY_MS * 2)
    expect(onAdvance).not.toHaveBeenCalled()
  })
})
