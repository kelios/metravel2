import React, { Suspense, useCallback, useMemo, useRef } from 'react'
import { Platform, View } from 'react-native'
import { usePathname } from 'expo-router'

import { useResponsive } from '@/hooks/useResponsive'
import { resolveHeaderContextBarIsMobile } from './headerContextBarModel'
import { useHydrationReady } from '@/hooks/useHydrationReady'
import { useThemedColors } from '@/hooks/useTheme'
import { useSafeAreaInsetsSafe } from '@/hooks/useSafeAreaInsetsSafe'

import {
  CustomHeaderAccountSectionComp,
  CustomHeaderNavSectionComp,
  HeaderContextBarLazy,
} from './customHeaderLazy'
import {
  getHeaderActivePath,
  getIsHeaderMobile,
  isQuestDetailHeaderPath,
  shouldShowBrandRow,
  shouldShowHeaderContextBar,
} from './customHeaderModel'
import { createCustomHeaderStyles, webStickyStyle } from './customHeaderStyles'
import { useHeaderContextBarFallbackVisibility } from './useHeaderContextBarFallbackVisibility'
import { useHasListFilterQuery } from './useListFilterQuery'
import { webDataSetProps } from '@/utils/webProps'
import Logo from './Logo'
import SeasonalThemeDecoration from './SeasonalThemeDecoration'
import LanguageSwitcher from './LanguageSwitcher'
import { WebHeaderMoreFallback } from './WebMobileDockShell'

const CONTEXT_BAR_HEIGHT_MOBILE = 52
const CONTEXT_BAR_HEIGHT_DESKTOP = 40

// Хуки для media-query-раскладки шапки в критическом CSS (#1298). RNW отдаёт
// `dataSet` как data-атрибуты, поэтому это единственный стабильный селектор:
// атомарные классы RNW генерируются сборкой и на них опираться нельзя.
const webSlotProps = (slot: 'nav' | 'account' | 'inner') =>
  Platform.OS === 'web'
    ? webDataSetProps(slot === 'inner' ? { headerInner: 'true' } : { headerSlot: slot })
    : null

type CustomHeaderProps = {
  onHeightChange?: (height: number) => void
  isNavigationTarget?: boolean
  /** A shared 404 document has no active route or breadcrumb. */
  notFound?: boolean
}

