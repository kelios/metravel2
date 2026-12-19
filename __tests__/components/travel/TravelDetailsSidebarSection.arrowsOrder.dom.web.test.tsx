import type { Root } from 'react-dom/client'

/**
 * #2367: блок стрелок по похожим маршрутам появляется только после ответа «Рядом».
 * Пока он стоял между «Рядом» и «Популярные», его монтирование сдвигало
 * «Популярные» на 157–162 px уже после прокрутки к секции (прод 09.10.2026).
 * Контракт: между секциями `near` и `popular` ничего не вставляется ни в каркасе,
 * ни с данными; стрелки монтируются после последней секции, а пустой ответ не
 * оставляет пустого узла с высотой.
 *
 * Настоящий DOM react-native-web (createRoot): порядок узлов — то, что меряет
 * приёмка (`top(popular) - top(near)`), а не снимок пропов.
 */
let createElement: typeof import('react').createElement
let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let createPortal: typeof import('react-dom').createPortal
let Section: typeof import('@/components/travel/details/sections/TravelDetailsSidebarSection').TravelDetailsSidebarSection

type Travel = { id: number; slug?: string; name?: string }
let nearResponse: Travel[] = []
let arrowsAvailable = true
let viewportWidth = 390
let inFlightQueries = 0
let deferredNearResponse: Promise<Travel[]> | null = null
let synchronousCachedReply = false

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => ({
    ...jest.requireActual('react-native-web'),
    useWindowDimensions: () => ({ width: viewportWidth, height: 844, fontScale: 1, scale: 1 }),
  }))
  jest.doMock('@/i18n', () => ({ translate: (key: string) => key }))
  jest.doMock('@/constants/nearby', () => ({ getNearbyTravelsSubtitle: () => 'near-subtitle' }))
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ primaryDark: '#000' }) }))
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/components/travel/details/TravelDetailsStyles', () => ({
    useTravelDetailsStyles: () => new Proxy({}, { get: () => ({}) }),
  }))
  jest.doMock('@/hooks/useProgressiveLoading', () => ({
    useProgressiveLoad: () => ({ setElementRef: () => undefined, shouldLoad: true }),
  }))
  jest.doMock('@tanstack/react-query', () => ({ useIsFetching: () => inFlightQueries }))
  // Списки — граница данных: «Рядом» отдаёт колбэку ответ так же, как
  // `useNearTravelData` (только непустой), «Популярные» просто занимает место.
  jest.doMock('@/components/travel/details/sections/travelDetailsSidebarLists', () => {
    const react = require('react')
    const rn = require('react-native')
    return {
      NearTravelListComponent: ({ onTravelsLoaded, onNavigationEmptySettled }: {
        onTravelsLoaded?: (travels: Travel[]) => void
        onNavigationEmptySettled?: (settled: boolean) => void
      }) => {
        react.useEffect(() => {
          if (synchronousCachedReply) {
            onNavigationEmptySettled?.(nearResponse.length === 0)
            if (nearResponse.length) onTravelsLoaded?.(nearResponse)
            return
          }
          if (deferredNearResponse) {
            let active = true
            void deferredNearResponse.then((response) => {
              if (!active) return
              onNavigationEmptySettled?.(response.length === 0)
              if (response.length > 0) onTravelsLoaded?.(response)
            }, () => { if (active) onNavigationEmptySettled?.(true) })
            return () => { active = false }
          }
          const timer = setTimeout(() => {
            onNavigationEmptySettled?.(nearResponse.length === 0)
            if (nearResponse.length) onTravelsLoaded?.(nearResponse)
          }, 0)
          return () => clearTimeout(timer)
        }, [onTravelsLoaded, onNavigationEmptySettled])
        return react.createElement(rn.View, { testID: 'near-list', style: { height: 430 } })
      },
      PopularTravelListComponent: () => react.createElement(rn.View, { testID: 'popular-list', style: { height: 430 } }),
      // #4309: компонент стрелок отдаёт та же граница, что и списки: на web он
      // появляется вместе с чанком «Рядом» и берётся синхронно, без Suspense.
      getNavigationArrowsComponent: () => (arrowsAvailable
        ? () => react.createElement(rn.View, { testID: 'navigation-arrows', style: { height: 160 } },
          react.createElement('a', { href: '/travels/three' }, 'Next'))
        : null),
    }
  })
  // Переход — прозрачный контейнер: измерение высоты есть у его собственного теста.
  jest.doMock('@/components/travel/details/TravelDetailsDeferredTransition', () => {
    const react = require('react')
    const rn = require('react-native')
    return {
      TravelDetailsMeasuredFlow: ({ children, testID }: { children: unknown; testID: string }) =>
        react.createElement(rn.View, { testID }, children),
    }
  })
  ;({ createElement, act } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ createPortal } = require('react-dom'))
  Section = require('@/components/travel/details/sections/TravelDetailsSidebarSection').TravelDetailsSidebarSection
})

