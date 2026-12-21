import fs from 'fs'
import path from 'path'
/**
 * #3430: the sidebar placeholder holds the place of «Похожие статьи». Without it
 * the sidebar reveal grew into the flow (949 → 2368 px on 390, Hexenstieg) and,
 * at the end of the article, that growth landed in the reader's scroll frame.
 * The block's card count follows its own narrow rule: 3 on a phone, 6 wide.
 */
let createElement: typeof import('react').createElement
let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup
let Skeleton: React.ComponentType<{ travel: unknown }>
let styleSheet: { getSheet: () => { textContent: string } }
let layoutCss: string
let mockSidebarWidth = 390
let mockSimilarEnabled = true
let mockSidebarPlatform = 'web'

beforeAll(() => {
  jest.resetModules()
  // The build folds the literal flag; the runtime switch is `isAiSimilarEnabled`.
  process.env.EXPO_PUBLIC_AI_SIMILAR_SOURCE = 'static'
  jest.doMock('react-native', () => {
    const rnw = jest.requireActual('react-native-web')
    return new Proxy(rnw, {
      get: (target, key) =>
        key === 'useWindowDimensions'
          ? () => ({ width: mockSidebarWidth, height: 900, scale: 1, fontScale: 1 })
          : key === 'Platform'
            ? { ...target.Platform, OS: mockSidebarPlatform }
          : target[key],
    })
  })
  jest.doMock('@/hooks/useResponsive', () => ({ ...jest.requireActual('@/hooks/useResponsive'), useResponsiveWidth: () => mockSidebarWidth }))
  jest.doMock('@/utils/aiPicksConfig', () => ({ ...jest.requireActual('@/utils/aiPicksConfig'), isAiSimilarEnabled: () => mockSimilarEnabled }))
  jest.doMock('expo-router', () => ({ router: { push: jest.fn() } }))
  ;({ createElement } = require('react'))
  ;({ renderToStaticMarkup } = require('react-dom/server.node'))
  ;({ StyleSheet: styleSheet } = require('react-native'))
  layoutCss = require('@/components/travel/details/travelRouterSsrStyles').TRAVEL_WEB_LAYOUT_STYLES
  Skeleton = require('@/components/travel/NearTravelListSkeleton').SidebarSectionSkeleton
})

const render = (travel: { id?: number } = { id: 544 }) => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(createElement(Skeleton, { travel }))
  return host
}

describe('SidebarSectionSkeleton keeps the «Похожие» place (#3430)', () => {
  beforeEach(() => { mockSidebarPlatform = 'web' })

  it('keeps six identical decorative slots from unknown width through phone/desktop hydration', () => {
    const selector = '[data-testid="travel-sidebar-similar-skeleton"]'
    mockSimilarEnabled = true
    const html = [0, 390, 1280].map(width => {
      mockSidebarWidth = width
      const block = render().querySelector(selector)!
      expect(block.querySelectorAll('[data-testid="ai-pick-card-skeleton"]')).toHaveLength(6)
      expect(block.getAttribute('aria-hidden')).toBe('true')
      return block.outerHTML
    })
    expect(html[1]).toBe(html[0]); expect(html[2]).toBe(html[0])
    expect(layoutCss).toContain('[data-testid="travel-sidebar-similar-skeleton-grid"]>div:nth-child(n+4){display:none!important}')
    expect(layoutCss).toContain('[data-testid="travel-sidebar-similar-skeleton-grid"]>div{max-width:none!important}')
    const out = process.env.MT_AI_SIMILAR_SSR_OUT
    if (out) {
      fs.mkdirSync(out, { recursive: true })
      fs.writeFileSync(path.join(out, 'similar.html'), `<!DOCTYPE html><html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styleSheet.getSheet().textContent}${layoutCss}</style><div data-travel-web-layout="true">${html[0]}</div></html>`)
    }
  })

  it('reserves nothing while the block is switched off', () => {
    mockSidebarWidth = 390
    mockSimilarEnabled = false
    expect(render().querySelector('[data-testid="travel-sidebar-similar-skeleton"]')).toBeNull()
  })

  it('reserves nothing without a valid travel id: the section itself would not mount', () => {
    mockSidebarWidth = 390
    mockSimilarEnabled = true
    expect(render({}).querySelector('[data-testid="travel-sidebar-similar-skeleton"]')).toBeNull()
  })

  it.each(['android', 'ios'])('keeps the existing %s near/popular placeholders with AI enabled', (platform) => {
    mockSidebarPlatform = platform
    mockSidebarWidth = 390
    mockSimilarEnabled = true
    const host = render()

    expect(host.querySelector('[data-testid="travel-sidebar-near-skeleton"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="travel-sidebar-popular-skeleton"]')).not.toBeNull()
    expect(host.querySelectorAll('[data-testid="travel-sidebar-round-card-skeleton"]')).toHaveLength(2)
    expect(host.querySelector('[data-testid="travel-sidebar-similar-skeleton"]')).toBeNull()
    expect(host.querySelector('[data-testid="ai-pick-card-skeleton"]')).toBeNull()
  })
})

it('reserves the same desktop Nearby navigation before the sidebar runtime, only for a valid article', () => {
  mockSidebarPlatform = 'web'
  const selector = '[data-testid="travel-details-desktop-related-nav-reserve"]'
  mockSidebarWidth = 1440
  expect(render().querySelector(selector)?.getAttribute('aria-hidden')).toBe('true')
  expect(render({ id: 0 }).querySelector(selector)).toBeNull()
  mockSidebarWidth = 390
  expect(render().querySelector(selector)).toBeNull()
  mockSidebarPlatform = 'ios'
  mockSidebarWidth = 1440
  expect(render().querySelector(selector)).toBeNull()
})
