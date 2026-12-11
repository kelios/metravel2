/**
 * #2910: после перехода `/search` → статья прежний экран Tabs-навигатора
 * остаётся смонтированным (Back возвращает его с состоянием), но не должен
 * участвовать в странице: его кнопки выпадают из фокуса и дерева скринридера.
 */
import type React from 'react'
import { renderToString } from 'react-dom/server.node'
import { Platform } from 'react-native'
import TabLayout from '@/app/(tabs)/_layout'
import {
  InactiveScreenBoundary,
  inactiveScreenWebAttributes,
  renderInactiveScreenBoundary,
} from '@/components/layout/InactiveScreenBoundary'

let mockFocused = true
let mockPathname = '/search'
const mockTabsProps: Array<Record<string, unknown>> = []
jest.mock('expo-router', () => {
  const Tabs = (props: Record<string, unknown> & { children: React.ReactNode }) => {
    mockTabsProps.push(props)
    return null
  }
  Tabs.Screen = () => null
  return { Tabs, usePathname: () => mockPathname, useIsFocused: () => mockFocused }
})
jest.mock('@/components/layout/CustomHeader', () => () => null)
jest.mock('@/components/layout/useListFilterQuery', () => ({ useHasListFilterQuery: () => false }))

const html = (node: React.ReactElement) => renderToString(node)

describe('InactiveScreenBoundary (#2910)', () => {
  const originalPlatform = Platform.OS
  afterEach(() => {
    Platform.OS = originalPlatform
    mockFocused = true
    mockPathname = '/search'
    mockTabsProps.length = 0
  })

  it.each(['/', '/search'])('provides one active web main and preserves the skip target on %s', (pathname) => {
    Platform.OS = 'web'
    mockPathname = pathname
    const out = html(<InactiveScreenBoundary><button>Добавить в план</button></InactiveScreenBoundary>)
    expect(out).toContain('data-screen-boundary="active"')
    expect(out).toContain('role="main"')
    expect(out).toContain('display:flex')
    expect(out).not.toContain('inert')
    expect(out).not.toContain('aria-hidden')
    expect(out.match(/id="route-main-content"/g)).toHaveLength(1)
    expect(out.indexOf('id="route-main-content"')).toBeLessThan(out.indexOf('<button>'))
    expect(out).toContain('tabindex="-1"')
  })

  it('places the Belarus catalog skip target inside its main landmark', () => {
    Platform.OS = 'web'
    mockPathname = '/travelsby'
    const out = html(<InactiveScreenBoundary><button>Маршрут</button></InactiveScreenBoundary>)
    expect(out).toContain('role="main"')
    expect(out).toMatch(/role="main"[^>]*><div id="route-main-content" tabindex="-1"><\/div><button>/)
  })

  it.each(['/books', '/quests', '/travels/route'])('leaves the route-owned landmark on %s', (pathname) => {
    Platform.OS = 'web'
    mockPathname = pathname
    const out = html(<InactiveScreenBoundary><main>Page</main></InactiveScreenBoundary>)
    expect(out).toContain('display:contents')
    expect(out).toContain('<main>Page</main>')
    expect(out).not.toContain('role="main"')
  })

  it.each(['/offline', '/roulette'])('does not duplicate the main landmark skip target on %s', (pathname) => {
    Platform.OS = 'web'
    mockPathname = pathname
    const out = html(<InactiveScreenBoundary><main id="route-main-content" tabIndex={-1}>Page</main></InactiveScreenBoundary>)
    expect(out.match(/id="route-main-content"/g)).toHaveLength(1)
    expect(out).toContain('<main id="route-main-content" tabindex="-1">')
  })

  it('hides a blurred web screen without unmounting it', () => {
    Platform.OS = 'web'
    mockFocused = false
    const out = html(<InactiveScreenBoundary><button>Добавить в план</button></InactiveScreenBoundary>)
    expect(out).toContain('data-screen-boundary="inactive"')
    expect(out).toContain('display:none')
    expect(out).toContain('inert=""')
    expect(out).toContain('aria-hidden="true"')
    expect(out).not.toContain('role="main"')
    expect(out).toContain('Добавить в план')
    expect(out).not.toContain('id="route-main-content"')
  })

  it('provides a same-destination fallback only after the active Home skip marker', () => {
    Platform.OS = 'web'
    mockPathname = '/'
    const out = html(<InactiveScreenBoundary><button>Real action</button></InactiveScreenBoundary>)
    expect(out).toContain('href="/search" id="home-skip-cta"')
    expect(out.indexOf('id="route-main-content"')).toBeLessThan(out.indexOf('id="home-skip-cta"'))
    expect(out.indexOf('id="home-skip-cta"')).toBeLessThan(out.indexOf('<button>'))
    mockFocused = false
    expect(html(<InactiveScreenBoundary>Old Home</InactiveScreenBoundary>)).not.toContain('home-skip-cta')
    mockFocused = true
    mockPathname = '/search'
    expect(html(<InactiveScreenBoundary>Routes</InactiveScreenBoundary>)).not.toContain('home-skip-cta')
  })

  it('leaves the structural root target as the only skip target outside these routes', () => {
    Platform.OS = 'web'
    mockPathname = '/login'
    expect(html(<InactiveScreenBoundary><button>Войти</button></InactiveScreenBoundary>)).not.toContain('id="route-main-content"')
  })

  it('adds no wrapper and no attributes on native', () => {
    Platform.OS = 'ios'
    mockFocused = false
    expect(inactiveScreenWebAttributes(false)).toBeNull()
    expect(html(<InactiveScreenBoundary><button>x</button></InactiveScreenBoundary>)).toBe('<button>x</button>')
  })

  it('wires the boundary as the web Tabs screenLayout and leaves native navigators untouched', () => {
    Platform.OS = 'web'
    renderToString(<TabLayout />)
    expect(mockTabsProps.at(-1)?.screenLayout).toBe(renderInactiveScreenBoundary)

    Platform.OS = 'android'
    renderToString(<TabLayout />)
    expect(mockTabsProps.at(-1)?.screenLayout).toBeUndefined()
  })

  it('hides the header slot of a blurred screen with the same rule', () => {
    Platform.OS = 'web'
    renderToString(<TabLayout />)
    const header = (mockTabsProps.at(-1)?.screenOptions as { header: () => React.ReactElement }).header
    mockFocused = false
    const out = html(header())
    expect(out).toContain('data-header-slot=""')
    expect(out).toContain('inert=""')
    expect(out).toContain('aria-hidden="true"')

    mockFocused = true
    expect(html(header())).not.toContain('inert')
  })
})