const travel = { id: 7, slug: 'seven', name: 'Seven' }
const anchors = { near: { current: null }, popular: { current: null } }

async function mount(response: Travel[]) {
  nearResponse = response
  const host = document.createElement('div')
  document.body.append(host)
  let root: Root
  await act(async () => {
    root = createRoot(host)
    root.render(createElement(Section as never, { travel, anchors, canRenderHeavy: true }))
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5))
  })
  const frame = host.querySelector('[data-testid="travel-details-sidebar-runtime-frame"]') as HTMLElement
  const near = host.querySelector('[data-section-key="near"]') as HTMLElement
  const popular = host.querySelector('[data-section-key="popular"]') as HTMLElement
  const transition = host.querySelector('[data-testid="travel-details-related-navigation-transition"]') as HTMLElement
  const arrows = host.querySelector('[data-testid="navigation-arrows"]')
  return {
    frame, near, popular, transition, arrows,
    unmount: async () => { await act(async () => root.unmount()); host.remove() },
  }
}

const follows = (node: Element, previous: Element) => Boolean(previous.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('TravelDetailsSidebarSection: стрелки похожих маршрутов не стоят между «Рядом» и «Популярные» (#2367)', () => {
  it('каркас и пустой ответ «Рядом»: «Популярные» сразу за «Рядом», стрелок нет, пустой узел перехода — последний и без высоты', async () => {
    const view = await mount([])
    expect(view.near.nextElementSibling).toBe(view.popular)
    expect(view.arrows).toBeNull()
    expect(view.frame.lastElementChild).toBe(view.transition)
    expect(view.transition.querySelector('[data-testid="travel-details-desktop-related-nav-reserve"]')).toBeNull()
    expect(view.transition.querySelector('[role="navigation"]')).toBeNull()
    expect(view.transition.getAttribute('style') ?? '').not.toMatch(/height/)
    await view.unmount()
  })

  it('данные «Рядом» без компонента стрелок: пустого узла навигации с отступами секции нет', async () => {
    arrowsAvailable = false
    const view = await mount([{ id: 1 }, { id: 7 }, { id: 3 }])
    arrowsAvailable = true
    expect(view.arrows).toBeNull()
    expect(view.transition.querySelector('[role="navigation"]')).toBeNull()
    expect(view.near.nextElementSibling).toBe(view.popular)
    await view.unmount()
  })

  it('данные «Рядом»: соседство near→popular прежнее, стрелки смонтированы после «Популярные»', async () => {
    const view = await mount([{ id: 1 }, { id: 7 }, { id: 3 }])
    expect(view.arrows).not.toBeNull()
    expect(view.transition.querySelector('[role="navigation"]')?.contains(view.arrows)).toBe(true)
    expect(view.near.nextElementSibling).toBe(view.popular)
    expect(follows(view.arrows!, view.popular)).toBe(true)
    expect(view.frame.lastElementChild).toBe(view.transition)
    await view.unmount()
  })
})

describe('#4310: late navigation at the end of mobile web article flow', () => {
  it.each(['ready', 'empty', 'error'] as const)('leaves drawn comments and footer before navigation after a %s response', async (outcome) => {
    const host = document.createElement('div')
    const destination = document.createElement('div')
    document.body.append(host, destination)
    const root = createRoot(host)
    let settle!: (response: Travel[]) => void
    let fail!: (error: Error) => void
    deferredNearResponse = new Promise((resolve, reject) => {
      settle = resolve
      fail = reject
    })
    try {
      await act(async () => root.render(createElement('article', null,
        createElement(Section, {
          travel: travel as Parameters<typeof Section>[0]['travel'],
          anchors: anchors as Parameters<typeof Section>[0]['anchors'],
          canRenderHeavy: true,
          renderNavigationAtEnd: (arrows) => createPortal(arrows, destination),
        }),
        createElement('section', { id: 'testing-comments' }, 'Comments'),
        createElement('section', { id: 'testing-footer' }, 'Article footer'),
      )))
      const article = host.querySelector('article')!
      article.append(destination)
      const comments = article.querySelector('#testing-comments')!
      const footer = article.querySelector('#testing-footer')!
      expect(destination.childElementCount).toBe(0)
      await act(async () => {
        if (outcome === 'error') fail(new Error('Nearby request failed'))
        else settle(outcome === 'empty' ? [] : [{ id: 1 }, { id: 7 }, { id: 3 }])
      })
      const sidebar = article.querySelector('[data-testid="travel-details-sidebar-runtime-frame"]')!
      expect(sidebar.querySelector('[role="navigation"]')).toBeNull()
      expect(sidebar.nextElementSibling).toBe(comments)
      expect(comments.nextElementSibling).toBe(footer)
      expect(footer.nextElementSibling).toBe(destination)
      if (outcome === 'ready') {
        const link = destination.querySelector<HTMLAnchorElement>('[role="navigation"] a')!
        expect(link.getAttribute('href')).toBe('/travels/three')
        link.focus()
        expect(document.activeElement).toBe(link)
      } else {
        expect(destination.childElementCount).toBe(0)
        expect(destination.getAttribute('style')).toBeNull()
      }
    } finally {
      deferredNearResponse = null
      await act(async () => root.unmount())
      host.remove()
      destination.remove()
    }
  })
})

describe('#4310: desktop navigation reserves a shaped slot before the real Nearby result', () => {
  it.each(['ready', 'empty', 'error'] as const)('settles an initial %s result without early disappearance', async outcome => {
    const host = document.createElement('div')
    document.body.append(host)
    viewportWidth = 1440
    const root = createRoot(host)
    const reserve = () => host.querySelector<HTMLElement>('[data-testid="travel-details-desktop-related-nav-reserve"]')
    const navigation = () => host.querySelector<HTMLElement>('[data-testid="travel-details-desktop-nav-transition"] [role="navigation"]')
    let settle!: (response: Travel[]) => void
    let fail!: (error: Error) => void
    deferredNearResponse = new Promise((resolve, reject) => { settle = resolve; fail = reject })
    try {
      await act(async () => root.render(createElement(Section, {
        travel: travel as Parameters<typeof Section>[0]['travel'],
        anchors: anchors as Parameters<typeof Section>[0]['anchors'],
        canRenderHeavy: true,
      })))
      const early = reserve()
      expect(early).not.toBeNull()
      expect(early?.getAttribute('aria-hidden')).toBe('true')
      expect(early?.querySelector('a,button,[tabindex]')).toBeNull()
      expect(navigation()).toBeNull()
      await act(async () => {
        if (outcome === 'error') fail(new Error('Nearby request failed'))
        else settle(outcome === 'empty' ? [] : [{ id: 1 }, { id: 3 }])
      })
      expect(reserve()).toBeNull()
      if (outcome === 'ready') {
        const link = navigation()?.querySelector('a')
        expect(link?.getAttribute('href')).toBe('/travels/three')
        link?.focus()
        expect(document.activeElement).toBe(link)
      } else expect(navigation()).toBeNull()
    } finally {
      deferredNearResponse = null
      await act(async () => root.unmount())
      viewportWidth = 390
      host.remove()
    }
  })
})

it('#4310: keeps a cached Nearby reply delivered on mount, including same-ID aliases', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const draw = (article: Travel) => act(async () => root.render(createElement(Section, {
    travel: article as Parameters<typeof Section>[0]['travel'],
    anchors: anchors as Parameters<typeof Section>[0]['anchors'],
    canRenderHeavy: true,
  })))
  synchronousCachedReply = true
  viewportWidth = 1440
  nearResponse = [{ id: 3, slug: 'three' }]
  try {
    await draw(travel)
    expect(host.querySelector('[role="navigation"] a')?.getAttribute('href')).toBe('/travels/three')
    expect(host.querySelector('[data-testid="travel-details-desktop-related-nav-reserve"]')).toBeNull()
    await draw({ ...travel, slug: 'same-seven' })
    expect(host.querySelector('[role="navigation"] a')?.getAttribute('href')).toBe('/travels/three')
    nearResponse = []
    await draw({ ...travel, id: 9, slug: 'new-nine' })
    expect(host.querySelector('[role="navigation"] a')).toBeNull()
  } finally {
    synchronousCachedReply = false
    viewportWidth = 390
    await act(async () => root.unmount())
    host.remove()
  }
})

