import type React from 'react'
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let root: Root | undefined
const mockTrackArticleAnswerImpression = jest.fn()

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  observed: Element[] = []
  disconnected = false

  constructor(private readonly callback: (entries: Array<{ isIntersecting: boolean; intersectionRatio: number }>) => void) {
    FakeIntersectionObserver.instances.push(this)
  }

  observe(node: Element) {
    this.observed.push(node)
  }

  disconnect() {
    this.disconnected = true
  }

  pass(intersectionRatio: number) {
    if (!this.disconnected) this.callback([{ isIntersecting: intersectionRatio > 0, intersectionRatio }])
  }
}

beforeAll(() => {
  // Same isolated RN-web recipe as the other real-DOM travel regressions.
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/utils/growthFunnelAnalytics', () => ({
    trackArticleAnswerImpression: mockTrackArticleAnswerImpression,
  }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
})

const originalObserver = globalThis.IntersectionObserver

beforeEach(() => {
  FakeIntersectionObserver.instances = []
  mockTrackArticleAnswerImpression.mockClear()
  ;(globalThis as any).IntersectionObserver = FakeIntersectionObserver
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  globalThis.IntersectionObserver = originalObserver
})

const walk = (text: string) => ({ kind: 'walk', facts: [{ field: 'time', text }] })

const renderAnswer = (props: Record<string, unknown>) => {
  const { TravelArticleAnswer } = require('@/components/travel/details/TravelArticleAnswer')
  act(() => {
    root!.render(createElement(TravelArticleAnswer as React.ComponentType<any>, { onChoice: jest.fn(), ...props }))
  })
}

const mountRoot = () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  return container
}

const lastObserver = () => FakeIntersectionObserver.instances[FakeIntersectionObserver.instances.length - 1]

describe('TravelArticleAnswer facts (web)', () => {
  it('renders cell links as real inline anchors, a new tab only for web pages', () => {
    const { TravelArticleAnswer } = require('@/components/travel/details/TravelArticleAnswer')
    const container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root!.render(createElement(TravelArticleAnswer as React.ComponentType<any>, {
        travelId: 7,
        answer: {
          kind: 'facts',
          rows: [
            { label: 'Билеты', value: [{ text: 'Проверьте ' }, { text: 'цены', href: 'https://tpn.gov.pl/' }, { text: '.' }] },
            { label: 'Связь', value: [{ text: '+375 17 353 87 39', href: 'tel:+375173538739' }] },
          ],
        },
        onChoice: jest.fn(),
      }))
    })

    const [page, phone] = Array.from(container.querySelectorAll('a'))
    expect(page.getAttribute('href')).toBe('https://tpn.gov.pl/')
    expect(page.getAttribute('target')).toBe('_blank')
    expect(page.getAttribute('rel')).toBe('noopener noreferrer')
    expect(page.parentElement?.textContent).toBe('Проверьте цены.')
    expect(phone.getAttribute('href')).toBe('tel:+375173538739')
    expect(phone.hasAttribute('target')).toBe(false)
  })
})

describe('TravelArticleAnswer impression (#4223)', () => {
  it('reports the answer card once per article, only after it becomes visible', () => {
    const container = mountRoot()
    renderAnswer({ travelId: 42, answer: walk('40 минут') })

    const card = container.querySelector('[data-testid="travel-article-answer"]')
    expect(lastObserver().observed).toEqual([card])
    lastObserver().pass(0.2)
    expect(mockTrackArticleAnswerImpression).not.toHaveBeenCalled()

    lastObserver().pass(0.6)
    expect(mockTrackArticleAnswerImpression).toHaveBeenCalledTimes(1)
    expect(mockTrackArticleAnswerImpression).toHaveBeenCalledWith({ travelId: 42 })

    // Up and down again, and a re-parsed answer of the same article: no second event.
    FakeIntersectionObserver.instances.forEach((observer) => {
      observer.pass(0)
      observer.pass(1)
    })
    renderAnswer({ travelId: 42, answer: walk('45 минут') })
    lastObserver().pass(1)
    expect(mockTrackArticleAnswerImpression).toHaveBeenCalledTimes(1)
  })

  it('counts the next article in the same reused card as a new impression', () => {
    mountRoot()
    renderAnswer({ travelId: 42, answer: walk('40 минут') })
    lastObserver().pass(1)

    renderAnswer({ travelId: 43, answer: walk('2 часа') })
    lastObserver().pass(1)
    expect(mockTrackArticleAnswerImpression.mock.calls).toEqual([[{ travelId: 42 }], [{ travelId: 43 }]])
  })
})
