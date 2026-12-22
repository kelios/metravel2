import type { PropsWithChildren, ReactNode } from 'react'
import { act, cleanup, render, within } from '@testing-library/react'
import { ExpoRoot } from 'expo-router/build/ExpoRoot'
import { getMockContext } from 'expo-router/build/testing-library/mock-config'
import { withLayoutContext } from 'expo-router/build/layouts/withLayoutContext'
// The package `exports` map resolves `build/*` to `build/*.js`, so directories need `/index`.
import { useNavigationBuilder } from 'expo-router/build/react-navigation/core/index'
import { StackRouter } from 'expo-router/build/react-navigation/routers/index'
import { navigationRef } from 'expo-router/build/global-state/navigationRef'
import { router } from 'expo-router/build/global-state/router'

// Android recreates the Activity when a configuration outside `android:configChanges`
// changes (system font size, display size, system language) and keeps the JS runtime.
// React Native then mounts the new root before the old one unmounts. Expo Router 58.0.28
// let the old root's cleanup reset the shared `router` and `navigationRef`, so every
// later `router.push()` threw "The imperative router is unavailable before the first
// render has finished." and closed the app (Android build 28, 21.12.2026). The fix is
// the upstream 58.0.34 change carried in patches/expo-router+58.0.28.patch.

// The suite-wide app mock replaces the public exports with stubs; this test needs the
// actual container, as in ExpoWebContainerHistory.test.tsx.
jest.unmock('expo-router')
jest.mock('expo-glass-effect', () => ({ isLiquidGlassAvailable: () => false }))
jest.mock('expo-router/build/fork/useLinking.native', () =>
  jest.requireActual('expo-router/build/fork/useLinking.js'))
jest.mock('expo-router/build/fork/useBackButton.native', () =>
  jest.requireActual('expo-router/build/fork/useBackButton.js'))
jest.mock('expo-router/build/global-state/browserHistory.native', () =>
  jest.requireActual('expo-router/build/global-state/browserHistory.js'))
jest.mock('expo-router/build/global-state/browserHistoryAdapter.native', () =>
  jest.requireActual('expo-router/build/global-state/browserHistoryAdapter.js'))
jest.mock('expo', () => ({
  Platform: jest.requireActual('react-native').Platform,
  requireOptionalNativeModule: () => null,
  requireNativeView: () => null,
  registerRootComponent: () => undefined,
}))
jest.mock('expo-router/build/utils/splash', () => ({
  _internal_maybeHideAsync: async () => false,
  _internal_preventAutoHideAsync: async () => false,
  cancelSplashScreenAnimationFrame: () => undefined,
  hide: () => undefined,
  hideAsync: async () => undefined,
  maybeHideSplashScreen: () => undefined,
  preventAutoHideAsync: async () => undefined,
}))
jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: {
    OS: 'web', isTesting: true,
    select: (values: Record<string, unknown>) => values.web ?? values.default,
  },
}))
jest.mock('react-native-safe-area-context', () => {
  const React = require('react')
  const children = ({ children }: PropsWithChildren) => React.createElement(React.Fragment, null, children)
  return {
    ...jest.requireActual('react-native-safe-area-context'),
    SafeAreaProvider: children, SafeAreaView: children,
  }
})

// Only navigator presentation is replaced: the container, the routing queue bridge and
// the global router are the production ones.
function StackView({ children, id }: { children: ReactNode; id?: string }) {
  const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, { children, id })
  return <NavigationContent>{descriptors[state.routes[state.index].key].render()}</NavigationContent>
}
const Stack = withLayoutContext(StackView)
const context = getMockContext({
  _layout: () => <Stack />,
  index: () => <h1>home</h1>,
  privacy: () => <h1>privacy</h1>,
})

const UNBOUND = 'The imperative router is unavailable before the first render has finished.'

async function flush(action: () => void = () => undefined) {
  await act(async () => { action(); await Promise.resolve() })
}
async function mountRoot() {
  const view = render(<ExpoRoot context={context} location={new URL(window.location.href)} />)
  await flush()
  return view
}
const heading = (view: { container: HTMLElement }) => within(view.container).getByRole('heading').textContent

const SECOND_ROOT_MESSAGE = /^(Your app mounted a second time|Looks like you have configured linking in multiple places)/
const unexpectedMessages: string[] = []
const record = (...args: unknown[]) => {
  const message = args.map(String).join(' ')
  if (!SECOND_ROOT_MESSAGE.test(message)) unexpectedMessages.push(message)
}

describe('Expo Router keeps the imperative router across an Android Activity relaunch', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    // Expo reports a second root in development; the relaunch is the case under test.
    // Any other message still fails the test in `afterEach`.
    jest.spyOn(console, 'warn').mockImplementation(record)
    jest.spyOn(console, 'error').mockImplementation(record)
  })
  afterEach(() => {
    cleanup()
    jest.restoreAllMocks()
    expect(unexpectedMessages.splice(0)).toEqual([])
  })

  it('navigates in the new root after the old root unmounts last', async () => {
    const oldRoot = await mountRoot()
    const newRoot = await mountRoot()
    expect(heading(newRoot)).toBe('home')

    await flush(() => oldRoot.unmount())

    await flush(() => { expect(() => router.push('/privacy')).not.toThrow() })
    expect(heading(newRoot)).toBe('privacy')
    expect(navigationRef.isReady()).toBe(true)
  })

  it('unbinds the router when the only root unmounts', async () => {
    const onlyRoot = await mountRoot()
    await flush(() => { expect(() => router.push('/privacy')).not.toThrow() })
    expect(heading(onlyRoot)).toBe('privacy')

    await flush(() => onlyRoot.unmount())

    expect(navigationRef.current).toBeNull()
    expect(() => router.push('/')).toThrow(UNBOUND)
  })
})
