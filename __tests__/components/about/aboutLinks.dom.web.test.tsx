import type React from 'react'
import type { Root } from 'react-dom/client'

// #3511: ссылки страниц «О проекте» и «Контакты» в DOM react-native-web — настоящие
// `<a href>`: внутренние ведут SPA-переходом, внешние открываются в новой вкладке.
const mockPush = jest.fn()

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let HeroBanner: React.ComponentType<any>
let StatsBanner: React.ComponentType<any>
let CategoriesShowcase: React.ComponentType<any>
let SocialSection: React.ComponentType<any>
let AboutIntroCard: React.ComponentType<any>
let METRAVEL_SOCIAL_LINKS: Record<string, string>

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
    usePathname: () => '/about',
    router: { push: mockPush, replace: jest.fn(), back: jest.fn() },
  }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ HeroBanner } = require('@/components/about/HeroBanner'))
  ;({ StatsBanner } = require('@/components/about/StatsBanner'))
  ;({ CategoriesShowcase } = require('@/components/about/CategoriesShowcase'))
  ;({ SocialSection } = require('@/components/about/SocialSection'))
  ;({ AboutIntroCard } = require('@/components/about/AboutIntroCard'))
  ;({ METRAVEL_SOCIAL_LINKS } = require('@/constants/socialLinks'))
})

describe('about page links carry a real href (#3511)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    mockPush.mockClear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  const renderInto = async (element: React.ReactElement) => {
    await act(async () => {
      root.render(element)
    })
  }

  const linksWithoutHref = () =>
    Array.from(container.querySelectorAll('[role="link"]')).filter((el) => !el.getAttribute('href'))
  const hrefs = () => Array.from(container.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'))

  const plainClick = async (el: Element) => {
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    await act(async () => {
      el.dispatchEvent(click)
    })
    return click
  }

  it('hero CTAs are anchors to /search and /map with SPA navigation', async () => {
    await renderInto(createElement(HeroBanner, { isWide: true }))
    expect(linksWithoutHref()).toEqual([])
    expect(hrefs()).toEqual(['/search', '/map'])
    const click = await plainClick(container.querySelector('a[href="/map"]') as Element)
    expect(click.defaultPrevented).toBe(true)
    expect(mockPush).toHaveBeenCalledWith('/map')
  })

  // #5313: ссылки не `ui/Button`, поэтому страж групп кнопок этой пары не видит.
  it('hero CTAs share one ButtonGroup row on a phone', async () => {
    await renderInto(createElement(HeroBanner, { isWide: false }))
    const links = Array.from(container.querySelectorAll('a[href]'))
    expect(links).toHaveLength(2)
    expect(links[0].parentElement).toBe(links[1].parentElement)
    for (const link of links) {
      const css = getComputedStyle(link)
      expect(css.flexGrow).toBe('1')
      expect(css.flexBasis).toBe('44px')
      expect(css.maxWidth).toBe('240px')
      expect(css.paddingLeft).toBe('12px')
      expect(css.minWidth).toBe('44px')
      expect(link.querySelector('svg')).toBeNull()
    }
  })

  it('stats and categories cells are anchors to the same routes onPress used', async () => {
    await renderInto(createElement(StatsBanner, { isWide: true }))
    expect(linksWithoutHref()).toEqual([])
    expect(hrefs()).toEqual(['/search', '/search?sort=popular', '/map', '/search'])

    await renderInto(createElement(CategoriesShowcase, { isWide: true }))
    expect(linksWithoutHref()).toEqual([])
    const categoryHrefs = hrefs()
    expect(categoryHrefs.length).toBeGreaterThan(0)
    expect(categoryHrefs.every((href) => href?.startsWith('/'))).toBe(true)
    await plainClick(container.querySelector('a[href]') as Element)
    expect(mockPush).toHaveBeenCalledWith(categoryHrefs[0])
  })

  it('social section opens Facebook and Instagram in a new tab', async () => {
    const onOpenFacebook = jest.fn()
    await renderInto(createElement(SocialSection, {
      onOpenFacebook,
      onOpenInstagram: jest.fn(),
      facebookHref: METRAVEL_SOCIAL_LINKS.facebook,
      instagramHref: METRAVEL_SOCIAL_LINKS.instagram,
    }))
    expect(linksWithoutHref()).toEqual([])
    const anchors = Array.from(container.querySelectorAll('a[href]'))
    expect(anchors.map((a) => a.getAttribute('href'))).toEqual([METRAVEL_SOCIAL_LINKS.facebook, METRAVEL_SOCIAL_LINKS.instagram])
    expect(anchors.every((a) => a.getAttribute('target') === '_blank')).toBe(true)
  })

  it('intro card: socials are external anchors, privacy and cookies are internal ones', async () => {
    const onOpenPrivacy = jest.fn()
    await renderInto(createElement(AboutIntroCard, {
      email: 'metraveldev@gmail.com',
      onSendMail: jest.fn(),
      onOpenUrl: jest.fn(),
      onOpenPrivacy,
      onOpenCookies: jest.fn(),
      privacyHref: '/privacy',
      cookiesHref: '/cookies',
      socialLinks: METRAVEL_SOCIAL_LINKS,
    }))
    expect(linksWithoutHref()).toEqual([])
    expect(hrefs()).toEqual([
      METRAVEL_SOCIAL_LINKS.facebook,
      METRAVEL_SOCIAL_LINKS.tiktok,
      METRAVEL_SOCIAL_LINKS.instagram,
      METRAVEL_SOCIAL_LINKS.youtube,
      '/privacy',
      '/cookies',
    ])
    const click = await plainClick(container.querySelector('a[href="/privacy"]') as Element)
    expect(click.defaultPrevented).toBe(true)
    expect(onOpenPrivacy).toHaveBeenCalledTimes(1)
  })

  it('intro card: the author section links to the existing public profile when enabled', async () => {
    const openProfile = jest.fn()
    await renderInto(createElement(AboutIntroCard, {
      email: 'metraveldev@gmail.com',
      onSendMail: jest.fn(),
      onOpenUrl: jest.fn(),
      onOpenPrivacy: jest.fn(),
      onOpenCookies: jest.fn(),
      privacyHref: '/privacy',
      cookiesHref: '/cookies',
      socialLinks: METRAVEL_SOCIAL_LINKS,
      authorProfileLink: { href: '/user/1', name: 'Юля Sauran', navigate: openProfile },
    }))
    const authorLink = container.querySelectorAll('a[href="/user/1"]')
    expect(authorLink).toHaveLength(1)
    expect(authorLink[0].textContent).toContain('Юля Sauran')
    const click = await plainClick(authorLink[0])
    expect(click.defaultPrevented).toBe(true)
    expect(openProfile).toHaveBeenCalledTimes(1)
  })
})
