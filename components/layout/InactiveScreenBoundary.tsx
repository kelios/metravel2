import React, { type ReactNode } from 'react'
import { Platform } from 'react-native'
import { useIsFocused, usePathname } from 'expo-router'
import { hasPostHeaderSkipTarget, hasRouteOwnedMainLandmark } from '@/components/layout/documentView'
import { translate as i18nT } from '@/i18n'

/**
 * #2910: неактивные экраны web-навигатора не участвуют в странице.
 *
 * Tabs-навигатор на web держит посещённые экраны смонтированными
 * (`expo-router/build/react-navigation/bottom-tabs/views/BottomTabView.js`):
 * `react-native-screens` на web выключен, и `MaybeScreen` рисует прежний экран
 * обычным `View` с `absoluteFill` и `zIndex: -1` — визуально он под текущим, но
 * его кнопки («Добавить в план» ×17 из `/search`) оставались в дереве
 * доступности, в Tab-обходе и в тексте страницы после перехода в статью.
 *
 * Размонтировать прежний экран нельзя: «Назад» из статьи обязан вернуть поиск
 * с его состоянием и прокруткой (`backBehavior: 'fullHistory'`). Поэтому экран
 * остаётся в DOM, но становится `inert` + `aria-hidden`: браузер исключает его
 * из фокуса, кликов и дерева скринридера. `display: none` также исключает
 * отрисовку прежнего экрана. В фокусе `display: contents` сохраняет раскладку
 * экранов со своей семантикой; для общего main нужен видимый бокс в AX-дереве.
 * Одна и та же обёртка сохраняет дерево экрана при смене фокуса и гидрации.
 */
export function inactiveScreenWebAttributes(isFocused: boolean) {
  if (Platform.OS !== 'web' || isFocused) return null
  return { 'aria-hidden': 'true', inert: true } as const
}

export function InactiveScreenBoundary({ children }: { children: ReactNode }) {
  const isFocused = useIsFocused()
  const pathname = usePathname()
  if (Platform.OS !== 'web') return <>{children}</>
  const hasSharedMain = isFocused && (pathname === '/' || pathname === '/search' || pathname === '/travelsby')
  const style = hasSharedMain
    ? { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, minWidth: 0 }
    : { display: isFocused ? 'contents' : 'none' }
  // Expo renders the header before descriptor.render(). This out-of-flow
  // anchor starts the active route's own tab order without resizing its scene.
  return React.createElement(
    'div',
    {
      'data-screen-boundary': isFocused ? 'active' : 'inactive',
      role: hasSharedMain ? 'main' : undefined,
      style,
      ...inactiveScreenWebAttributes(isFocused),
    },
    isFocused && hasPostHeaderSkipTarget(pathname) && !hasRouteOwnedMainLandmark(pathname)
      ? React.createElement('div', {
          id: 'route-main-content',
          tabIndex: -1,
        })
      : null,
    isFocused && pathname === '/'
      ? React.createElement(
          'a',
          { href: '/search', id: 'home-skip-cta' },
          i18nT('home:components.home.HomeHeroBookLayout.smotret_marshruty_4a0b9a63'),
        )
      : null,
    children,
  )
}

/** `screenLayout` навигатора: каждый экран — внутри своей границы (только web). */
export const renderInactiveScreenBoundary = ({ children }: { children: ReactNode }) => (
  <InactiveScreenBoundary>{children}</InactiveScreenBoundary>
)
