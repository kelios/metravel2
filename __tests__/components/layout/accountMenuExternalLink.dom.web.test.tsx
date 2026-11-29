import type React from 'react'
import type { Root } from 'react-dom/client'

// #3511: внешний пункт меню аккаунта — `<a href target=_blank>`. Обычный клик остаётся
// переходом меню (закрыть меню + новая вкладка), клик с модификатором — браузеру.
const mockPush = jest.fn()

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let AccountMenu: React.ComponentType<any>

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
    usePathname: () => '/',
    router: { push: mockPush, replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
    Link: ({ href, asChild, children, ...props }: { href: string; asChild?: boolean; children: React.ReactNode }) => {
      const ReactLib = require('react')
      return asChild ? ReactLib.cloneElement(ReactLib.Children.only(children), { ...props, href })
        : ReactLib.createElement('a', { ...props, href }, children)
    },
  }))
  jest.doMock('@/ui/paper', () => ({
    DialogMenu: ({ visible, anchor, children }: { visible: boolean; anchor: React.ReactNode; children: React.ReactNode }) => {
      const ReactLib = require('react')
      return ReactLib.createElement(ReactLib.Fragment, null, anchor, visible ? children : null)
    },
  }))
  jest.doMock('@/context/AuthContext', () => ({
    useAuth: () => ({ isAuthenticated: false, isSuperuser: false, username: '', logout: jest.fn(), userId: null, userAvatar: null, profileRefreshToken: 0 }),
  }))
  jest.doMock('@/context/FavoritesContext', () => ({ useFavorites: () => ({ favorites: [] }) }))
  jest.doMock('@/hooks/useDeferredUnreadCount', () => ({ useDeferredUnreadCount: () => ({ count: 0 }) }))
  jest.doMock('@/hooks/useAvatarUri', () => ({ useAvatarUri: () => ({ avatarUri: null, setAvatarLoadError: jest.fn() }) }))
  jest.doMock('@/hooks/useLocalizedNavHref', () => ({ useLocalizedNavHref: () => (href: unknown) => href }))
  jest.doMock('@/components/layout/ThemeToggle', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/components/layout/SeasonalThemeToggle', () => ({ __esModule: true, default: () => null }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  AccountMenu = require('@/components/layout/AccountMenu').default
})

describe('account menu external item (#3511)', () => {
  let container: HTMLDivElement
  let root: Root
  let openSpy: jest.SpyInstance

  beforeEach(async () => {
    mockPush.mockClear()
    openSpy = jest.spyOn(window, 'open').mockImplementation(() => null)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(createElement(AccountMenu, { initialOpenKey: 1 }))
    })
  })

  afterEach(async () => {
    openSpy.mockRestore()
    await act(async () => root.unmount())
    container.remove()
  })

  const externalItem = () =>
    Array.from(container.querySelectorAll('a[target="_blank"]')).find((el) =>
      /^https:\/\/metravel\.by\/travels\//.test(el.getAttribute('href') ?? '')) as HTMLAnchorElement | undefined

  it('a plain click runs the menu navigation (new tab) instead of leaving it to the browser', async () => {
    const anchor = externalItem()
    expect(anchor).toBeDefined()
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    await act(async () => {
      anchor!.dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(true)
    expect(openSpy).toHaveBeenCalledWith(anchor!.getAttribute('href'), '_blank', 'noopener')
    // Меню закрылось — пункта больше нет в DOM.
    expect(externalItem()).toBeUndefined()
  })

  it('a ctrl+click is left to the browser', async () => {
    const anchor = externalItem()
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true })
    await act(async () => {
      anchor!.dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(false)
    expect(openSpy).not.toHaveBeenCalled()
  })
})
