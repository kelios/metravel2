import React from 'react'
import { Platform } from 'react-native'
import { act, renderHook, waitFor } from '@testing-library/react-native'

import { BOTTOM_DOCK_HEIGHT } from '@/components/layout/bottomDockModel'
import {
  BottomChromeInsetProvider,
  useBottomChromeInset,
  useDockReservePx,
  useBottomChromeReservePx,
  useScrollBottomPadding,
  useViewportScreenBottomInset,
  useNativeBottomChromeOcclusion,
  useNativeScrollNoticeReserve,
  WEB_BOTTOM_CHROME_INSET,
  webBottomChromeInset,
  webFloatingAnchor,
  useWebFooterHeightPublisher,
  useWebScreenBottomBarPublisher,
} from '@/components/layout/bottomChromeInset'
import { webDockReserve } from '@/components/layout/webBottomChromeCss'
import { releaseBottomChromeReserve, resetBottomChromeReserve, setBottomChromeReserve } from '@/utils/bottomChromeReserve'

let mockInsets = { top: 0, bottom: 0, left: 0, right: 0 }
jest.mock('@/hooks/useSafeAreaInsetsSafe', () => ({
  useSafeAreaInsetsSafe: () => mockInsets,
}))

describe('bottomChromeInset', () => {
  const originalOS = Platform.OS

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true })
    mockInsets = { top: 0, bottom: 0, left: 0, right: 0 }
    resetBottomChromeReserve()
  })

  it('на native до замера отдаёт фолбэк высоты дока и safe-area', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true })
    mockInsets = { top: 0, bottom: 34, left: 0, right: 0 }
    const { result } = await renderHook(() => useBottomChromeInset())
    expect(result.current.bottom).toBe(BOTTOM_DOCK_HEIGHT + 34)
  })

  it('на native после замера отдаёт измеренную высоту, а 0 означает скрытый док', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BottomChromeInsetProvider measuredHeight={90}>{children}</BottomChromeInsetProvider>
    )
    const measured = await renderHook(() => useScrollBottomPadding(16), { wrapper })
    expect(measured.result.current).toBe(106)

    const hiddenWrapper = ({ children }: { children: React.ReactNode }) => (
      <BottomChromeInsetProvider measuredHeight={0}>{children}</BottomChromeInsetProvider>
    )
    const hidden = await renderHook(() => useDockReservePx(), { wrapper: hiddenWrapper })
    expect(hidden.result.current).toBe(0)
  })

  it('на web резерв — CSS max() дока и плашки, extra добавляется внутрь calc', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const { result } = await renderHook(() => useBottomChromeInset())
    expect(result.current.bottom).toBe(WEB_BOTTOM_CHROME_INSET)
    expect(webBottomChromeInset(24)).toBe(
      'calc(max(var(--mt-dock-h, 0px), var(--mt-consent-h, 0px)) + 24px)',
    )
    expect((await renderHook(() => useDockReservePx())).result.current).toBe(0)
    expect(webDockReserve(16)).toBe('calc(var(--mt-dock-h, 0px) + 16px)')
  })

  // #3509: экран на всю высоту окна (адвент) резервирует только док. Плашка
  // согласия появляется после гидратации: если бы она входила в резерв, экран
  // сжимался бы после первого кадра (CLS). Значение — тот же статический CSS.
  it('keeps viewport-fitted screens at the dock reserve, floating notices overlay them (#3509)', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const { result } = await renderHook(() => useViewportScreenBottomInset())
    expect(result.current.bottom).toBe(webDockReserve())
    await act(async () => { setBottomChromeReserve('consent-banner', 170) })
    expect(result.current.bottom).toBe(webDockReserve())
    expect(String(result.current.bottom)).not.toContain('--mt-consent-h')
  })

  it.each(['ios', 'android'] as const)('keeps the dock-only viewport reserve on %s when there is no notice', async os => {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BottomChromeInsetProvider measuredHeight={90}>{children}</BottomChromeInsetProvider>
    )
    const { result } = await renderHook(() => useViewportScreenBottomInset(), { wrapper })
    expect(result.current.bottom).toBe(90)
  })

  it('anchors floating notices above the dock or the desktop footer, never into scroll reserves (#2788)', () => {
    expect(webFloatingAnchor(8)).toBe('calc(max(var(--mt-dock-h, 0px) + var(--mt-screen-bar-h, 0px), var(--mt-footer-h, 0px)) + 8px)')
    expect(webFloatingAnchor(8, 120)).toBe('calc(max(var(--mt-dock-h, 0px) + var(--mt-screen-bar-h, 0px), var(--mt-footer-h, 0px), 120px) + 8px)')
    expect(webDockReserve(8)).not.toContain('--mt-footer-h')
    expect(WEB_BOTTOM_CHROME_INSET).not.toContain('--mt-footer-h')
  })

  // #4397: полоса экрана над доком поднимает плашки, но не резервы скроллеров и
  // не нижний отступ экрана на всю высоту окна (#3509 — без CLS).
  it('stacks a screen bottom bar onto the dock for floating notices only (#4397)', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    expect(webFloatingAnchor()).toContain('var(--mt-dock-h, 0px) + var(--mt-screen-bar-h, 0px)')
    expect(webDockReserve()).not.toContain('--mt-screen-bar-h')
    expect(WEB_BOTTOM_CHROME_INSET).not.toContain('--mt-screen-bar-h')
    expect(webBottomChromeInset(8)).not.toContain('--mt-screen-bar-h')
    const { result } = await renderHook(() => useViewportScreenBottomInset())
    expect(String(result.current.bottom)).not.toContain('--mt-screen-bar-h')
  })

  it('publishes the screen bottom bar only while enabled and clears it on blur or unmount (#4397)', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const originalObserver = (global as any).ResizeObserver
    ;(global as any).ResizeObserver = class {
      observe() {}
      disconnect() {}
    }
    const node = document.createElement('div')
    jest.spyOn(node, 'getBoundingClientRect').mockImplementation(() => ({ height: 61 } as DOMRect))
    const root = document.documentElement
    const ref = { current: node }
    try {
      const hook = await renderHook(({ enabled }) => useWebScreenBottomBarPublisher(ref, enabled), { initialProps: { enabled: true } })
      expect(root.style.getPropertyValue('--mt-screen-bar-h')).toBe('61px')
      await hook.rerender({ enabled: false }) // Screen lost focus: another route must not inherit the lift.
      expect(root.style.getPropertyValue('--mt-screen-bar-h')).toBe('')
      await hook.rerender({ enabled: true })
      expect(root.style.getPropertyValue('--mt-screen-bar-h')).toBe('61px')
      await hook.unmount()
      expect(root.style.getPropertyValue('--mt-screen-bar-h')).toBe('')
    } finally {
      ;(global as any).ResizeObserver = originalObserver
      root.style.removeProperty('--mt-screen-bar-h')
    }
  })

  it('publishes the rendered desktop footer height and clears it when hidden or unmounted (#2788)', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const observers: Array<() => void> = []
    const originalObserver = (global as any).ResizeObserver
    ;(global as any).ResizeObserver = class {
      constructor(callback: () => void) { observers.push(callback) }
      observe() {}
      disconnect() {}
    }
    const node = document.createElement('div')
    let height = 52
    jest.spyOn(node, 'getBoundingClientRect').mockImplementation(() => ({ height } as DOMRect))
    const root = document.documentElement
    try {
      const hook = await renderHook(() => useWebFooterHeightPublisher({ current: node }))
      expect(root.style.getPropertyValue('--mt-footer-h')).toBe('52px')
      height = 102 // Narrower desktop wraps the footer to two rows.
      await act(() => observers.forEach((notify) => notify()))
      expect(root.style.getPropertyValue('--mt-footer-h')).toBe('102px')
      height = 0 // Below the breakpoint the shell is display:none.
      await act(() => observers.forEach((notify) => notify()))
      expect(root.style.getPropertyValue('--mt-footer-h')).toBe('')
      height = 52
      await act(() => observers.forEach((notify) => notify()))
      await hook.unmount()
      expect(root.style.getPropertyValue('--mt-footer-h')).toBe('')
    } finally {
      ;(global as any).ResizeObserver = originalObserver
      root.style.removeProperty('--mt-footer-h')
    }
  })

  it('includes measured dock and named web notices for numeric reveal consumers, releasing each independently', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { height: this.hasAttribute('data-mt-dock-measure') ? 56 : 0 } as DOMRect
    })
    const hook = await renderHook(useBottomChromeReservePx)
    try {
      expect(hook.result.current).toBe(56)
      await act(() => setBottomChromeReserve('consent-banner', 180))
      expect(hook.result.current).toBe(180)
      await act(() => setBottomChromeReserve('network-status', 280))
      expect(hook.result.current).toBe(280)
      await act(() => releaseBottomChromeReserve('network-status'))
      expect(hook.result.current).toBe(180)
      await act(() => releaseBottomChromeReserve('consent-banner'))
      expect(hook.result.current).toBe(56)
    } finally {
      await hook.unmount()
      rect.mockRestore()
    }
  })

  it.each(['ios', 'android'] as const)('keeps %s numeric reveal at the measured dock without web reserves', async os => {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true })
    setBottomChromeReserve('network-status', 500)
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BottomChromeInsetProvider measuredHeight={89}>{children}</BottomChromeInsetProvider>
    )
    const hook = await renderHook(useBottomChromeReservePx, { wrapper })
    expect(hook.result.current).toBe(89)
    await act(() => setBottomChromeReserve('network-status', 600))
    expect(hook.result.current).toBe(89)
  })

  it('keeps owner-scoped native occlusion separate from dock and scroll reserves', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BottomChromeInsetProvider measuredHeight={89}>{children}</BottomChromeInsetProvider>
    )
    const { result } = await renderHook(() => ({
      chrome: useNativeBottomChromeOcclusion(),
      dock: useDockReservePx(),
      padding: useScrollBottomPadding(16),
    }), { wrapper })
    await act(() => {
      result.current.chrome.register('first', 1883)
      result.current.chrome.register('second', 1800)
    })
    expect(result.current).toMatchObject({ chrome: { top: 1800 }, dock: 89, padding: 105 })
    await act(() => result.current.chrome.release('second'))
    expect(result.current.chrome.top).toBe(1883)
    await act(() => result.current.chrome.register('first', 1200))
    expect(result.current.chrome.top).toBe(1200)
    await act(() => result.current.chrome.register('first', Number.NaN))
    expect(result.current.chrome.top).toBe(1200)
    await act(() => result.current.chrome.release('first'))
    expect(result.current.chrome.top).toBeNull()
  })

  it.each(['ios', 'android'] as const)('adds measured native notice to scroll only on %s, without adding the dock twice', async os => {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BottomChromeInsetProvider measuredHeight={89}>{children}</BottomChromeInsetProvider>
    )
    const { result } = await renderHook(() => ({
      notices: useNativeScrollNoticeReserve(),
      anchor: useNativeBottomChromeOcclusion(),
      dock: useDockReservePx(),
      viewport: useViewportScreenBottomInset().bottom,
      numeric: useBottomChromeReservePx(),
      scroll: useScrollBottomPadding(16),
    }), { wrapper })
    expect(result.current.scroll).toBe(105)
    await act(() => result.current.notices.register('sync', 155))
    expect(result.current).toMatchObject({ anchor: { top: null }, dock: 89, viewport: 89, numeric: 89, scroll: 171 })
    await act(() => result.current.notices.register('other', 165))
    expect(result.current.scroll).toBe(181)
    await act(() => result.current.notices.register('sync', Number.NaN))
    expect(result.current.notices.reserve).toBe(165)
    await act(() => result.current.notices.release('other'))
    expect(result.current.scroll).toBe(171)
    await act(() => result.current.notices.release('sync'))
    expect(result.current.scroll).toBe(105)
  })

  it('keeps native notice registration isolated from web chrome', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BottomChromeInsetProvider measuredHeight={89}>{children}</BottomChromeInsetProvider>
    )
    const { result } = await renderHook(() => ({
      notices: useNativeScrollNoticeReserve(),
      scroll: useScrollBottomPadding(16),
    }), { wrapper })
    await act(() => result.current.notices.register('sync', 150))
    expect(result.current.notices.reserve).toBe(0)
    expect(result.current.scroll).toBe(webBottomChromeInset(16))
  })

  it('isolates native owners by provider and ignores registrations on web', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BottomChromeInsetProvider measuredHeight={0}>{children}</BottomChromeInsetProvider>
    )
    const first = await renderHook(useNativeBottomChromeOcclusion, { wrapper })
    const second = await renderHook(useNativeBottomChromeOcclusion, { wrapper })
    await act(() => first.result.current.register('same-owner', 200))
    expect(first.result.current.top).toBe(200)
    expect(second.result.current.top).toBeNull()
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    await act(() => second.result.current.register('web-owner', 100))
    expect(second.result.current.top).toBeNull()
  })

  it('shares CSS dock measurement across callers, responds to dock markers/resize, and cleans up', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    let browserHeight = 56
    const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { height: this.hasAttribute('data-mt-dock-measure') ? browserHeight : 0 } as DOMRect
    })
    const removeListener = jest.spyOn(window, 'removeEventListener')
    // This jsdom CSS parser rejects var() in dimensions; inspect the browser
    // assignment while the rectangle stub exercises measurement and updates.
    const heightAssignment = jest.spyOn(CSSStyleDeclaration.prototype, 'height', 'set')
    const marker = document.createElement('div')
    document.body.appendChild(marker)
    const first = await renderHook(() => useDockReservePx())
    const second = await renderHook(() => useDockReservePx())
    try {
      expect(first.result.current).toBe(56)
      expect(second.result.current).toBe(56)
      const probes = document.querySelectorAll<HTMLElement>('[data-mt-dock-measure]')
      expect(probes).toHaveLength(1)
      expect(heightAssignment).toHaveBeenCalledWith('var(--mt-dock-h, 0px)')
      browserHeight = 0
      await act(async () => marker.setAttribute('data-mt-dock', 'off'))
      await waitFor(() => expect(first.result.current).toBe(0))
      expect(second.result.current).toBe(0)
      browserHeight = 90 // Browser resolved dock + safe-area, with no duplicated JS rule.
      await act(async () => marker.removeAttribute('data-mt-dock'))
      await waitFor(() => expect(first.result.current).toBe(90))
      browserHeight = 0 // Desktop media query.
      await act(() => window.dispatchEvent(new Event('resize')))
      expect(first.result.current).toBe(0)
      await first.unmount()
      expect(document.querySelectorAll('[data-mt-dock-measure]')).toHaveLength(1)
      await second.unmount()
      expect(document.querySelectorAll('[data-mt-dock-measure]')).toHaveLength(0)
      expect(removeListener).toHaveBeenCalledWith('resize', expect.any(Function))
    } finally {
      await first.unmount()
      await second.unmount()
      marker.remove()
      rect.mockRestore()
      removeListener.mockRestore()
      heightAssignment.mockRestore()
    }
  })
})
