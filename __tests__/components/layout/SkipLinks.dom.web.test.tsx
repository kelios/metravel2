import type React from 'react'
import type { Root } from 'react-dom/client'

// #2035: `onBlur` ссылки пропуска читает `document.activeElement.dataset.skipLink`,
// чтобы переход Tab на соседнюю ссылку не прятал блок. Маркер стоял сырым пропом
// `data-skip-link`, который react-native-web в DOM не переносит, — блок исчезал
// под фокусом на второй ссылке. Здесь — настоящий DOM react-native-web (рецепт
// `CompactSideBarTravel.dom.web.test.tsx`).
let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let SkipLinks: React.ComponentType<any>
let SkipToContentLink: typeof import('@/components/accessibility/SkipToContentLink').default
let TravelDetailsAccessibilityChrome: typeof import('@/components/travel/details/TravelDetailsAccessibilityChrome').default

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  SkipLinks = require('@/components/layout/SkipLinks').default
  SkipToContentLink = require('@/components/accessibility/SkipToContentLink').default
  TravelDetailsAccessibilityChrome = require('@/components/travel/details/TravelDetailsAccessibilityChrome').default
})

it.each([true, false])('autofocuses a delayed article skip link only when focus is lost (%s)', async (hasActiveControl) => {
  const container = document.createElement('div')
  const currentPoint = document.createElement('button')
  document.body.append(container, currentPoint)
  const root = createRoot(container)

  try {
    if (hasActiveControl) currentPoint.focus()
    await act(async () => root.render(createElement(SkipToContentLink, { initiallyVisible: true, autoFocusOnMount: true })))
    await act(async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())) })
    const link = container.querySelector('a')!
    expect(document.activeElement).toBe(hasActiveControl ? currentPoint : link)
    expect(link.style.left).toBe(hasActiveControl ? '-9999px' : '0px')
    link.focus()
    expect(link.style.left).toBe('0px')
    currentPoint.focus()
    expect(link.style.left).toBe('-9999px')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    currentPoint.remove()
  }
})

it('loads the article accessibility group without mounting inactive announcements or skip links', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const renderChrome = (show: boolean, announcement: string, priority: 'polite' | 'assertive' = 'polite') =>
    act(async () => root.render(createElement(TravelDetailsAccessibilityChrome, {
      showSkipToContentLink: show, announcement, announcementPriority: priority,
    })))
  try {
    await renderChrome(false, '')
    expect(container.querySelector('a')).toBeNull()
    expect(container.querySelector('[role="status"]')).toBeNull()
    await renderChrome(true, '')
    await act(async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())) })
    const skip = container.querySelector<HTMLAnchorElement>('a[href="#travel-main-content"]')
    expect(skip).not.toBeNull()
    expect(document.activeElement).toBe(skip)
    expect(container.querySelector('[role="status"]')).toBeNull()
    await renderChrome(true, 'Loaded', 'assertive')
    const status = container.querySelector('[role="status"]')
    expect(status?.textContent).toBe('Loaded')
    expect(status?.getAttribute('aria-live')).toBe('assertive')
    expect(container.querySelector('a[href="#travel-main-content"]')).toBe(skip)
    await renderChrome(false, 'Updated')
    expect(container.querySelector('a')).toBeNull()
    expect(container.querySelector('[role="status"]')?.getAttribute('aria-live')).toBe('polite')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Updated')
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

describe('SkipLinks in the real React Native Web DOM (#2035)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(createElement(SkipLinks))
    })
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  const flushBlurCheck = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

  it('focuses the post-header anchor, but retains structural fallback and separate navigation (#3635)', async () => {
    const main = document.createElement('div')
    main.id = 'main-content'
    const nav = document.createElement('div')
    nav.id = 'main-navigation'
    const target = document.createElement('div')
    target.id = 'route-main-content'
    nav.appendChild(document.createElement('button'))
    main.append(nav,target)
    document.body.appendChild(main)
    const scrollIntoView = jest.fn()
    for (const node of [main,nav,target]) node.scrollIntoView = scrollIntoView
    const key = (link: HTMLElement) =>
      act(async () => { link.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})) })
    try {
      await act(async () => root.render(createElement(SkipLinks,{preferPostHeaderTarget:true})))
      const skip = container.querySelector<HTMLElement>('a[href="#route-main-content"]')!
      await key(skip)
      expect(document.activeElement).toBe(target)
      expect(target.tabIndex).toBe(-1)
      await key(container.querySelector<HTMLElement>('a[href="#main-navigation"]')!)
      expect(document.activeElement).toBe(nav)
      target.remove()
      await key(skip)
      expect(document.activeElement).toBe(main)
      expect(scrollIntoView).toHaveBeenCalledTimes(3)
    } finally {
      main.remove()
    }
  })

  it('focuses the visible dock on compact quest pages, not desktop navigation', async () => {
    const header = document.createElement('div')
    header.id = 'main-navigation'
    header.dataset.headerBrand = 'quest-compact-hidden'
    header.scrollIntoView = jest.fn()
    const dock = document.createElement('nav')
    dock.id = 'mobile-bottom-navigation'
    dock.scrollIntoView = jest.fn()
    const dockVisible = jest.spyOn(dock, 'getClientRects')
    dockVisible.mockReturnValue({ length: 1 } as DOMRectList)
    document.body.append(header, dock)
    try {
      const link = container.querySelector('a[href="#main-navigation"]')!
      const enter = () => act(async () => {
        link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      })
      await enter()
      expect(document.activeElement).toBe(dock)
      dockVisible.mockReturnValue({ length: 0 } as DOMRectList)
      await enter()
      expect(document.activeElement).toBe(header)
    } finally {
      header.remove()
      dock.remove()
    }
  })

  it('uses the 404 recovery landmark rather than an absent header (#4004)', async () => {
    const nav = document.createElement('nav')
    const link = document.createElement('a')
    nav.id = 'not-found-navigation'
    nav.scrollIntoView = jest.fn()
    link.href = '/search'
    nav.append(link)
    document.body.append(nav)
    try {
      await act(async () => root.render(createElement(SkipLinks, { navigationTargetId: nav.id })))
      const navSkip = container.querySelector<HTMLElement>('a[href="#not-found-navigation"]')!
      expect(container.querySelector('a[href="#main-navigation"]')).toBeNull()
      await act(async () => {
        navSkip.focus()
        navSkip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      })
      expect(document.activeElement).toBe(nav)
      expect(nav.tabIndex).toBe(-1)
      expect(nav.scrollIntoView).toHaveBeenCalledTimes(1)
    } finally {
      nav.remove()
    }
  })

  it('keeps the block visible while Tab moves from one skip link to the next', async () => {
    const links = Array.from(container.querySelectorAll<HTMLElement>('[tabindex="0"]'))
    expect(links).toHaveLength(2)
    expect(links.map((link) => link.getAttribute('data-skip-link'))).toEqual(['true', 'true'])
    const block = links[0].parentElement as HTMLElement
    const hiddenClassName = block.className

    await act(async () => links[0].focus())
    await flushBlurCheck()
    const visibleClassName = block.className
    expect(visibleClassName).not.toBe(hiddenClassName)

    await act(async () => links[1].focus())
    await flushBlurCheck()
    expect(document.activeElement).toBe(links[1])
    expect(block.className).toBe(visibleClassName)

    await act(async () => links[1].blur())
    await flushBlurCheck()
    expect(block.className).toBe(hiddenClassName)
  })
})
