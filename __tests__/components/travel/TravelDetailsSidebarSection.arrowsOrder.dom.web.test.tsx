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
let deferredNearResponse: Promise<Travel[]> | null = null

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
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
  jest.doMock('@tanstack/react-query', () => ({ useIsFetching: () => 0 }))
  // Списки — граница данных: «Рядом» отдаёт колбэку ответ так же, как
  // `useNearTravelData` (только непустой), «Популярные» просто занимает место.
  jest.doMock('@/components/travel/details/sections/travelDetailsSidebarLists', () => {
    const react = require('react')
    const rn = require('react-native')
    return {
      NearTravelListComponent: ({ onTravelsLoaded }: { onTravelsLoaded?: (travels: Travel[]) => void }) => {
        // Ответ приходит после монтирования, как сетевой: синхронный вызов в
        // эффекте ребёнка перекрыл бы сброс `relatedTravels` в эффекте модели.
        react.useEffect(() => {
          if (deferredNearResponse) {
            let active = true
            void deferredNearResponse.then((response) => {
              if (active && response.length > 0) onTravelsLoaded?.(response)
            }, () => {})
            return () => { active = false }
          }
          if (nearResponse.length === 0) return undefined
          const timer = setTimeout(() => onTravelsLoaded?.(nearResponse), 0)
          return () => clearTimeout(timer)
        }, [onTravelsLoaded])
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
    expect(view.transition.childElementCount).toBe(0)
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