function CustomHeader({ onHeightChange, isNavigationTarget = true, notFound = false }: CustomHeaderProps) {
  const colors = useThemedColors()
  const safeAreaInsets = useSafeAreaInsetsSafe()
  const routePathname = usePathname()
  const pathname = notFound ? '' : routePathname
  // useResponsive returns width=0 during SSR and first client render,
  // matching the server snapshot → prevents hydration mismatch in Suspense fallback.
  // After hydration it switches to real window.innerWidth via useSyncExternalStore.
  const responsive = useResponsive()
  const hydrationReady = useHydrationReady()
  const isHydrated = hydrationReady && responsive.isHydrated
  const width = isHydrated ? responsive.width : 0
  const isMobile = getIsHeaderMobile(width, width)
  // #1298: до гидратации ширина неизвестна (SSR-снимок даёт width=0), и верхняя
  // строка шапки рисовалась мобильной, а после гидратации перекладывалась в
  // desktop — логотип 44x44 -> 115x44, переключатель языка 624 -> 1167. Первый
  // кадр на web теперь всегда несёт desktop-геометрию строки, а узкие экраны
  // приводит к мобильному виду media-query критического CSS (блок
  // `max-width:1279.98px` в utils/criticalCSSBuilder.ts). После гидратации DOM
  // совпадает с тем, что уже нарисовал браузер, поэтому сдвига нет.
  // Семантику контекст-бара (`isMobile`) это не трогает: у него своя ветка.
  const rowIsMobile = Platform.OS === 'web' && !isHydrated ? false : isMobile
  const activePath = getHeaderActivePath(pathname)
  // 'phone' — страница, где строка «←» есть только на телефоне (#2099): CSS прячет
  // слот от 768 px, поэтому до гидратации desktop не резервирует лишние 52 px.
  const hasPhoneOnlyContextBar =
    shouldShowHeaderContextBar(pathname, true, false, true) &&
    !shouldShowHeaderContextBar(pathname, false, false, false)
  const webContextFallbackKind =
    Platform.OS === 'web'
      ? isQuestDetailHeaderPath(pathname)
        ? 'quest'
        : pathname.startsWith('/travels/')
        ? 'travel'
        : hasPhoneOnlyContextBar
          ? 'phone'
          : 'default'
      : null
  const contextFallbackProps = webContextFallbackKind
    ? webDataSetProps({ headerContextFallback: webContextFallbackKind })
    : null
  // #1725: отфильтрованный список — не раздел навигации, а результат перехода,
  // и на нём обязана быть строка возврата. До гидратации ответ всегда «нет»:
  // статический HTML не знает параметров запроса (см. useHasListFilterQuery).
  const hasListFilterQuery = useHasListFilterQuery(isHydrated)
  const isBarMobile = resolveHeaderContextBarIsMobile({
    width,
    isPhone: responsive.isPhone,
    isLargePhone: responsive.isLargePhone,
    pathname,
  })
  const showHeaderContextBar = !notFound && shouldShowHeaderContextBar(pathname, isMobile, hasListFilterQuery, isBarMobile)
  // #2100: вложенный экран телефона — без бренд-строки, только строка «←».
  // Web до гидратации ширины не знает: строка рендерится, а прячет её critical CSS
  // по метке `data-header-brand="phone-hidden"` (решение по пути — одно на сервере и
  // клиенте). После гидратации на телефоне строка не монтируется вовсе.
  const brandRowPhoneHidden = !shouldShowBrandRow(pathname, true)
  const renderBrandRow =
    Platform.OS === 'web' && !isHydrated ? true : shouldShowBrandRow(pathname, isBarMobile)
  const brandRowProps =
    Platform.OS === 'web' && brandRowPhoneHidden
      ? webDataSetProps({ headerBrand: isQuestDetailHeaderPath(pathname) ? 'quest-compact-hidden' : 'phone-hidden' })
      : null

  // Predict whether the lazy HeaderContextBar will actually render visible UI
  // (mirrors HeaderContextBar conditions). Native needs this to reserve height;
  // web fallback geometry is CSS-owned and skips the eager breadcrumb graph.
  const willRenderVisibleContextBar = useHeaderContextBarFallbackVisibility({
    isMobile,
    pathname,
    showHeaderContextBar,
  })

  const styles = useMemo(
    () => createCustomHeaderStyles(colors, rowIsMobile, safeAreaInsets.top, renderBrandRow),
    [colors, rowIsMobile, safeAreaInsets.top, renderBrandRow],
  )

  const contextBarFallbackStyle = useMemo(
    () => ({
      // Marked web fallbacks are controlled entirely by critical CSS: default
      // uses 52/46px, travel uses 52/46/0px by viewport. Keeping the SSR 52px
      // value inline briefly won over Suspense and produced 110→116→110 CLS.
      minHeight: webContextFallbackKind
        ? undefined
        : willRenderVisibleContextBar
        ? isMobile
          ? CONTEXT_BAR_HEIGHT_MOBILE
          : CONTEXT_BAR_HEIGHT_DESKTOP
        : 0,
      width: '100%' as const,
    }),
    [isMobile, webContextFallbackKind, willRenderVisibleContextBar],
  )

  const lastHeightRef = useRef(0)
  const handleLayout = useCallback(
    (e: { nativeEvent: { layout: { height: number } } }) => {
      const next = Math.round(e.nativeEvent.layout.height)
      if (next > 0 && next !== lastHeightRef.current) {
        lastHeightRef.current = next
        onHeightChange?.(next)
      }
    },
    [onHeightChange],
  )

  return (
    <View
      style={[styles.container, webStickyStyle]}
      testID="main-header"
      nativeID={isNavigationTarget ? 'main-navigation' : undefined}
      onLayout={handleLayout}
      {...brandRowProps}
      {...(Platform.OS === 'web' ? ({ tabIndex: -1 } as any) : null)}
    >
      <View style={styles.wrapper}>
        {renderBrandRow ? (
          <View
            style={[styles.inner, rowIsMobile && styles.innerMobile]}
            testID="main-header-row"
            {...webSlotProps('inner')}
          >
            <SeasonalThemeDecoration />
            <Logo isCompact={rowIsMobile} showWordmark={!rowIsMobile} />

            {!rowIsMobile &&
              (isHydrated ? (
                <Suspense fallback={<View style={styles.navScroll} />}>
                  <CustomHeaderNavSectionComp activePath={activePath} styles={styles} />
                </Suspense>
              ) : (
                // До гидратации держим только бокс навигации (`flex:1`, как у самой
                // ScrollView): так ширина строки уже финальная, но ленивый чанк не
                // качается на узких экранах, где навигации не будет вовсе.
                <View style={styles.navScroll} {...webSlotProps('nav')} aria-hidden />
              ))}

            <LanguageSwitcher compact={rowIsMobile} />

            {/* Account section is auth-specific (no SSR/SEO value). Render only the
                lightweight ordinary More link during prerender + first client render — mounting the
                lazy section on the server emits an errored Suspense boundary (<!--$!-->)
                that throws React #419 on hydration. isHydrated is false on the server and
                first client render, true after hydration (and always true on native).
                Плейсхолдер обязан занимать тот же бокс, что и смонтированная секция,
                иначе её появление уводит переключатель языка влево (#1298): на web
                это `rightSection` с зарезервированной шириной, а ниже 1280px CSS
                превращает его в мобильный `flex:1`. */}
            {Platform.OS === 'web' ? (
              <View style={rowIsMobile ? styles.rightSectionMobile : styles.rightSection} {...webSlotProps('account')}>
                <WebHeaderMoreFallback color={colors.text} />
                {isHydrated && <Suspense fallback={null}>
                  <CustomHeaderAccountSectionComp activePath={activePath} isMobile={rowIsMobile} styles={styles} />
                </Suspense>}
              </View>
            ) : (
              <Suspense fallback={<View style={rowIsMobile ? styles.rightSectionMobile : styles.rightSection} />}>
                <CustomHeaderAccountSectionComp activePath={activePath} isMobile={rowIsMobile} styles={styles} />
              </Suspense>
            )}
          </View>
        ) : null}

        {showHeaderContextBar ? (
          isHydrated ? (
            <Suspense
              fallback={
                <View
                  style={contextBarFallbackStyle}
                  {...contextFallbackProps}
                  aria-hidden
                />
              }
            >
              <HeaderContextBarLazy />
            </Suspense>
          ) : (
            <View
              style={contextBarFallbackStyle}
              {...contextFallbackProps}
              aria-hidden
            />
          )
        ) : null}
      </View>
    </View>
  )
}

export default React.memo(CustomHeader)
