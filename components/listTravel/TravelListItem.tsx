import { hasVerifiedTrackBadge } from '@/utils/catalogVerifiedTrack'
import { contentLocaleLabel } from '@/utils/contentLocaleFilter'
import React, { memo, useCallback, useContext, useMemo, useRef } from 'react'
import { ActivityIndicator, Platform, Pressable, Text, View, type ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { router } from 'expo-router'

import type { Travel } from '@/types/types'
import FavoriteButton from '@/components/travel/FavoriteButton'
import TravelStatusButton from '@/components/travel/TravelStatusButton'
import TravelPublicationStatusChip, { travelDisplayStatusLabelKey } from '@/components/travel/TravelPublicationStatusChip'
import { resolveTravelUrl } from '@/utils/subscriptionsHelpers'
import { routes } from '@/utils/routes'
import TravelCompanionBadges, { travelCompanionBadges, withCompanionLabels } from '@/components/ui/TravelCompanionBadges'
import UnifiedTravelCard from '@/components/ui/UnifiedTravelCard'
import {
  CARD_TOP_SLOT_INSET,
  CARD_TOP_SLOT_Z_INDEX,
  CARD_HOVER_LIFT_TRANSFORM,
} from '@/components/ui/unifiedTravelCardTokens'
import CardActionPressable from '@/components/ui/CardActionPressable'
import ContentSafetyActions from '@/components/safety/ContentSafetyActions'
import HiddenContentGate from '@/components/safety/HiddenContentGate'
import { makeContentRef } from '@/types/contentSafety'
import { useThemedColors } from '@/hooks/useTheme'
import { localizeCountryNameList } from '@/utils/countryDisplayName'
import { globalFocusStyles } from '@/styles/globalFocus'
import { formatViewCount, shouldShowViewCount } from '@/components/travel/utils/travelHelpers'
import { buildTravelCardDecisionMeta } from '@/components/listTravel/travelCardDecisionMeta'
import { CatalogRadiusCardOriginContext } from './cardDistanceOriginNamedContext'
import { useTravelCardDistanceOrigin } from '@/components/listTravel/useTravelCardDistanceOrigin'
import { hasAnyTravelEngagementStats } from '@/utils/travelEngagementStats'
import { appendReturnToParam } from '@/utils/navigationReturnPath'
import { isTravelDraft, resolveTravelModerationFeedback } from '@/utils/travelPublicationStatus'
import { getMediaPlaceholderData } from '@/utils/travelMediaVariants'

import { getResponsiveCardValues } from './enhancedCardResponsiveValues'
import { TRAVEL_CARD_IMAGE_HEIGHT } from './utils/listTravelConstants'
import TravelListItemCountriesList from './TravelListItemCountriesList'
import TravelListItemDecisionMeta from './TravelListItemDecisionMeta'
import TravelListItemEngagementMetrics from './TravelListItemEngagementMetrics'
import TravelListItemSelectableOverlay from './TravelListItemSelectableOverlay'
import { createTravelListItemStyles } from './travelListItemStyles'
import {
  isLikelyWatermarked,
  extractOwnerIds,
  CARD_MEDIA_SLOT_RATIO,
  resolveTravelAuthorDisplayName,
  resolveTravelAuthorName,
} from './travelListItemHelpers'
import { getTravelCardWebCover } from './travelCardCover'
import { useCatalogCountryDictionary } from './useCatalogCountryDictionary'
import { useTravelListItemNavigation } from './useTravelListItemNavigation'
import { translate as i18nT } from '@/i18n'
import { formatRatingValue } from '@/utils/ratingHelpers'
import { resolveTravelAuthoredLocale } from '@/components/travel/details/travelAuthoredLocale'
import { getLocaleDisplayName } from '@/i18n/localeLabels'
import { webAccessibilityProps } from '@/utils/webProps'

type RememberCatalogDeparture = (
  destination: string,
  from: string,
  anchor?: HTMLAnchorElement,
) => void

let rememberCatalogArticleDeparture: RememberCatalogDeparture | null = null
if (Platform.OS === 'web') {
  void Promise.resolve(import('@/utils/catalogReturnHistory')).then((mod) => {
    rememberCatalogArticleDeparture = mod.rememberCatalogArticleDeparture
  })
}

const PLACEHOLDER_BLURHASH = 'LEHL6nWB2yk8pyo0adR*.7kCMdnj'
const EMPTY_STYLE = {} as const
const TOUCH_GHOST_CLICK_GUARD_MS = 500
const VIEW_ICON_SIZE = Platform.OS === 'web' ? 14 : 12
const FAVORITE_ICON_SIZE = Platform.OS === 'web' ? 18 : 16
const IS_WEB = Platform.OS === 'web' || typeof document !== 'undefined'
const ANDROID_RIPPLE =
  Platform.OS === 'android' ? { color: 'rgba(17,24,39,0.06)' } : undefined
const ANDROID_LIST_IMAGE_PROPS =
  Platform.OS === 'android'
    ? {
        allowDownscaling: true,
        placeholderContentFit: 'contain' as const,
      }
    : undefined

const POINTER_EVENTS_BOX_NONE = { pointerEvents: 'box-none' } as any
/**
 * Верхние слоты карточки, поднятые из якоря наружу (#1626). Отступ берётся из
 * общего токена карточки, иначе скопированное число разъехалось бы при первой
 * правке `UnifiedTravelCard`.
 *
 * Отсчёт при этом идёт от РАЗНЫХ боксов: карточка ставит свои слоты внутри
 * медиа-бокса, а поднятые обёртки — от `styles.wrap`, то есть от border-box
 * карточки. Разница — рамка карточки (1 px), поэтому пиксель-в-пиксель совпасть
 * они не обязаны; сдвинуть слоты на другой край карточки правка токена всё
 * равно не даст.
 */
/**
 * Подъём под курсором принадлежит обёртке, а не карточке: поднятые из якоря
 * кнопки карточке больше не потомки, transform её контейнера на них не
 * действует — карточка уезжала бы вверх, оставляя кнопки на месте (замерено:
 * контейнер 340 → 329 px, кнопка 362 → 362). Обёртка содержит и якорь, и
 * кнопки, поэтому переход указателя с карточки на кнопку подъём не срывает.
 *
 * DOM-hover идёт через dataSet и app/global.css: React mouseenter/mouseleave
 * считают вложенный Modal-портал частью карточки и могут оставить подъём после
 * его закрытия. CSS следует DOM-границе, общей для якоря и поднятых кнопок.
 */
const WRAP_HOVER_STYLE: ViewStyle & { '--travel-card-hover-transform': string } = {
  '--travel-card-hover-transform': CARD_HOVER_LIFT_TRANSFORM,
}

const HOISTED_SLOT_BASE: ViewStyle = {
  position: 'absolute',
  top: CARD_TOP_SLOT_INSET,
  zIndex: CARD_TOP_SLOT_Z_INDEX,
}
const HOISTED_RIGHT_SLOT_STYLE: ViewStyle = { ...HOISTED_SLOT_BASE, right: CARD_TOP_SLOT_INSET }
const HOISTED_LEFT_SLOT_STYLE: ViewStyle = { ...HOISTED_SLOT_BASE, left: CARD_TOP_SLOT_INSET }

const ANCHOR_FILL_STYLE = {
  display: 'block',
  width: '100%',
  height: '100%',
} as any

function stopEvent(e: any) {
  e?.stopPropagation?.()
  e?.preventDefault?.()
}

type Props = {
  travel: Travel
  currentUserId?: string | null
  isSuperuser?: boolean
  isMetravel?: boolean
  onDeletePress?: (id: number) => void
  onOpen?: () => void
  renderAuthorFeedback?: (onEdit: () => void) => React.ReactNode
  isFirst?: boolean
  isSingle?: boolean
  selectable?: boolean
  isSelected?: boolean
  onToggle?: () => void
  isMobile?: boolean
  cardWidth?: number
  imageHeight?: number
  viewportWidth?: number
  gridColumns?: number
  hideAuthor?: boolean
  visualVariant?: 'default' | 'home-featured'
  webTouchAction?: string
  reserveMetadata?: boolean
  isDeleting?: boolean
  /**
   * Web cover loading policy. The `eager` default assumes a VIRTUALIZED list
   * (FlashList mounts only the visible window), so a screen that lays cards out
   * with a plain `map()` must pass `lazy` — otherwise the browser starts every
   * cover at once, including rows several screens below the fold. See #1285.
   * The catalog list passes a per-index policy instead (initial first row
   * `eager`; everything else — including first-row remounts after the user has
   * scrolled — `lazy`), so fast flings don't start cover requests that the
   * recycler's next `src` swap immediately cancels. See #1400.
   */
  mediaLoading?: 'lazy' | 'eager'
  /** #3625: адрес отфильтрованной выдачи для `returnTo` на карточке каталога. */
  resultsReturnPath?: string | null
  nameCardActions?: boolean
  /** Public search only: distinguish the authored title language from UI locale. */
  showAuthoredLocale?: boolean
}

function TravelListItem({
  travel,
  currentUserId,
  isSuperuser,
  isMetravel = false,
  onDeletePress,
  onOpen,
  renderAuthorFeedback,
  isFirst = false,
  isSingle = false,
  selectable = false,
  isSelected = false,
  onToggle,
  isMobile = false,
  cardWidth,
  imageHeight,
  viewportWidth,
  hideAuthor = false,
  visualVariant = 'default',
  webTouchAction,
  reserveMetadata = false,
  isDeleting = false,
  mediaLoading = 'eager',
  resultsReturnPath = null,
  nameCardActions = false,
  showAuthoredLocale = false,
}: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createTravelListItemStyles(colors), [colors])
  const { countries: countryDictionary, locale } = useCatalogCountryDictionary()

  const {
    id,
    slug,
    travel_image_thumb_url: thumbUrl,
    name,
    countryName = '',
    userName,
    countUnicIpView = 0,
  } = travel

  const isDraft = isTravelDraft(travel)
  const discloseAuthoredLocale = showAuthoredLocale && !isDraft
  const authoredLocale = discloseAuthoredLocale ? resolveTravelAuthoredLocale(travel) : undefined
  const authoredLocaleNotice = !discloseAuthoredLocale ? null : authoredLocale === locale ? null
    : authoredLocale
      ? i18nT('travel:components.travel.details.contentLocaleNotice', { language: getLocaleDisplayName(authoredLocale) })
      : i18nT('travel:components.listTravel.TravelListItem.contentLocaleUnknown')
  const rawTitle = name?.trim() || ''
  // The backend's generated draft sentinel is not a user-facing name. Do not
  // rewrite the Travel model, slug, ID or editor navigation.
  const isUnnamedDraft = isDraft && rawTitle.startsWith('__draft_placeholder__name__-')
  const title = (!isUnnamedDraft && rawTitle) || i18nT('travel:common.untitled')
  const actionContext = isUnnamedDraft ? `${title} (#${id})` : title
  const namedAction = (label: string) => nameCardActions ? `${label}: ${actionContext}` : label
  const views = Number(countUnicIpView) || 0
  const viewsFormatted = formatViewCount(views)
  const showViews = shouldShowViewCount(views, { isOwner: Boolean(renderAuthorFeedback) })
  const travelKey = slug?.trim() || String(id)
  // The author sees every publication status as an icon on the card itself;
  // other viewers only ever meet the draft chip (#2836).
  const authorStatus = renderAuthorFeedback ? resolveTravelModerationFeedback(travel).status : undefined
  const cardTestId = selectable
    ? `travel-card-selectable-${travelKey}`
    : `travel-card-${travelKey}`

  const authorName = useMemo(
    () => resolveTravelAuthorName(travel, userName),
    [travel, userName],
  )
  const authorDisplayName = useMemo(
    () => resolveTravelAuthorDisplayName(authorName),
    [authorName],
  )

  const ownerIds = useMemo(() => extractOwnerIds(travel), [travel])
  const authorUserId = ownerIds[0] || null
  const safetyRef = useMemo(() => makeContentRef('travel', id, authorUserId), [id, authorUserId])

  const canEdit = useMemo(() => {
    if (isSuperuser) return true
    if (!currentUserId || !ownerIds.length) return false
    return ownerIds.includes(String(currentUserId).trim())
  }, [isSuperuser, currentUserId, ownerIds])

  const travelUrl = useMemo(
    () =>
      isDraft
        ? `/travel/${id}`
        :
      resolveTravelUrl({
        id: Number(id) || 0,
        slug,
        url: typeof (travel as any)?.url === 'string' ? (travel as any).url : undefined,
      } as any),
    [id, isDraft, slug, travel],
  )

  const {
    navigationUrl,
    returnToPath,
    handlePress,
    usesDocumentNavigation,
    isNavigable,
  } = useTravelListItemNavigation({
    travelUrl,
    isMetravel,
    selectable,
    onToggle,
    resultsReturnPath,
  })

  const countries = useMemo(
    () =>
      localizeCountryNameList(countryName, countryDictionary, locale)
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
    [countryDictionary, countryName, locale],
  )

  const engagementStats = travel.engagementStats
  const hasEngagementStats = hasAnyTravelEngagementStats(engagementStats)

  const effectiveWidth =
    typeof cardWidth === 'number'
      ? cardWidth
      : typeof viewportWidth === 'number'
        ? viewportWidth
        : isMobile
          ? 375
          : 1024

  const responsiveValues = useMemo(
    () => getResponsiveCardValues(effectiveWidth),
    [effectiveWidth],
  )

  const coverMedia = travel.media?.cover ?? null
  const coverPlaceholder = useMemo(
    () => getMediaPlaceholderData(coverMedia),
    [coverMedia],
  )
  const baseCoverSlotHeight =
    typeof imageHeight === 'number' ? imageHeight : TRAVEL_CARD_IMAGE_HEIGHT

  // #1487 (пересмотр 2026-08-24): медиа-слот карточки ЕДИНЫЙ квадратный —
  // владелец требует ровную сетку одинаковых карточек, поэтому слот не следует
  // пропорциям конкретной обложки (первый заход так делал и ломал выравнивание
  // рядов каталога). Квадрат — мода прод-обложек (80% — 1:1): на них поле 0%,
  // остаток летербоксится заливкой `dominant_color` (см. CARD_MEDIA_SLOT_RATIO).
  // `imageHeight === 0` по-прежнему прячет медиа-бокс целиком.
  const coverSlotRatio = baseCoverSlotHeight === 0 ? null : CARD_MEDIA_SLOT_RATIO

  // Оценка ширины карточки, когда сетка не сообщила её явно. Она обязана быть
  // оценкой СВЕРХУ: занижение делает ландшафтную обложку мылом (см.
  // `resolveCoverSlotGeometry`).
  //
  // #1487: прежняя константа 480 для `home-featured` перестала быть оценкой
  // сверху. Она держалась на том, что квадратную обложку в ландшафтном боксе
  // ограничивала ВЫСОТА (замер прода: рисовалось 316 px), — адаптивный слот это
  // ограничение снял, и крупная карточка редакционной сетки рисуется на все
  // 643 px, то есть 480 стало занижением и мылом при DPR 1. Общая ветка даёт
  // потолок 720 на desktop (редакционный контейнер упирается в ~1170 px, значит
  // крупная карточка 7/12 ≈ 643) и ширину вьюпорта на мобильном bento.
  const coverSlotWidth =
    typeof cardWidth === 'number'
      ? cardWidth
      : Math.min(effectiveWidth, isMobile ? 640 : 720)

  // Высота слота — производная от его пропорций, а не входной константы: именно
  // её видит `resolveCoverSlotGeometry`, иначе ступень srcSet считалась бы по
  // прежнему ландшафтному боксу и квадратная обложка получила бы мыло.
  const coverSlotHeight =
    coverSlotRatio != null && coverSlotWidth > 0
      ? coverSlotWidth / coverSlotRatio
      : baseCoverSlotHeight

  const coverMediaResponsiveSource = useMemo(
    () => IS_WEB
      ? getTravelCardWebCover(coverMedia, coverSlotWidth, coverSlotHeight, cardWidth, isMobile)
      : null,
    [cardWidth, coverMedia, coverSlotHeight, coverSlotWidth, isMobile],
  )

  const lastSelectableTouchAtRef = useRef(0)

  const handleAuthorPress = useCallback(
    (e?: any) => {
      if (!authorUserId) return
      stopEvent(e)
      router.push(routes.user(authorUserId))
    },
    [authorUserId],
  )

  const handleSelectableWebActivate = useCallback(
    (event: any, source: 'click' | 'touch' | 'key' = 'click') => {
      const now = Date.now()
      if (source === 'click' && now - lastSelectableTouchAtRef.current < TOUCH_GHOST_CLICK_GUARD_MS) {
        stopEvent(event)
        return
      }
      if (source === 'touch') lastSelectableTouchAtRef.current = now
      stopEvent(event)
      handlePress()
    },
    [handlePress],
  )

  const handleEdit = useCallback(
    (e?: any) => {
      stopEvent(e)
      router.push(appendReturnToParam(`/travel/${id}`, returnToPath) as any)
    },
    [id, returnToPath],
  )

  const handleDelete = useCallback(
    (e?: any) => {
      stopEvent(e)
      onDeletePress?.(id)
    },
    [id, onDeletePress],
  )

  const handleAnchorClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!isNavigable) return
      e.stopPropagation()
      // Alt+click can save the linked page instead of opening the route.
      if (!e.defaultPrevented && e.button === 0 && !e.altKey) onOpen?.()
      const openInNewWindow =
        e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey
      if (!openInNewWindow && !e.defaultPrevented && !usesDocumentNavigation && resultsReturnPath
        && !e.currentTarget.download && (!e.currentTarget.target || e.currentTarget.target === '_self')) {
        rememberCatalogArticleDeparture?.(e.currentTarget.href, resultsReturnPath, e.currentTarget)
      }
      if (openInNewWindow || usesDocumentNavigation) return
      e.preventDefault()
      handlePress()
    },
    [isNavigable, handlePress, onOpen, resultsReturnPath, usesDocumentNavigation],
  )

  const handleAnchorKeyDown = useCallback(
    (e: any) => {
      if (!isNavigable || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey
        || (usesDocumentNavigation && e.key === 'Enter')) return
      if (e.key === 'Enter' || e.key === ' ') {
        const anchor = e.currentTarget as HTMLAnchorElement | null
        if (anchor?.download || (anchor?.target && anchor.target !== '_self')) return
        if (!usesDocumentNavigation && resultsReturnPath && anchor?.href) {
          rememberCatalogArticleDeparture?.(anchor.href, resultsReturnPath, anchor)
        }
        e.preventDefault()
        onOpen?.()
        handlePress()
      }
    },
    [isNavigable, handlePress, onOpen, resultsReturnPath, usesDocumentNavigation],
  )

  const ordinaryDistanceOrigin = useTravelCardDistanceOrigin()
  const radiusDistanceOrigin = useContext(CatalogRadiusCardOriginContext)
  const distanceOrigin = radiusDistanceOrigin ?? ordinaryDistanceOrigin
  const decisionMeta = buildTravelCardDecisionMeta({
    numberDays: travel.number_days,
    monthTags: IS_WEB && resultsReturnPath !== null ? travel.month : undefined,
    lat: travel.lat,
    lng: travel.lng,
    origin: distanceOrigin,
    matchedPoints: travel.matched_points,
    matchReason: travel.match_reason,
  })

  const verifiedTrack = hasVerifiedTrackBadge(travel.has_verified_track)
  const verifiedTrackLabel = i18nT('travel:components.listTravel.utils.filterGroups.verifiedTrackYes')
  // #4629's full authored-language notice is the same fact as #5252's
  // compact source-language badge: render one, and none for a card in the UI language.
  const sourceLanguage = authoredLocaleNotice || travel.content_locale === locale ? undefined : contentLocaleLabel(travel.content_locale)
  const badges = travelCompanionBadges(travel.companions)
  const cardLabel =
    i18nT('travel:components.listTravel.TravelListItem.a11yTitle', { value1: title }) +
    (authorStatus !== undefined
      ? i18nT('travel:components.listTravel.TravelListItem.status_value1', { value1: i18nT(travelDisplayStatusLabelKey(authorStatus)) })
      : isDraft ? i18nT('travel:components.listTravel.TravelListItem.status_chernovik_a0df151f') : '') +
    (countries.length ? i18nT('travel:components.listTravel.TravelListItem.strany_value1_755975ff', { value1: countries.join(', ') }) : '') +
    (decisionMeta.duration ? i18nT('travel:components.listTravel.TravelListItem.dlitelnost_value1', { value1: decisionMeta.duration }) : '') +
    (decisionMeta.distance ? i18nT('travel:components.listTravel.TravelListItem.rasstoyanie_value1', { value1: decisionMeta.distance }) : '') +
    (decisionMeta.distanceBasis ? `. ${decisionMeta.distanceBasis}` : '') +
    (decisionMeta.months ? `. ${decisionMeta.months}` : '') +
    (verifiedTrack ? `. ${verifiedTrackLabel}` : '') +
    (sourceLanguage ? `. ${i18nT('travel:components.listTravel.utils.filterGroups.contentLanguage')}: ${sourceLanguage}` : '') +
    (decisionMeta.match ? `. ${decisionMeta.match.label}${decisionMeta.match.more ? ` ${decisionMeta.match.more}` : ''}` : '') +
    (decisionMeta.searchMatchReason ? `. ${decisionMeta.searchMatchReason}` : '') +
    (showViews ? i18nT('travel:components.listTravel.TravelListItem.prosmotrov_value1_aadc926b', { value1: viewsFormatted }) : '') +
    (authoredLocaleNotice ? `. ${authoredLocaleNotice}` : '')

  const a11yLabel = withCompanionLabels(cardLabel, badges)
  const hasAuthorMeta = !hideAuthor && authorDisplayName !== ''
  const hasRating = travel.rating != null && travel.rating > 0
  const selectableWebHandlers = useMemo(() => {
    if (!IS_WEB || !selectable) return EMPTY_STYLE as any
    return {
      role: 'checkbox',
      tabIndex: 0 as const,
      'aria-checked': isSelected,
      'aria-label': a11yLabel,
      onClick: (e: any) => handleSelectableWebActivate(e, 'click'),
      onTouchStart: (e: any) => e.stopPropagation?.(),
      onTouchEnd: (e: any) => handleSelectableWebActivate(e, 'touch'),
      onKeyDown: (e: any) => {
        if (e.key === 'Enter' || e.key === ' ') handleSelectableWebActivate(e, 'key')
      },
      onMouseDown: (e: any) => e.stopPropagation?.(),
    } as any
  }, [selectable, isSelected, a11yLabel, handleSelectableWebActivate])

  const nativeCardProps = IS_WEB
    ? undefined
    : {
        onPress: handlePress,
        android_ripple: ANDROID_RIPPLE,
        accessibilityState: selectable ? { selected: isSelected } : undefined,
        accessibilityLabel: decisionMeta.match || decisionMeta.searchMatchReason || badges.length || sourceLanguage || authoredLocaleNotice || verifiedTrack ? a11yLabel : undefined,
        accessibilityRole: 'button' as const,
        accessibilityHint: selectable
          ? i18nT('travel:components.listTravel.TravelListItem.dvoynoe_nazhatie_dlya_vybora_9401c531')
          : i18nT('travel:components.listTravel.TravelListItem.dvoynoe_nazhatie_dlya_prosmotra_detaley_480a446a'),
      }

  const selectableOverlay = selectable ? (
    <TravelListItemSelectableOverlay
      isWeb={IS_WEB}
      isSelected={isSelected}
      handlePress={handlePress}
      handleSelectableWebActivate={handleSelectableWebActivate}
      styles={styles}
      colors={{ textOnPrimary: colors.textOnPrimary }}
    />
  ) : null

  // Карточка на web целиком завёрнута в настоящий `<a>`. Кнопки действий и
  // админ-кнопки поэтому поднимаются из карточки наружу — интерактивный контент
  // внутри ссылки невалиден по HTML и ломает Tab-порядок (#1626). В selectable-
  // режиме и на нативе якоря нет, слоты остаются на своём месте в карточке.
  const hoistsActionsOutOfAnchor = IS_WEB && !selectable
  const wrapOwnsHover = hoistsActionsOutOfAnchor && !isMobile

  const rightTopSlot = (
    <View
      style={[styles.favoriteButtonContainer, POINTER_EVENTS_BOX_NONE, { flexDirection: 'column', gap: 6 }]}
      {...(IS_WEB && {
        // Именно `dataSet`, а не сырой `data-card-action`: react-native-web
        // переносит в DOM только его, а сырой атрибут на `View` до разметки не
        // доходит вовсе — маркер, который читает `closest('[data-card-action]')`,
        // молча отсутствовал.
        dataSet: { cardAction: 'true' },
        onClick: stopEvent,
        onMouseDown: (e: any) => e.stopPropagation(),
      })}
    >
      <FavoriteButton
        variant="overlay"
        nameInWebAccessibility={IS_WEB && (nameCardActions || resultsReturnPath !== null)}
        id={id}
        type="travel"
        title={title}
        imageUrl={thumbUrl}
        url={travelUrl}
        country={countries[0]}
        size={FAVORITE_ICON_SIZE}
      />
      <TravelStatusButton
        travelId={id}
        travelTitle={title}
        travelUrl={travelUrl}
        travelImageUrl={thumbUrl}
        travelCountry={countries[0]}
        travelYear={travel.year}
        travelMonthName={travel.monthName}
        nameInWebAccessibility={IS_WEB && (nameCardActions || resultsReturnPath !== null)}
        compact
      />
    </View>
  )

  const adminIconSize = 14

  const leftTopSlot = canEdit ? (
    <View
      style={[
        styles.adminActionsContainer,
        isMobile && styles.adminActionsContainerMobile,
      ]}
      testID="admin-actions"
    >
      <CardActionPressable
        accessibilityLabel={namedAction(i18nT('travel:components.listTravel.TravelListItem.redaktirovat_2e33442a'))}
        title={i18nT('travel:components.listTravel.TravelListItem.redaktirovat_2e33442a')}
        onPress={handleEdit}
        style={[styles.adminBtn, isMobile && styles.adminBtnMobile]}
        disabled={isDeleting}
        accessibilityState={{ disabled: isDeleting }}
      >
        <Feather name="edit-2" size={adminIconSize} color={colors.text} />
      </CardActionPressable>
      {typeof onDeletePress === 'function' ? (
        <>
          <View style={[styles.adminDivider, isMobile && styles.adminDividerMobile]} />
          <CardActionPressable
            accessibilityLabel={namedAction(isDeleting ? i18nT('travel:components.listTravel.TravelListItem.marshrut_udalyaetsya_0d0bf1c2') : i18nT('common:action.delete'))}
            title={isDeleting ? i18nT('travel:components.listTravel.TravelListItem.udalyaetsya_6e5041bf') : i18nT('common:action.delete')}
            onPress={handleDelete}
            style={[styles.adminBtn, isMobile && styles.adminBtnMobile]}
            testID="delete-button"
            disabled={isDeleting}
            accessibilityState={{ disabled: isDeleting, busy: isDeleting }}
          >
            {isDeleting ? (
              <ActivityIndicator size="small" color={colors.danger} />
            ) : (
              <Feather name="trash-2" size={adminIconSize} color={colors.danger} />
            )}
          </CardActionPressable>
        </>
      ) : null}
    </View>
  ) : selectable ? null : (
    <ContentSafetyActions contentRef={safetyRef} authorName={authorDisplayName} appearance="surface" testID={`travel-card-${travelKey}-safety-menu`} testIDPrefix="travel-card-safety" />
  )

  // On narrow cards the meta row only has room for the country and compact badges.
  // Author is lower-priority in grid cards, while views always live on the media
  // overlay so text groups never collide in the card footer.
  const compactMeta =
    isMobile ||
    (IS_WEB && typeof cardWidth === 'number' && cardWidth < 420)

  const topRowItems: React.ReactNode[] = []
  const showAuthorMeta = !compactMeta && hasAuthorMeta
  if (countries.length > 0) {
    topRowItems.push(
      <TravelListItemCountriesList
        key="countries"
        countries={countries}
        styles={styles}
        iconColor={colors.textSecondary}
        besideAuthor={showAuthorMeta}
      />,
    )
  }
  if (showAuthorMeta) {
    if (countries.length > 0) {
      topRowItems.push(<View key="author-dot" style={styles.metaDot} />)
    }
    topRowItems.push(
      IS_WEB ? (
        <View
          key="author"
          onClick={handleAuthorPress as any}
          style={{
            flexShrink: 1,
            minWidth: 0,
            // 44px touch target: расширяем зону нажатия, не меняя визуальный layout
            paddingVertical: 13,
            marginVertical: -13,
            paddingHorizontal: 8,
            marginHorizontal: -8,
          }}
          {...(authorUserId
            ? ({
                role: 'button',
                tabIndex: 0,
                'aria-label': i18nT('travel:components.listTravel.TravelListItem.otkryt_profil_avtora_value1_8eda31f4', { value1: authorDisplayName }),
              } as any)
            : null)}
        >
          <Text style={styles.metaTxt} numberOfLines={1}>
            {authorDisplayName}
          </Text>
        </View>
      ) : (
        <Pressable
          key="author"
          onPress={handleAuthorPress}
          hitSlop={{ top: 13, bottom: 13, left: 8, right: 8 }}
          style={({ pressed }) => [
            { flexShrink: 1, minWidth: 0 },
            pressed && authorUserId ? { opacity: 0.85 } : null,
          ]}
          accessibilityRole="button"
          accessibilityLabel={i18nT('travel:components.listTravel.TravelListItem.avtor_value1_1e39f2a9', { value1: authorDisplayName })}
        >
          <Text style={styles.metaTxt} numberOfLines={1}>
            {authorDisplayName}
          </Text>
        </Pressable>
      ),
    )
  }
  // Views are shown directly on the media for both web and native cards.
  const showViewsOverlay = showViews && !selectable
  const viewsOverlaySlot = showViewsOverlay ? (
    <View style={styles.viewsOverlayBadge} testID="views-overlay" pointerEvents="none">
      <Feather name="eye" size={VIEW_ICON_SIZE} color={colors.textOnDark} />
      <Text style={styles.viewsOverlayText} numberOfLines={1}>
        {viewsFormatted}
      </Text>
    </View>
  ) : null

  // On compact/mobile cards the meta-row author is hidden, so surface the author
  // as a media overlay in the bottom-left corner — paired with the views badge —
  // without growing the card. Desktop keeps the tappable author link in the row.
  const showAuthorOverlay = compactMeta && hasAuthorMeta && !selectable
  const authorOverlaySlot = showAuthorOverlay ? (
    <View style={styles.authorOverlayBadge} testID="author-overlay" pointerEvents="none">
      <Feather name="user" size={VIEW_ICON_SIZE} color={colors.textOnDark} />
      <Text style={styles.authorOverlayText} numberOfLines={1}>
        {authorDisplayName}
      </Text>
    </View>
  ) : null

  const hasSecondaryMeta =
    badges.length > 0 ||
    Boolean(sourceLanguage) ||
    verifiedTrack ||
    topRowItems.length > 0 ||
    isDraft ||
    authorStatus !== undefined ||
    hasEngagementStats ||
    hasRating

  const secondaryMetaSlot = hasSecondaryMeta ? (
    <View style={styles.metaRow}>
      <View style={styles.inlineMetaGroup}>{topRowItems}</View>
      <View style={styles.metaBadgesRow}>
        <TravelCompanionBadges badges={badges} color={colors.textSecondary} />
        {verifiedTrack ? <Text style={styles.metaTxt} numberOfLines={1} testID="travel-verified-track" accessibilityLabel={verifiedTrackLabel}>{verifiedTrackLabel}</Text> : null}
        {sourceLanguage ? <Text style={styles.metaTxt} numberOfLines={1} testID="travel-original-language"
          accessibilityLabel={`${i18nT('travel:components.listTravel.utils.filterGroups.contentLanguage')}: ${sourceLanguage}`}>{sourceLanguage}</Text> : null}
        {authorStatus !== undefined
          ? <TravelPublicationStatusChip status={authorStatus} iconOnly testID="publication-status-icon" />
          : isDraft ? <TravelPublicationStatusChip status="draft" compact testID="draft-status-badge" /> : null}

        {hasEngagementStats && (
          <TravelListItemEngagementMetrics
            engagementStats={engagementStats}
            styles={styles}
            iconColor={colors.textMuted}
          />
        )}
        {hasRating && (
          <View style={styles.metaRating} testID="rating-meta">
            <Text style={styles.metaRatingStar}>★</Text>
            <Text style={styles.metaRatingValue}>{formatRatingValue(travel.rating!)}</Text>
          </View>
        )}
      </View>
    </View>
  ) : null

  const contentSlot = (
    <View style={[styles.contentStack, reserveMetadata && styles.reservedMetadataStack]}>
      <Text style={styles.titleInline} numberOfLines={2} ellipsizeMode="tail"
        {...(IS_WEB && discloseAuthoredLocale && rawTitle && !rawTitle.startsWith('__draft_placeholder__name__-')
          ? webAccessibilityProps({ lang: authoredLocale ?? '' }) : {})}>
        {title}
      </Text>
      {authoredLocaleNotice ? <Text style={styles.metaTxt} testID="card-authored-locale">{authoredLocaleNotice}</Text> : null}
      {isUnnamedDraft && canEdit ? (
        <Text style={styles.metaTxt} numberOfLines={1}>{i18nT('travel:components.travel.TravelWizardStepBasic.zapolnite_nazvanie_dcc2bb40')}</Text>
      ) : null}
      <TravelListItemDecisionMeta meta={decisionMeta} styles={styles} iconColor={colors.textSecondary} />
      {secondaryMetaSlot}
    </View>
  )

  const cardStyle = [
    styles.card,
    visualVariant === 'home-featured' && styles.cardHomeFeatured,
    isDeleting && ({ opacity: 0.6 } as any),
    IS_WEB && ({ height: renderAuthorFeedback ? 'auto' : '100%' } as any),
    IS_WEB && ({ borderRadius: responsiveValues.borderRadius } as any),
    globalFocusStyles.focusable,
    Platform.OS === 'android' && styles.androidOptimized,
    isSingle && styles.single,
    selectable && isSelected && styles.selected,
  ]

  const card = (
    <UnifiedTravelCard
      title={title}
      imageUrl={thumbUrl && !isLikelyWatermarked(thumbUrl) ? thumbUrl : null}
      onPress={handlePress}
      width={IS_WEB ? undefined : cardWidth}
      mediaFit="contain"
      visualVariant={visualVariant === 'home-featured' ? 'featured' : 'default'}
      heroTitleOverlay={false}
      testID={cardTestId}
      style={cardStyle}
      imageHeight={baseCoverSlotHeight}
      mediaAspectRatio={coverSlotRatio ?? undefined}
      mediaSlotWidth={coverSlotWidth}
      contentPosition="belowMedia"
      contentContainerStyle={styles.cardContentContainer}
      insetMedia={false}
      leftTopSlot={hoistsActionsOutOfAnchor ? null : leftTopSlot}
      rightTopSlot={hoistsActionsOutOfAnchor || selectable ? null : rightTopSlot}
      bottomLeftSlot={authorOverlaySlot}
      bottomRightSlot={viewsOverlaySlot}
      containerOverlaySlot={selectableOverlay}
      contentSlot={contentSlot}
      webHoverScale={!wrapOwnsHover && !isMobile && IS_WEB}
      webAsView={IS_WEB}
      webNavigationOwner={IS_WEB && !selectable ? 'external' : undefined}
      webPressableProps={IS_WEB && selectable ? selectableWebHandlers : undefined}
      webTouchAction={webTouchAction ?? (selectable ? 'manipulation' : undefined)}
      nativePressScaleEnabled={Platform.OS !== 'android'}
      mediaProps={{
        placeholderBlurhash:
          coverPlaceholder.blurhash ??
          (coverPlaceholder.dominantColor ? undefined : PLACEHOLDER_BLURHASH),
        placeholderColor: coverPlaceholder.dominantColor,
        // Backend data placeholders add no request. Old payloads keep the shared
        // local fallback instead of reviving a second per-card LQIP URL (#1111).
        blurBackground: true,
        allowCriticalWebBlur: IS_WEB,
        // Keep the stable media box visible until the sharp candidate has decoded.
        // This removes the blur -> progressive image flash during fast scrolling
        // and also forces the web backdrop onto the shared <img srcSet> path.
        revealOnLoadOnly: IS_WEB,
        // A web FlashList slot keeps one <img> mounted and rewrites its source.
        // Once a recycled lazy cover enters the browser's native-lazy band,
        // retain it until completion so a 50 ms source swap cannot abort it (#1400).
        retainWebRequestOnRecycle: IS_WEB && mediaLoading === 'lazy',
        recyclingKey: travelKey,
        priority: IS_WEB ? (isFirst ? 'high' : 'low') : 'normal',
        // FlashList mounts only the visible rows plus a short draw-distance, so
        // there `eager` stays bounded to that window and starts the request early
        // enough to finish decoding before the user reaches the row. A plain
        // non-virtualized `map()` layout has no such ceiling — that screen must
        // pass `mediaLoading="lazy"` instead. See #1285.
        loading: IS_WEB ? mediaLoading : 'lazy',
        transition: Platform.OS === 'android' ? 0 : undefined,
        imageProps: ANDROID_LIST_IMAGE_PROPS,
        showLoadingIndicator: Platform.OS !== 'android',
        webResponsiveSource: coverMediaResponsiveSource,
      }}
      {...nativeCardProps}
    />
  )

  const wrappedCard =
    hoistsActionsOutOfAnchor ? (
      <a
        href={isNavigable ? navigationUrl : undefined}
        style={visualVariant === 'home-featured' ? ANCHOR_FILL_STYLE : (EMPTY_STYLE as any)}
        data-testid="travel-card-link"
        data-catalog-card-key={resultsReturnPath ? travelKey : undefined}
        role={isNavigable ? undefined : 'group'}
        tabIndex={isNavigable ? undefined : -1}
        aria-label={a11yLabel}
        aria-disabled={!isNavigable}
        onClick={handleAnchorClick}
        onAuxClick={onOpen && isNavigable ? (event) => {
          if (event.button === 1) onOpen()
        } : undefined}
        onKeyDown={handleAnchorKeyDown}
      >
        {card}
      </a>
    ) : (
      card
    )

  return (
    <HiddenContentGate contentRef={safetyRef} style={[styles.wrap, renderAuthorFeedback && { height: 'auto', flexGrow: 1 }]}>
      <View
        style={[
          renderAuthorFeedback ? [styles.wrap, { height: 'auto', flexGrow: 1 }] : styles.wrap,
          IS_WEB && typeof cardWidth === 'number' && { width: '100%' },
          wrapOwnsHover && WRAP_HOVER_STYLE,
        ]}
        {...(wrapOwnsHover && {
          dataSet: { travelCardHover: 'true' },
        })}
      >
        {wrappedCard}
        {/*
          Кнопки карточки живут СНАРУЖИ якоря, а не внутри него (#1626): внутри
          `<a>` они давали три остановки Tab на карточку вместо одной и невалидную
          по HTML вложенность интерактивного контента в ссылку. Обёртка не ловит
          указатель (`box-none`), поэтому клик мимо кнопок по-прежнему достаётся
          ссылке под ней.
        */}
        {hoistsActionsOutOfAnchor && leftTopSlot ? (
          <View style={HOISTED_LEFT_SLOT_STYLE} pointerEvents="box-none">
            {leftTopSlot}
          </View>
        ) : null}
        {hoistsActionsOutOfAnchor && rightTopSlot ? (
          <View style={HOISTED_RIGHT_SLOT_STYLE} pointerEvents="box-none">
            {rightTopSlot}
          </View>
        ) : null}
        {renderAuthorFeedback?.(handleEdit)}
      </View>
    </HiddenContentGate>
  )
}

