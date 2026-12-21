import React, { memo, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  type ViewInstance,
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'

import { Text } from '@/ui/paper'
import type { Travel } from '@/types/types'
// WeatherWidget is non-critical sidebar chrome and already rendered inside a
// <Suspense fallback={<WidgetFallback/>}>. Load it lazily so its JS (weather
// model + UI) is split out of the eager desktop bundle instead of bloating
// __common and inflating hydration TBT on desktop.
const WeatherWidget = React.lazy(() => import('@/components/home/WeatherWidget'))
import {
  buildTravelSectionLinks,
  type TravelSectionLink,
} from '@/components/travel/sectionLinks'
import { METRICS } from '@/constants/layout'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTheme, useThemedColors } from '@/hooks/useTheme'
import { useUserProfileCached } from '@/hooks/useUserProfileCached'
import { downloadTravelRouteFile } from '@/utils/travelRouteDownload'
import { useTravelRouteFiles } from '@/hooks/useTravelRouteFiles'
import { useAuthStore } from '@/stores/authStore'
import { appendReturnToParam, normalizeInternalReturnPath } from '@/utils/navigationReturnPath'
import { webTextStyle } from '@/utils/webProps'

import {
  SIDEBAR_WEATHER_RESERVE_HEIGHT,
  emitOpenSection,
  getPublicRouteFileName,
  getRouteFileExtension,
  parseViews,
  pickRouteFile,
  ROUTE_FILE_EXTS,
  resolveAvatar,
  shouldShowDivider,
  webOnly,
} from './compactSideBar/helpers'
import { createStyles } from './compactSideBar/styles'
import { AuthorBlock } from './compactSideBar/parts/AuthorBlock'
import { NavRow } from './compactSideBar/parts/NavRow'
import { WeatherPlaceholder } from './compactSideBar/parts/WeatherPlaceholder'
import { WidgetFallback } from './compactSideBar/parts/WidgetFallback'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { travelMonthLabel } from '@/utils/travelReferenceLabels'
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'
import { resolveTravelAuthorId } from '@/utils/travelAuthorProfile'

// Article waypoints are listed map points, not necessarily the start of the actual trip.
const FIRST_MAP_POINT_FORECAST = { kind: 'firstMapPoint' } as const

type SideBarProps = {
  refs: Record<string, React.RefObject<ViewInstance>>
  travel: Travel
  isMobile: boolean
  onNavigate: (key: string) => void
  closeMenu: () => void
  activeSection?: string
  links?: TravelSectionLink[]
}

