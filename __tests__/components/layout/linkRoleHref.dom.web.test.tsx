import type React from 'react'
import type { Root } from 'react-dom/client'

// #3500: в настоящем DOM react-native-web у элементов с ролью «ссылка» есть href.
// `<div role="link">` без адреса краулер Meta превращал в `<страница>/null`
// (148 × 404 `/en/quests/<id>/null` за неделю).
const mockPush = jest.fn()

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let SkipLinks: React.ComponentType<any>
let FooterDesktop: React.ComponentType<any>
let Logo: React.ComponentType<any>

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
    usePathname: () => '/',
    router: { push: mockPush, replace: jest.fn(), back: jest.fn() },
    Link: ({ href, asChild, children, ...props }: { href: string; asChild?: boolean; children: React.ReactNode }) => {
      const ReactLib = require('react')
      return asChild ? ReactLib.cloneElement(ReactLib.Children.only(children), { ...props, href })
        : ReactLib.createElement('a', { ...props, href }, children)
    },
  }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  SkipLinks = require('@/components/layout/SkipLinks').default
  FooterDesktop = require('@/components/layout/FooterDesktop').default
  Logo = require('@/components/layout/Logo').default
})

describe('role=link carries a real href (#3500)', () => {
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

  it('skip links are in-page anchors', async () => {
    await renderInto(createElement(SkipLinks))
    const anchors = Array.from(container.querySelectorAll('a[data-skip-link="true"]'))
    expect(anchors.map((a) => a.getAttribute('href'))).toEqual(['#main-content', '#main-navigation'])
    expect(linksWithoutHref()).toEqual([])
  })

  it('logo is <a href="/"> and keeps SPA navigation for a plain click', async () => {
    await renderInto(createElement(Logo))
    const anchor = container.querySelector('a[href="/"]') as HTMLAnchorElement
    expect(anchor).not.toBeNull()
    expect(linksWithoutHref()).toEqual([])
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    await act(async () => {
      anchor.dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(true)
    expect(mockPush).toHaveBeenCalledWith('/')
  })

  it('footer internal and social items are anchors; ctrl+click is left to the browser', async () => {
    await renderInto(createElement(FooterDesktop))
    expect(linksWithoutHref()).toEqual([])
    const about = container.querySelector('[data-testid="footer-item-about"]') as HTMLAnchorElement
    expect(about.tagName).toBe('A')
    expect(about.getAttribute('href')).toBe('/about')
    const instagram = container.querySelector('[data-testid="footer-item-ig"]') as HTMLAnchorElement
    expect(instagram.getAttribute('href')).toMatch(/^https:\/\/(www\.)?instagram\.com\//)
    expect(instagram.getAttribute('target')).toBe('_blank')

    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true })
    await act(async () => {
      about.dispatchEvent(modified)
    })
    expect(modified.defaultPrevented).toBe(false)
    expect(mockPush).not.toHaveBeenCalled()
  })
})