function areEqual(prev: Props, next: Props) {
  // React Query keeps travel object references stable across renders, so a
  // changed reference means the underlying data changed — re-render rather than
  // diffing an allowlist that silently drops slug/companions/year/user/etc.
  if (prev.travel !== next.travel) return false
  return (
    prev.currentUserId === next.currentUserId &&
    prev.onToggle === next.onToggle &&
    prev.onOpen === next.onOpen &&
    prev.onDeletePress === next.onDeletePress &&
    prev.renderAuthorFeedback === next.renderAuthorFeedback &&
    prev.isSuperuser === next.isSuperuser &&
    prev.isMetravel === next.isMetravel &&
    prev.isFirst === next.isFirst &&
    prev.isSingle === next.isSingle &&
    prev.selectable === next.selectable &&
    prev.isSelected === next.isSelected &&
    prev.visualVariant === next.visualVariant &&
    prev.hideAuthor === next.hideAuthor &&
    prev.isMobile === next.isMobile &&
    prev.cardWidth === next.cardWidth &&
    prev.imageHeight === next.imageHeight &&
    prev.viewportWidth === next.viewportWidth &&
    prev.gridColumns === next.gridColumns &&
    prev.mediaLoading === next.mediaLoading &&
    prev.resultsReturnPath === next.resultsReturnPath &&
    prev.nameCardActions === next.nameCardActions &&
    prev.showAuthoredLocale === next.showAuthoredLocale &&
    prev.webTouchAction === next.webTouchAction &&
    prev.reserveMetadata === next.reserveMetadata &&
    prev.isDeleting === next.isDeleting
  )
}

export default memo(TravelListItem, areEqual)