it('reports actual equal-height mobile geometry when queries settle without an onLayout', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const onRuntimeFrameReady = jest.fn()
  const render = async () => act(async () => {
    root.render(createElement(Section, {
      travel: travel as import('@/types/types').Travel,
      anchors: anchors as Parameters<typeof Section>[0]['anchors'],
      canRenderHeavy: true,
      onRuntimeFrameReady,
    }))
  })
  inFlightQueries = 1
  try {
    await render()
    const frame = host.querySelector<HTMLElement>('[data-testid="travel-details-sidebar-runtime-frame"]')!
    const measured = jest.spyOn(frame, 'getBoundingClientRect')
      .mockReturnValue({ width: 390, height: 981 } as DOMRect)
    try {
      expect(onRuntimeFrameReady).not.toHaveBeenCalled()
      inFlightQueries = 0
      await render()
      expect(onRuntimeFrameReady).toHaveBeenCalledTimes(1)
      expect(onRuntimeFrameReady).toHaveBeenCalledWith(
        { nativeEvent: { layout: { width: 390, height: 981 } } },
      )
      expect(measured).toHaveBeenCalled()
    } finally { measured.mockRestore() }
  } finally {
    inFlightQueries = 0
    await act(async () => root.unmount())
    host.remove()
  }
})
