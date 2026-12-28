import React, { useEffect, useState } from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { BackHandler, Platform, Text } from 'react-native'

import { QuestSectionFrame } from '@/components/quests/QuestSectionFrame'

let mockWidth = 390
const originalPlatform = Platform.OS
const mockRouter = { canGoBack: () => true, back: jest.fn(), replace: jest.fn() }

jest.mock('expo-router', () => ({
  usePathname: () => '/quests/scenario',
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined | (() => void)) => require('react').useEffect(effect, [effect]),
}))
jest.mock('@/hooks/useResponsive', () => ({
  useBreakpoints: () => ({ width: mockWidth, isMobile: mockWidth < 768 }),
}))
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => require('@/constants/designSystem').getThemedColors(false),
}))

beforeEach(() => {
  ;(Platform as { OS: string }).OS = 'web'
  mockWidth = 390
  document.documentElement.style.overflow = 'scroll'
  document.body.style.overflow = 'auto'
  document.body.style.touchAction = 'pan-x'
})
afterEach(() => {
  ;(Platform as { OS: string }).OS = originalPlatform
  document.documentElement.style.overflow = ''
  document.body.style.overflow = ''
  document.body.style.touchAction = ''
})

const page = (drawerOpen: boolean, onCloseDrawer: () => void) => (
  <QuestSectionFrame
    sidebar={<Text>Desktop navigation</Text>}
    sidebarPreview={<Text>Unfiltered country counts</Text>}
    drawerSidebar={<Text>Drawer navigation</Text>}
    drawerOpen={drawerOpen}
    onCloseDrawer={onCloseDrawer}
  ><Text>Page content</Text></QuestSectionFrame>
)

it('serves the preview in the hidden narrow slot and replaces it with the real drawer', async () => {
  const close = jest.fn()
  const { getByTestId, getByText, queryByText, rerender } = await render(page(false, close))
  expect(getByTestId('quests-desktop-sidebar-slot', { includeHiddenElements: true })).toHaveStyle({ display: 'none' })
  expect(getByText('Unfiltered country counts', { includeHiddenElements: true })).toBeTruthy()

  await rerender(page(true, close))
  expect(getByText('Drawer navigation')).toBeTruthy()
  expect(queryByText('Unfiltered country counts', { includeHiddenElements: true })).toBeNull()
})

it('owns the mobile scroll lock, overlay and Escape close, restoring prior body styles', async () => {
  const close = jest.fn()
  const { getByTestId, queryByTestId, rerender } = await render(page(true, close))
  expect(getByTestId('quests-mobile-sidebar')).toHaveProp('role', 'dialog')
  expect(getByTestId('quests-mobile-sidebar')).toHaveProp('aria-label', 'Приключения')
  expect(document.documentElement.style.overflow).toBe('hidden')
  expect(document.body.style.overflow).toBe('hidden')
  expect(document.body.style.touchAction).toBe('none')
  await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })) })
  expect(close).toHaveBeenCalledTimes(1)
  await fireEvent.press(getByTestId('quests-sidebar-overlay', { includeHiddenElements: true }))
  expect(close).toHaveBeenCalledTimes(2)
  await rerender(page(false, close))
  expect(queryByTestId('quests-mobile-sidebar')).toBeNull()
  expect(document.documentElement.style.overflow).toBe('scroll')
  expect(document.body.style.overflow).toBe('auto')
  expect(document.body.style.touchAction).toBe('pan-x')
})

it('releases the mobile lock on a desktop resize without replacing the content host', async () => {
  const close = jest.fn()
  const { getByTestId, queryByTestId, getByText, rerender } = await render(page(true, close))
  const reading = getByText('Page content', { includeHiddenElements: true })
  mockWidth = 1440
  await rerender(page(true, close))
  expect(getByTestId('quests-desktop-sidebar-slot')).toBeTruthy()
  expect(queryByTestId('quests-mobile-sidebar')).toBeNull()
  expect(getByText('Page content')).toBe(reading)
  expect(document.body.style.overflow).toBe('auto')
  expect(close).not.toHaveBeenCalled()
})

it.each([[1024, 280, 16], [1279, 280, 16], [1280, 320, 24]])(
  'reserves the common filter frame at %i px',
  async (width, sidebarWidth, gap) => {
    mockWidth = width
    const { getByTestId, queryByTestId } = await render(page(true, jest.fn()))
    expect(getByTestId('quests-root')).toHaveStyle({ flexDirection: 'row', gap })
    expect(getByTestId('quests-desktop-sidebar-slot')).toHaveStyle({ width: sidebarWidth })
    expect(queryByTestId('quests-mobile-sidebar')).toBeNull()
  },
)

it('uses the drawer at 1023 px without reserving a column', async () => {
  mockWidth = 1023
  const close = jest.fn()
  const { getByTestId, rerender } = await render(page(false, close))
  expect(getByTestId('quests-desktop-sidebar-slot', { includeHiddenElements: true })).toHaveStyle({ width: 0 })
  await rerender(page(true, close))
  expect(getByTestId('quests-mobile-sidebar')).toBeTruthy()
})

it('preserves one web navigation mount and its state through close/reopen and responsive changes', async () => {
  let mounts = 0
  function Navigation() {
    const [expanded, setExpanded] = useState(false)
    useEffect(() => { mounts++ }, [])
    return <Text onPress={() => setExpanded(true)}>{expanded ? 'Expanded country' : 'Collapsed country'}</Text>
  }
  const close = jest.fn()
  const navigation = <Navigation />
  const frame = (open: boolean) => (
    <QuestSectionFrame sidebar={navigation} drawerSidebar={navigation} drawerOpen={open} onCloseDrawer={close}>
      <Text>Reading</Text>
    </QuestSectionFrame>
  )
  const { getByText, getByTestId, rerender } = await render(frame(false))
  expect(mounts).toBe(0)
  await rerender(frame(true))
  await fireEvent.press(getByText('Collapsed country'))
  await rerender(frame(false))
  expect(getByTestId('quests-desktop-sidebar-slot', { includeHiddenElements: true })).toHaveStyle({ display: 'none' })
  await rerender(frame(true))
  expect(getByText('Expanded country')).toBeTruthy()
  mockWidth = 1600
  await rerender(frame(false))
  expect(getByText('Expanded country')).toBeTruthy()
  mockWidth = 390
  await rerender(frame(true))
  expect(getByText('Expanded country')).toBeTruthy()
  expect(mounts).toBe(1)
})

it('unmounts the closed native drawer instead of keeping a hidden Yoga subtree', async () => {
  ;(Platform as { OS: string }).OS = 'ios'
  const { queryByText, rerender } = await render(page(true, jest.fn()))
  expect(queryByText('Drawer navigation')).toBeTruthy()
  await rerender(page(false, jest.fn()))
  expect(queryByText('Drawer navigation', { includeHiddenElements: true })).toBeNull()
})

it('closes the drawer on Android Back and navigates only once it is closed (#5433)', async () => {
  ;(Platform as { OS: string }).OS = 'android'
  mockRouter.back.mockClear()
  const listen = jest.spyOn(BackHandler, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }))
  const close = jest.fn()
  const { rerender } = await render(page(true, close))
  const back = listen.mock.calls[0][1]

  expect(back()).toBe(true)
  expect(close).toHaveBeenCalledTimes(1)
  expect(mockRouter.back).not.toHaveBeenCalled()

  await rerender(page(false, close))
  expect(back()).toBe(true)
  expect(close).toHaveBeenCalledTimes(1)
  expect(mockRouter.back).toHaveBeenCalledTimes(1)
  listen.mockRestore()
})
