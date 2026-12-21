import { memo, useCallback, useMemo, type ComponentProps } from 'react'
import { Stack, useIsFocused } from 'expo-router'
import { Platform } from 'react-native'
import { DocumentRouteRegistrationProvider, isBookHydrationScreen, isDeniedEditorScreen, isNotFoundScreen, useDocumentView } from '@/components/layout/documentView'
import NotFoundScreen from '@/components/screens/NotFoundScreen'

type ScreenLayoutProps = Parameters<NonNullable<ComponentProps<typeof Stack>['screenLayout']>>[0]
type WebDocumentScreenLayoutProps = Pick<ScreenLayoutProps, 'children' | 'navigation' | 'route'> & {
  deniedEditorPathname: string | undefined
  bookHydrationPathname: string | undefined
}

// The layout element renders inside the screen's own navigation/focus
// providers, so focus is read through the hook: expo-router 58 warns when
// `navigation.isFocused()` runs during render (stale-focus guard).
function WebDocumentScreenLayout({ children, navigation, route, deniedEditorPathname, bookHydrationPathname }: WebDocumentScreenLayoutProps) {
  const ownRoute = navigation.getState().routes.find((candidate: { key: string }) => candidate.key === route.key)
  const notFound = useIsFocused() && (isNotFoundScreen(route)
    || isDeniedEditorScreen(deniedEditorPathname, ownRoute)
    || isBookHydrationScreen(bookHydrationPathname, ownRoute))
  return <>
    {notFound ? <NotFoundScreen /> : null}
    <DocumentRouteRegistrationProvider value={notFound}>{children}</DocumentRouteRegistrationProvider>
  </>
}

const ROOT_SCREEN_OPTIONS = { headerShown: false } as const

function RootDocumentStack() {
  const documentView = useDocumentView()
  const deniedEditorPathname = documentView?.deniedEditorPathname
  const bookHydrationPathname = documentView?.bookHydrationPathname
  const webScreenLayout = useCallback<NonNullable<ComponentProps<typeof Stack>['screenLayout']>>(
    ({ children, navigation, route }) => (
      <WebDocumentScreenLayout navigation={navigation} route={route} deniedEditorPathname={deniedEditorPathname} bookHydrationPathname={bookHydrationPathname}>
        {children}
      </WebDocumentScreenLayout>
    ), [deniedEditorPathname, bookHydrationPathname],
  )
  const tabsScreen = useMemo(() => <Stack.Screen name="(tabs)" options={ROOT_SCREEN_OPTIONS} />, [])
  return (
    <Stack screenOptions={ROOT_SCREEN_OPTIONS} screenLayout={Platform.OS === 'web' ? webScreenLayout : undefined}>
      {tabsScreen}
    </Stack>
  )
}

// A web layout-only parent update otherwise constructs a new descriptor map in
// Expo Router while article Suspense boundaries are still dehydrating. Memoize
// the prop-less root, not the navigator state: real navigation/focus, locale
// and document registration hints continue through their own subscriptions.
export const WebRootDocumentStack = memo(RootDocumentStack)
export default Platform.OS === 'web' ? WebRootDocumentStack : RootDocumentStack