function CompactSideBarTravel({
  refs,
  travel,
  isMobile,
  onNavigate,
  closeMenu,
  activeSection: externalActiveSection,
  links,
}: SideBarProps) {
  const { width } = useWindowDimensions()
  const isTablet =
    width >= METRICS.breakpoints.tablet && width < METRICS.breakpoints.largeTablet

  const router = useRouter()
  const searchParams = useLocalSearchParams<{
    returnTo?: string | string[]
    from?: string | string[]
  }>()
  const { isDark } = useTheme()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const textColor = colors.text
  const mutedText = isDark ? colors.textMuted : colors.textSecondary

  const isSuperuser = useAuthStore((s) => s.isSuperuser)
  const storedUserId = useAuthStore((s) => s.userId)

  const [deferredEnabled, setDeferredEnabled] = useState(!(Platform.OS === 'web') || isMobile)
  const enableDeferred = useCallback(() => setDeferredEnabled(true), [])

  useEffect(() => {
    setDeferredEnabled(!(Platform.OS === 'web') || isMobile)
  }, [isMobile, travel?.id])

  const travelOwnerId = useMemo(() => resolveTravelAuthorId(travel), [travel])
  const authorUserId =
    travelOwnerId != null ? String(travelOwnerId).trim() || null : null

  const shouldLoadAuthorImmediately = (Platform.OS === 'web') && !isMobile
  const { profile: authorProfile } = useUserProfileCached(travelOwnerId, {
    enabled:
      !!travelOwnerId && (deferredEnabled || shouldLoadAuthorImmediately),
  })

  const { data: routeFiles = [] } = useTravelRouteFiles((travel as any)?.id, {
    enabled: deferredEnabled && !!(travel as any)?.id,
  })

  const avatarUri = useMemo(
    () => resolveAvatar(authorProfile, travel),
    [authorProfile, travel],
  )

  const supportedRouteFile = useMemo(() => pickRouteFile(routeFiles as any[]), [routeFiles])
  const hasDownloadableRoute = !!supportedRouteFile
  const isGpxRoute = supportedRouteFile != null && getRouteFileExtension(supportedRouteFile) === 'gpx'
  const selectedGpxRouteName = Platform.OS === 'web' && isGpxRoute
    && routeFiles.filter((file) => ROUTE_FILE_EXTS.has(getRouteFileExtension(file))).length > 1
    ? getPublicRouteFileName(supportedRouteFile)
    : ''
  const routeDownloadLabel = selectedGpxRouteName
    ? i18nT('travel:components.travel.CompactSideBarTravel.downloadNamedGpxRouteFile', { value1: selectedGpxRouteName })
    : isGpxRoute
      ? i18nT('travel:components.travel.CompactSideBarTravel.downloadGpxRouteFile')
      : i18nT('travel:components.travel.CompactSideBarTravel.skachat_marshrut_4c1eda2d')

  const [localActive, setLocalActive] = useState('')
  const isExternallyControlled = externalActiveSection !== undefined
  const currentActive = isExternallyControlled ? externalActiveSection! : localActive

  const [weatherSettled, setWeatherSettled] = useState(!(Platform.OS === 'web'))
  const handleWeatherSettled = useCallback(() => setWeatherSettled(true), [])
  useEffect(() => {
    if ((Platform.OS === 'web')) setWeatherSettled(false)
  }, [travel?.id])

  const navLinks = useMemo(
    () => (Array.isArray(links) && links.length ? links : buildTravelSectionLinks(travel)),
    [links, travel],
  )

  const isOwn =
    !!authorUserId && !!storedUserId && String(storedUserId) === String(authorUserId)
  const canEdit = isSuperuser || isOwn
  const returnToPath = useMemo(
    () => normalizeInternalReturnPath(searchParams.returnTo ?? searchParams.from),
    [searchParams.returnTo, searchParams.from],
  )

  const userName = (travel as any).userName || ''
  const whenLine = [travelMonthLabel(travel.monthName || '', useLocaleRevision()), (travel as any).year ?? '']
    .map((v) => (v == null ? '' : String(v)))
    .filter(Boolean)
    .join(' ')
  const views = parseViews(travel)

  // #2127: одно сообщение на обе платформы — тост вместо блокирующего window.alert на web.
  const notifyUnavailable = useCallback((label: string) => {
    void showToast({
      type: 'info',
      text1: i18nT('travel:components.travel.CompactSideBarTravel.nedostupno_d9fa1777'),
      text2: i18nT('travel:components.travel.CompactSideBarTravel.razdel_value1_nedostupen_7285035f', { value1: label }),
      position: 'bottom',
    })
  }, [])

  const isSectionAvailable = useCallback(
    (key: string) => {
      if ((Platform.OS === 'web')) return true
      return !!(key && refs?.[key]?.current)
    },
    [refs],
  )

  const handleNavLinkPress = useCallback(
    (key: string, permalink?: boolean) => {
      const label = navLinks.find((l) => l.key === key)?.label ?? i18nT('travel:components.travel.CompactSideBarTravel.sectionFallback')
      if (!isSectionAvailable(key)) {
        notifyUnavailable(label)
        return
      }
      if (!isExternallyControlled) setLocalActive(key)
      if (permalink && typeof window !== 'undefined') {
        try {
          const url = new URL(window.location.href)
          url.hash = key
          window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
        } catch { /* The section stays reachable when history is unavailable. */ }
      }
      // Preserve the web permalink bridge; native onNavigate owns the scroll.
      if (Platform.OS === 'web') emitOpenSection(key, Boolean(permalink))
      try {
        onNavigate(key)
      } catch {
        notifyUnavailable(label)
        return
      }
      if (isMobile) closeMenu()
    },
    [
      closeMenu,
      isExternallyControlled,
      isMobile,
      isSectionAvailable,
      navLinks,
      notifyUnavailable,
      onNavigate,
    ],
  )

  const goInternal = useCallback(
    (url: string) => {
      if (!url || !url.startsWith('/')) return
      router.push(url as any)
    },
    [router],
  )

  const handleOpenAuthorProfile = useCallback(() => {
    if (authorUserId) goInternal(`/user/${authorUserId}`)
  }, [authorUserId, goInternal])

  const handleWriteToAuthor = useCallback(() => {
    if (authorUserId) goInternal(`/messages?userId=${encodeURIComponent(authorUserId)}`)
  }, [authorUserId, goInternal])

  const handleEdit = useCallback(() => {
    if (canEdit) goInternal(appendReturnToParam(`/travel/${travel.id}/`, returnToPath))
  }, [canEdit, goInternal, returnToPath, travel.id])

  const [isRouteDownloading, setIsRouteDownloading] = useState(false)
  const handleDownloadRoute = useCallback(async () => {
    const travelId = (travel as any)?.id
    if (!travelId || isRouteDownloading || !supportedRouteFile) {
      if (!supportedRouteFile) notifyUnavailable(routeDownloadLabel)
      return
    }
    setIsRouteDownloading(true)
    try {
      const started = await downloadTravelRouteFile(travelId, supportedRouteFile)
      if (!started) {
        notifyUnavailable(routeDownloadLabel)
      }
    } catch {
      notifyUnavailable(routeDownloadLabel)
    } finally {
      setIsRouteDownloading(false)
    }
  }, [isRouteDownloading, notifyUnavailable, routeDownloadLabel, supportedRouteFile, travel])

  const menuPaddingBottom = isMobile ? 80 : (Platform.OS === 'web') ? 20 : 32
  const menuContentStyle = useMemo(
    () => ({ paddingBottom: menuPaddingBottom, paddingLeft: 10, paddingRight: 10 }),
    [menuPaddingBottom],
  )

  return (
    <View
      style={[styles.root, { backgroundColor: colors.background }]}
      onPointerEnter={(Platform.OS === 'web') ? enableDeferred : undefined}
      onTouchStart={enableDeferred}
      onFocus={(Platform.OS === 'web') ? enableDeferred : undefined}
    >
      <View style={styles.menuFrame}>
        <ScrollView
          testID="travel-details-sidebar-menu"
          style={[styles.menu, { width: '100%' }]}
          contentContainerStyle={menuContentStyle}
          showsVerticalScrollIndicator
          nestedScrollEnabled
        >
          {isMobile && (
            <View style={styles.closeTopBar}>
              <Pressable
                onPress={closeMenu}
                style={({ pressed }) => [
                  styles.closeTopBtn,
                  pressed && styles.closeTopBtnPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={i18nT('travel:components.travel.CompactSideBarTravel.zakryt_menyu_3aadf09e')}
                hitSlop={8}
                {...webOnly({ role: 'button', 'aria-label': i18nT('travel:components.travel.CompactSideBarTravel.zakryt_menyu_3aadf09e') } as any)}
              >
                <Feather name="x" size={20} color={textColor} />
              </Pressable>
            </View>
          )}

          <AuthorBlock
            styles={styles}
            colors={colors}
            textColor={textColor}
            mutedText={mutedText}
            avatarUri={avatarUri}
            userName={userName}
            authorUserId={authorUserId}
            showPublicationMedals={shouldLoadAuthorImmediately}
            canEdit={canEdit}
            isOwn={isOwn}
            travel={travel}
            whenLine={whenLine}
            views={views}
            onOpenProfile={handleOpenAuthorProfile}
            onEdit={handleEdit}
            onWrite={handleWriteToAuthor}
          />

          {navLinks.map((link, index) => (
            <NavRow
              key={link.key}
              link={link}
              showDividerAbove={shouldShowDivider(navLinks, index)}
              active={currentActive === link.key}
              isTablet={isTablet}
              textColor={textColor}
              mutedText={mutedText}
              colors={colors}
              styles={styles}
              onPress={handleNavLinkPress}
            />
          ))}

          {hasDownloadableRoute && (
            <Pressable
              style={({ pressed }) => [styles.link, pressed && styles.linkPressed, isRouteDownloading && { opacity: 0.6 }]}
              onPress={handleDownloadRoute}
              disabled={isRouteDownloading}
              accessibilityRole="button"
              accessibilityLabel={routeDownloadLabel}
              accessibilityState={{ disabled: isRouteDownloading, busy: isRouteDownloading }}
              // Тот же hover, что у пунктов меню (`NavRow`): маркеры правил `app/global.css`.
              {...webOnly({
                dataSet: { sidebarLink: 'true' },
                role: 'button',
                'aria-label': routeDownloadLabel,
              } as any)}
            >
              <View style={styles.activeIndicator} />
              <View style={styles.linkLeft}>
                {isRouteDownloading ? (
                  <ActivityIndicator
                    size="small"
                    color={mutedText}
                    style={{ width: (Platform.OS === 'web') && isTablet ? 20 : 18 }}
                  />
                ) : (
                  <Feather
                    name="download"
                    size={(Platform.OS === 'web') && isTablet ? 20 : 18}
                    color={mutedText}
                    {...webOnly({ dataSet: { sidebarLinkIcon: 'true' } })}
                  />
                )}
                <Text
                  style={[
                    styles.linkTxt,
                    selectedGpxRouteName ? webTextStyle({ flexShrink: 1, minWidth: 0, overflowWrap: 'anywhere' }) : null,
                    isTablet && { fontSize: DESIGN_TOKENS.typography.sizes.sm },
                    { color: mutedText },
                  ]}
                  {...webOnly({ dataSet: { sidebarLinkLabel: 'true' } })}
                >
                  {isRouteDownloading ? i18nT('travel:components.travel.CompactSideBarTravel.skachivanie_cab4e4f1') : routeDownloadLabel}
                </Text>
              </View>
            </Pressable>
          )}

          <View
            style={
              (Platform.OS === 'web') && !isMobile
                ? {
                    minHeight: SIDEBAR_WEATHER_RESERVE_HEIGHT,
                    width: '100%',
                    position: 'relative',
                  }
                : null
            }
          >
            {!weatherSettled && (Platform.OS === 'web') && !isMobile && <WeatherPlaceholder />}
            <Suspense fallback={<WidgetFallback />}>
              <WeatherWidget
                points={travel.travelAddress as any}
                countryName={travel.countryName}
                onSettled={handleWeatherSettled}
                routeForecast={Platform.OS === 'web' ? FIRST_MAP_POINT_FORECAST : undefined}
              />
            </Suspense>
          </View>
        </ScrollView>
      </View>

      {isMobile && (
        <View style={styles.closeBar}>
          <Pressable
            onPress={closeMenu}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel={i18nT('travel:components.travel.CompactSideBarTravel.zakryt_menyu_3aadf09e')}
            {...webOnly({ role: 'button', 'aria-label': i18nT('travel:components.travel.CompactSideBarTravel.zakryt_menyu_3aadf09e') } as any)}
          >
            <Feather name="x" size={20} color={colors.textInverse} />
            <Text style={[styles.closeTxt, { color: colors.textInverse }]}>{i18nT('common:action.close')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

export default memo(CompactSideBarTravel)
