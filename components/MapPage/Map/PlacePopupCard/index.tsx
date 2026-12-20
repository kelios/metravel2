import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { LinearGradient } from 'expo-linear-gradient';
import type { ThemedColors } from '@/hooks/useTheme';
import ImageCardMedia from '@/components/ui/ImageCardMedia';
import CardActionPressable from '@/components/ui/CardActionPressable';
import ActionListSheet, { type ActionListSheetItem } from '@/components/ui/ActionListSheet';
import RelatedTravelActionStack from '@/components/travel/RelatedTravelActionStack'
import type { PlaceSaveHeart } from '@/components/places/PlaceSaveHeartButton'
import PlaceRatingSection from '@/components/places/PlaceRatingSection';
import { SEMANTIC_ACTION_ICON } from '@/components/navigation/navigationActionMeta';
import { getOptimalImageWidth, optimizeImageUrl } from '@/utils/imageOptimization';
import { getPopupTooltips } from './constants';
import FullscreenImageViewer from './FullscreenImageViewer';
import FullscreenPopupOverlay from './FullscreenPopupOverlay';
import { stopWebPopupEvent } from './domEvents';
import { usePopupDomGuard } from './usePopupDomGuard';
import { usePopupLayout } from './usePopupLayout';
import { usePopupActions } from './usePopupActions';
import { getPlacePopupCoordinate, getPlacePopupSubtitle } from './placePopupModel';
import PlaceSourcePager, { usePlaceSourceSwipeHandlers } from './PlaceSourcePager';
import { translate as i18nT } from '@/i18n'
import { webTitleRef } from '@/utils/webProps'

// Static dark frost for the hero caption (no live backdrop blur on mobile —
// recomposites the map region, CLAUDE.md arch #2). Theme-invariant over photos.
const CAPTION_GRADIENT_COLORS = [
  'rgba(15,23,42,0)',
  'rgba(15,23,42,0.55)',
  'rgba(15,23,42,0.9)',
] as const;
const CAPTION_GRADIENT_LOCATIONS = [0, 0.45, 1] as const;

type Props = {
  title: string;
  /** Optional editorial language markup supplied by the owning feature. */
  renderText?: (text: string) => React.ReactNode;
  subtitle?: string | null;
  placeDescription?: string | null;
  imageUrl?: string | null;
  categoryLabel?: string | null;
  coord?: string | null;
  drivingDistanceMeters?: number | null;
  drivingDurationSeconds?: number | null;
  isDrivingLoading?: boolean;
  onOpenArticle?: () => void;
  articleHref?: string | null;
  relatedTravelUrl?: string | null;
  /** Id статьи `relatedTravelUrl` из API (#1960) — стек не запрашивает её по slug. */
  relatedTravelId?: number | null;
  /**
   * Превью связанной статьи для ♥/статуса. Отделено от `imageUrl`: у места с
   * несколькими материалами hero меняется при перелистывании, а сохраняется
   * всегда `relatedTravelUrl`, и в избранное должно уходить ЕГО фото, а не
   * снимок из чужого материала. По умолчанию — hero (одиночная карточка).
   */
  relatedTravelImageUrl?: string | null;
  relatedTravelCountry?: string | null;
  relatedTravelCity?: string | null;
  onCopyCoord?: () => void;
  onShareTelegram?: () => void;
  onOpenGoogleMaps?: () => void;
  onOpenAppleMaps?: () => void;
  onOpenOrganicMaps?: () => void;
  onOpenWaze?: () => void;
  onOpenYandexMaps?: () => void;
  onOpenYandexNavi?: () => void;
  onOpenOpenStreetMap?: () => void;
  onAddPoint?: () => void;
  onBuildRoute?: () => void;
  /**
   * #3583 — режим «Маршрут» на `/map`: место становится стартом (`start`) или
   * финишем (`end`). Занимает слот «Маршрут от меня», ряд действий не растёт.
   */
  routeEndpointAction?: { kind: 'start' | 'end'; onPress: () => void };
  extraActions?: Array<{
    key: string;
    label: string;
    icon: React.ComponentProps<typeof Feather>['name'];
    onPress: () => void;
    accessibilityLabel?: string;
    tooltip?: string;
  }>;
  suppressFallbackPrimaryAction?: boolean;
  /**
   * #FIX-3 — surface «Поделиться» as a small icon in the title row (next to the
   * share/utility area) instead of inside the navigation sheet. Telegram is a share
   * action, not a map-app, so it no longer belongs in «Навигация и действия». Used
   * by the native bottom card; also drives the native nav ActionListSheet + the
   * coherence relayout (hero-corner ♥, full-width status).
   */
  shareInActionRow?: boolean;
  addDisabled?: boolean;
  isAdding?: boolean;
  /**
   * #334 — the point is already in the user's «Мои точки» collection. Drives the
   * filled ♥ (PlaceSaveHeartButton); the actual remove is wired by the caller via
   * `onAddPoint`, which toggles save/un-save.
   */
  isSaved?: boolean;
  width?: number;
  imageHeight?: number;
  compactLayout?: boolean;
  fullscreenOnMobile?: boolean;
  /**
   * Mobile bottom-sheet split (web): render a FIXED hero photo header with the
   * caption/actions in a separate scrollable region below, so expanding «Ещё»
   * scrolls the text UNDER a still photo (the photo never jerks). Used by
   * `MapPlaceBottomCard`; desktop Leaflet popup / native keep the stacked layout.
   */
  bottomSheetSplit?: boolean;
  fullscreenTopInset?: number;
  fullscreenBottomInset?: number;
  /**
   * Desktop Leaflet popup split (web): same FIXED hero photo header + scrollable
   * caption/actions as `bottomSheetSplit`, but the popup has NO fixed outer height
   * (content-driven, capped by CSS max-height). So the hero keeps its NATURAL height
   * (`flexShrink:0`) instead of a percentage — only the lower region scrolls when
   * «Ещё» expands, the photo stays pinned, and the popup box stays capped so Leaflet
   * never re-pans. Used by the desktop MapPage popup; mobile uses `bottomSheetSplit`.
   */
  popupSplit?: boolean;
  onClose?: () => void;
  /**
   * MeTravel own place rating (backend #986). When a stable catalog place id is
   * threaded here, the scrollable body renders a compact star-rating row so an
   * authenticated user can rate the place inline (guest sees the aggregate + a
   * «войдите чтобы оценить» hint). Left `null`/`undefined` — nothing renders, so
   * the section is fully feature-flagged by the caller (see `createMapPopupComponent`).
   * The map cluster point id and the `/places/{id}/rating/` id-space are not yet
   * proven identical (backend not deployed), which is why the caller gates this.
   */
  placeId?: string | number | null;
  initialRating?: number | null;
  initialCount?: number;
  initialUserRating?: number | null;
  /**
   * Материалы одного физического места (#1572). Карточка остаётся презентационной:
   * активный источник выбирает владелец данных и передаёт сюда уже готовые
   * `imageUrl`/`articleHref`/`title`, а карточка рисует счётчик со стрелками и
   * сообщает о перелистывании. `sourceCount <= 1` — pager не рендерится вовсе,
   * и карточка выглядит ровно как до этой задачи.
   */
  sourceCount?: number;
  activeSourceIndex?: number;
  /** Заголовок активного материала: source-owned поле, меняется вместе с фото. */
  activeSourceTitle?: string | null;
  onPrevSource?: () => void;
  onNextSource?: () => void;
  /**
   * #4281: строка «В дорогу» (44 px) под действиями места — раскраска и задания этого
   * места. Рамку и контекст даёт владелец данных; карточка только ставит её в тело под
   * фото. Для этого места резерв не зависит от ответа; при пустом результате кнопки нет.
   */
  gamesSlot?: React.ReactNode;
  /**
   * Suppress the card's own top-right ✕. Set by wrappers that already draw their
   * own close affordance (e.g. `MapPlaceBottomCard`'s sheet header ✕) so the same
   * corner doesn't show two stacked crosses. `onClose` still fires from the wrapper.
   */
  suppressInlineClose?: boolean;
  colors: ThemedColors;
  /**
   * Optional override for the primary action button. When provided, it wins over
   * the default selection (route → article → google maps). Used by feature-specific
   * popups (e.g. quest map) to surface a custom CTA without forking the card.
   */
  primaryActionOverride?: {
    label: string;
    icon: React.ComponentProps<typeof Feather>['name'];
    onPress: () => void;
    accessibilityLabel?: string;
    tooltip?: string;
  };
};

const PlacePopupCard: React.FC<Props> = ({
  title,
  renderText,
  subtitle: _subtitle,
  placeDescription,
  imageUrl: imageUrlProp,
  categoryLabel,
  coord,
  drivingDistanceMeters,
  drivingDurationSeconds,
  isDrivingLoading = false,
  onOpenArticle,
  articleHref,
  relatedTravelUrl,
  relatedTravelId,
  relatedTravelImageUrl,
  relatedTravelCountry,
  relatedTravelCity,
  onCopyCoord,
  onShareTelegram,
  onOpenGoogleMaps,
  onOpenAppleMaps,
  onOpenOrganicMaps,
  onOpenWaze,
  onOpenYandexMaps,
  onOpenYandexNavi,
  onOpenOpenStreetMap,
  onAddPoint,
  onBuildRoute,
  routeEndpointAction,
  extraActions,
  suppressFallbackPrimaryAction = false,
  shareInActionRow = false,
  addDisabled = false,
  isAdding = false,
  isSaved = false,
  width = 352,
  imageHeight: _imageHeight = 56,
  compactLayout = false,
  fullscreenOnMobile = false,
  bottomSheetSplit: bottomSheetSplitProp = false,
  popupSplit: popupSplitProp = false,
  fullscreenTopInset = 0,
  fullscreenBottomInset = 0,
  onClose,
  suppressInlineClose = false,
  colors,
  primaryActionOverride,
  placeId,
  initialRating,
  initialCount,
  initialUserRating,
  sourceCount = 1,
  activeSourceIndex = 0,
  activeSourceTitle,
  onPrevSource,
  onNextSource,
  gamesSlot,
}) => {
  const popupTooltips = useMemo(getPopupTooltips, []);
  const setCardRootNode = usePopupDomGuard();
  const [fullscreenVisible, setFullscreenVisible] = useState(false);
  const [navExpanded, setNavExpanded] = useState(false);
  // Native bottom-card routes navigation into a separate bottom-sheet modal
  // (ActionListSheet) instead of an always-expanded inline grid, so the card
  // content (status / point actions) stays visible without scrolling.
  const [navSheetVisible, setNavSheetVisible] = useState(false);
  // #3131: фото, которое так и не загрузилось (терминальный сбой ImageCardMedia
  // после своего ретрая), не должно держать под собой пустой белый блок на
  // половину попапа — карточка перестраивается как точка без фото. Храним URL,
  // а не флаг: смена картинки сбрасывает состояние сама.
  const [failedHeroUrl, setFailedHeroUrl] = useState<string | null>(null);
  const imageUrl = imageUrlProp && failedHeroUrl !== imageUrlProp ? imageUrlProp : null;
  const bottomSheetSplit = bottomSheetSplitProp && Boolean(imageUrl);
  const popupSplit = popupSplitProp && Boolean(imageUrl);
  const handleHeroError = useCallback(() => {
    if (imageUrlProp) setFailedHeroUrl(imageUrlProp);
  }, [imageUrlProp]);

  const {
    revealPopupImageOnLoadOnly,
    avoidIOSSafariBottomCardBlur,
    bp,
    useFullscreenMobileOverlay,
    useCompactLayout,
    isBottomCardLayout,
    maxPopupWidth,
    useSplitLayout,
    heroWidth,
    styles,
  } = usePopupLayout({
    colors,
    width,
    imageUrl,
    imageHeight: _imageHeight,
    compactLayout,
    fullscreenOnMobile,
  });

  const {
    hasCoord,
    hasDrivingInfo,
    drivingText,
    primaryAction,
    secondaryActions,
  } = usePopupActions({
    colors,
    coord,
    articleHref,
    drivingDistanceMeters,
    drivingDurationSeconds,
    onOpenArticle,
    onOpenGoogleMaps,
    onOpenAppleMaps,
    onOpenOrganicMaps,
    onOpenWaze,
    onOpenYandexMaps,
    onOpenYandexNavi,
    onOpenOpenStreetMap,
    onShareTelegram,
    onBuildRoute,
    primaryActionOverride,
  });

  // The reverse-geocoded subtitle is a long, mixed-language OSM chain
  // («Podzamcze, Old Town, Stare Miasto, Краков, Малопольское…») that the 2-line
  // clamp chops mid-word. In the bottom card we keep only the most informative
  // tail segments (locality + region/country) so the line ends on a clean
  // boundary. Desktop popup / nearby list keep the full subtitle untouched.
  const displaySubtitle = useMemo(
    () => getPlacePopupSubtitle(_subtitle, isBottomCardLayout),
    [_subtitle, isBottomCardLayout],
  );

  // In the mobile bottom card the coordinates are secondary metadata, so show a
  // shorter ~5-decimal value (50.05470, 19.93488) instead of the raw 7-decimal
  // string. Copy still uses the full original `coord` (handled in the factory),
  // so precision is preserved on paste.
  const displayCoord = useMemo(
    () => getPlacePopupCoordinate(coord, isBottomCardLayout),
    [coord, isBottomCardLayout],
  );

  /**
   * #1221: попап отдавал в `<img>` адрес точки как есть. Ownership-роут на запрос
   * без `?w=` возвращает МАСТЕР с `no-store` — мимо кэша nginx (эти роуты идут
   * `X-Cache-Status: BYPASS`) и мимо кэша браузера, то есть заново на каждое
   * открытие точки. Замер прода 2026-08-03: `address-image/355/…webp` — 288 КБ
   * на слот 299 CSS против ~26 КБ у ступени под слот.
   *
   * Ширину считаем от фактического слота (`heroWidth` из `usePopupLayout`), а
   * ступень выбирает лестница `optimizeImageUrl`; `ImageCardMedia` ниже оставлен
   * с `optimizeWeb={false}`, потому что геометрию слота он не знает (фото
   * растянуто `absoluteFill`) и построил бы srcSet от дефолтных 320.
   */
  const heroSrc = useMemo(() => {
    if (!imageUrl) return imageUrl;
    return (
      optimizeImageUrl(imageUrl, {
        width: getOptimalImageWidth(heroWidth),
        quality: 60,
        fit: 'contain',
      }) ?? imageUrl
    );
  }, [imageUrl, heroWidth]);

  const handleOpenFullscreen = useCallback((event?: any) => {
    stopWebPopupEvent(event);
    event?.preventDefault?.();
    if (imageUrl) setFullscreenVisible(true);
  }, [imageUrl]);

  const handleCloseFullscreen = useCallback(() => {
    setFullscreenVisible(false);
  }, []);

  // Bottom-card chrome (mobile web sheet + native bottom card share ONE contract, per
  // docs/features/map.md §Mobile parity contract): ♥ (save THIS point) + trip status
  // live on the hero, and a divider precedes the action row.
  // The desktop Leaflet popup (isBottomCardLayout === false) keeps its own inline
  // layout otherwise.
  //
  // Hero caption: title/address/chips/coordinates AND the ♥/trip-status pair are drawn
  // ON the photo (gradient scrim), so the region below the hero holds only the
  // point-action row and the whole card fits without scrolling. Applies to the mobile
  // web sheet, the native bottom card and the >560 tablet card; the desktop Leaflet
  // popup and the fullscreen mobile overlay keep topInfoSlot.
  const useHeroCaption = isBottomCardLayout && !!imageUrl;
  // Route the secondary navigation (Google/Apple/Organic/Waze/Яндекс/OSM) into the
  // ActionListSheet (a selectable list modal) on EVERY surface — mobile (native bottom
  // card + fullscreen overlay) AND the desktop Leaflet popup. The old desktop path
  // expanded an inline grid inside the height-capped popup, which pushed the card into
  // an awkward internal scroll; a picker list is cleaner and consistent across surfaces.
  const useNavSheet = true;

  const toggleNav = useCallback(() => {
    if (useNavSheet) {
      setNavSheetVisible(true);
      return;
    }
    setNavExpanded((prev) => !prev);
  }, [useNavSheet]);

  const closeNavSheet = useCallback(() => setNavSheetVisible(false), []);

  // The «Ещё» panel is navigation-only. The article opens via its own round icon in
  // the action row; «Поделиться в Telegram» is a share action (not a map-app), so when
  // `shareInActionRow` it is surfaced as a small icon in the TITLE row and excluded
  // here — it must not appear inside the «Навигация и действия» sheet (#FIX-3).
  const navActions = useMemo(
    () =>
      secondaryActions.filter(
        (action) =>
          action.key !== 'article' && !(shareInActionRow && action.key === 'telegram'),
      ),
    [secondaryActions, shareInActionRow],
  );
  const showNavToggle = navActions.length > 0;
  // Inline nav grid is DESKTOP-ONLY now: the desktop Leaflet popup expands it on
  // toggle. Every mobile surface (native bottom card + mobile web fullscreen overlay)
  // has useNavSheet === true → nav opens in the ActionListSheet, never inline.
  const showNavGrid = navActions.length > 0 && !useNavSheet && navExpanded;

  const navSheetActions = useMemo<ActionListSheetItem[]>(
    () =>
      navActions.map((action) => ({
        key: action.key,
        label: action.label,
        icon: action.icon,
        onPress: action.onPress,
        accessibilityLabel: action.accessibilityLabel,
        title: action.title,
        iconColor: action.iconColor,
        iconBubbleColor: action.tintBg,
      })),
    [navActions],
  );

  useEffect(() => {
    setFullscreenVisible(false);
    setNavSheetVisible(false);
    // Nav starts collapsed everywhere: mobile surfaces open the ActionListSheet on
    // tap (useNavSheet), the desktop popup expands the inline grid on the «Ещё» toggle.
    setNavExpanded(false);
  }, [imageUrl, navActions.length, useNavSheet]);

  const renderFallbackPrimaryAction =
    !suppressFallbackPrimaryAction &&
    !primaryActionOverride &&
    !!primaryAction &&
    !onBuildRoute &&
    !routeEndpointAction &&
    !(!!articleHref && !!onOpenArticle);
  const primaryIconActionLabel =
    isBottomCardLayout && primaryAction?.icon === 'arrow-right'
      ? i18nT('map:components.MapPage.Map.PlacePopupCard.index.chitat_statyu_840cc19c')
      : primaryAction?.label;

  // #FIX-3 — «Поделиться» is a share action surfaced as a small right-aligned icon in
  // the title row on the native bottom card (NOT in the action row, which must stay at
  // 4 items so «Маршрут» never overflows, and NOT in the nav sheet).
  const showTitleShare = shareInActionRow && !!onShareTelegram;
  const reserveInlineCloseSpace = Boolean(onClose && (!imageUrl || useSplitLayout));

  const topInfoSlot = useMemo(() => (
    <View style={styles.infoSection}>
      <View style={styles.titleRow}>
        <Text
          style={[styles.titleText, showTitleShare && styles.titleTextWithShare]}
          numberOfLines={isBottomCardLayout ? 2 : useCompactLayout ? 2 : bp === 'narrow' ? 2 : 2}
        >
          {renderText ? renderText(title) : title}
        </Text>
        {showTitleShare && onShareTelegram ? (
          <CardActionPressable
            accessibilityLabel={i18nT('map:components.MapPage.Map.PlacePopupCard.index.podelitsya_v_telegram_a5cf0cdd')}
            onPress={onShareTelegram}
            title={popupTooltips.shareTelegram}
            enableWebClickFallback
            style={({ pressed }) => [styles.titleShareTouchFrame, pressed && styles.iconActionBtnPressed]}
          >
            <View style={styles.titleShareBtn}>
              <Feather name="send" size={18} color={colors.primaryDark} />
            </View>
          </CardActionPressable>
        ) : null}
      </View>

      {!!displaySubtitle && (
        <Text style={styles.subtitleText} numberOfLines={isBottomCardLayout ? 1 : useCompactLayout ? 2 : 1}>
          {renderText ? renderText(displaySubtitle) : displaySubtitle}
        </Text>
      )}

      <View style={styles.metaRow}>
        {!!categoryLabel && (
          <View style={styles.metaBadge}>
            <Feather name="tag" size={12} color={colors.textMuted} />
            {/* Bottom card (native): RN Android rounds a tightly-hugged <Text> line
                width down and clips the trailing glyph («Замок» → «Замо»). Appending a
                thin space widens the measured line just enough for «к» to paint; the
                badge still hugs the visible label. Web/desktop popup are untouched. */}
            <Text
              style={styles.categoryText}
              numberOfLines={isBottomCardLayout ? undefined : 1}
            >
              {categoryLabel}
              {isBottomCardLayout && Platform.OS !== 'web' ? ' ' : ''}
            </Text>
          </View>
        )}

        {(isDrivingLoading || hasDrivingInfo) && (
          <View testID="popup-driving-info" style={[styles.drivingRow, styles.metaBadge]}>
            <Feather name="navigation" size={12} color={colors.textMuted} />
            {isDrivingLoading ? (
              <ActivityIndicator size="small" color={colors.textMuted} />
            ) : (
              <Text style={styles.smallText} numberOfLines={1}>
                {drivingText}
              </Text>
            )}
          </View>
        )}
      </View>
    </View>
  ), [
    displaySubtitle,
    bp,
    categoryLabel,
    colors.primaryDark,
    colors.textMuted,
    drivingText,
    hasDrivingInfo,
    isBottomCardLayout,
    isDrivingLoading,
    onShareTelegram,
    popupTooltips.shareTelegram,
    showTitleShare,
    styles,
    title,
    renderText,
    useCompactLayout,
  ]);

  // Превью для статуса статьи принадлежит связанной статье, а не активному
  // материалу pager'а (иначе в «Был / Хочу / Планирую» ушло бы фото чужой статьи).
  const relatedTravelFallbackImageUrl = relatedTravelImageUrl ?? imageUrl;

  // ♥ карточки места = сохранить ЭТУ точку в «Мои точки» (решение владельца
  // 08.11.2026), тот же toggle, что был у отдельной кнопки «Сохранить», — её в ряду
  // действий больше нет: одно действие живёт в одном месте. Статус «Был / Хочу /
  // Планирую» остаётся за статьёй. Без `onAddPoint` (квест, «Мои точки» владельца)
  // стек ведёт себя по-старому: ♥ статьи.
  const placeSave = useMemo<PlaceSaveHeart | undefined>(
    () =>
      onAddPoint
        ? { isSaved, onToggle: onAddPoint, busy: isAdding, disabled: addDisabled }
        : undefined,
    [onAddPoint, isSaved, isAdding, addDisabled],
  );

  // Fullscreen mobile overlay (web ≤560 Leaflet popup) has no hero-overlay slot, so it
  // renders the stack inline in the footer meta row like the photo-less bottom card.
  // Before the ♥ became the point-save toggle this surface had no ♥/status at all;
  // now it must, or the only way to save the point there would be gone.
  const relatedTravelActionsInline = isBottomCardLayout || useFullscreenMobileOverlay;

  // Desktop Leaflet popup keeps this as a hero overlay. Bottom cards render the
  // same stack with its visible «Был / Хочу / Планирую» label — on the photo when
  // there is one (hero caption), inline in the footer meta row otherwise. Without a
  // related article the stack is ♥-only (point save).
  const relatedTravelActionStack = useMemo(() => {
    if (!relatedTravelUrl && !placeSave) return null;
    return (
      <RelatedTravelActionStack
        relatedTravelUrl={relatedTravelUrl}
        relatedTravelId={relatedTravelId}
        fallbackTitle={title}
        fallbackImageUrl={relatedTravelFallbackImageUrl}
        fallbackCountry={relatedTravelCountry}
        fallbackCity={relatedTravelCity}
        style={relatedTravelActionsInline ? styles.relatedTravelActionsInline : undefined}
        variant={relatedTravelActionsInline ? 'inline' : 'overlay'}
        placeSave={placeSave}
      />
    );
  }, [
    relatedTravelFallbackImageUrl,
    relatedTravelActionsInline,
    relatedTravelCity,
    relatedTravelCountry,
    relatedTravelId,
    relatedTravelUrl,
    placeSave,
    styles.relatedTravelActionsInline,
    title,
  ]);

  // Caption drawn on the hero photo (bottom-card layouts). It is a SIBLING of the
  // hero pressable, not a child: the web hero uses capture-phase handlers to open
  // the fullscreen viewer, and nesting the copy/share buttons inside would make
  // every tap on them also open the photo. On native, `box-none` containers let
  // taps on plain text fall through to the hero (photo opens), while the buttons
  // keep their own presses.
  const heroCaptionSlot = useMemo(() => {
    if (!useHeroCaption) return null;
    const hasChips = !!categoryLabel || isDrivingLoading || hasDrivingInfo;
    return (
      <View style={styles.heroCaption} pointerEvents="box-none">
        <LinearGradient
          colors={CAPTION_GRADIENT_COLORS as unknown as [string, string, ...string[]]}
          locations={CAPTION_GRADIENT_LOCATIONS as unknown as [number, number, ...number[]]}
          style={styles.heroCaptionGradient}
          pointerEvents="box-none"
        >
          {hasChips ? (
            <View style={styles.heroCaptionChipsRow} pointerEvents="box-none">
              {!!categoryLabel && (
                <View style={styles.heroCaptionChip}>
                  <Feather name="tag" size={11} color={colors.textOnDark} />
                  <Text style={styles.heroCaptionChipText} numberOfLines={1}>
                    {categoryLabel}
                  </Text>
                </View>
              )}
              {(isDrivingLoading || hasDrivingInfo) && (
                <View testID="popup-driving-info" style={styles.heroCaptionChip}>
                  <Feather name="navigation" size={11} color={colors.textOnDark} />
                  {isDrivingLoading ? (
                    <ActivityIndicator size="small" color={colors.textOnDark} />
                  ) : (
                    <Text style={styles.heroCaptionChipText} numberOfLines={1}>
                      {drivingText}
                    </Text>
                  )}
                </View>
              )}
            </View>
          ) : null}

          <Text style={styles.heroCaptionTitle} numberOfLines={2}>
            {renderText ? renderText(title) : title}
          </Text>

          {!!displaySubtitle && (
            <Text style={styles.heroCaptionSubtitle} numberOfLines={1}>
              {renderText ? renderText(displaySubtitle) : displaySubtitle}
            </Text>
          )}

          {(hasCoord || showTitleShare) ? (
            <View style={styles.heroCaptionCoordRow} pointerEvents="box-none">
              {hasCoord ? (
                <>
                  <Feather
                    name="map-pin"
                    size={12}
                    color={colors.textOnDark}
                    style={{ flexShrink: 0 }}
                  />
                  <Text style={styles.heroCaptionCoordText} numberOfLines={1} selectable>
                    {displayCoord}
                  </Text>
                  {onCopyCoord ? (
                    <CardActionPressable
                      accessibilityLabel={i18nT('map:components.MapPage.Map.PlacePopupCard.index.skopirovat_koordinaty_662a5c44')}
                      onPress={() => void onCopyCoord()}
                      title={popupTooltips.copyCoords}
                      enableWebClickFallback
                      style={({ pressed }) => [styles.heroCaptionIconTouchFrame, pressed && styles.iconActionBtnPressed]}
                    >
                      <View style={styles.heroCaptionIconBtn}>
                        <Feather name="copy" size={13} color={colors.textOnDark} />
                      </View>
                    </CardActionPressable>
                  ) : null}
                </>
              ) : null}
              {showTitleShare && onShareTelegram ? (
                <CardActionPressable
                  accessibilityLabel={i18nT('map:components.MapPage.Map.PlacePopupCard.index.podelitsya_v_telegram_a5cf0cdd')}
                  onPress={onShareTelegram}
                  title={popupTooltips.shareTelegram}
                  enableWebClickFallback
                  style={({ pressed }) => [
                    styles.heroCaptionIconTouchFrame,
                    // `marginLeft: 'auto'` прижимает рамку вправо поверх её
                    // отрицательного поля: видимый круг остаётся у правого края.
                    styles.heroCaptionShareBtn,
                    pressed && styles.iconActionBtnPressed,
                  ]}
                >
                  <View style={styles.heroCaptionIconBtn}>
                    <Feather name="send" size={13} color={colors.textOnDark} />
                  </View>
                </CardActionPressable>
              ) : null}
            </View>
          ) : null}

          {/* #1779: ♥ + «Был / Хочу / Планирую» на нижней кромке фото, вплотную к
              ряду действий с точкой. Отдельного полноширинного ряда под фото у этой
              пары больше нет — карточка короче ровно на его высоту. */}
          {relatedTravelActionStack ? (
            <View style={styles.heroCaptionActionsRow} pointerEvents="box-none">
              {relatedTravelActionStack}
            </View>
          ) : null}
        </LinearGradient>
      </View>
    );
  }, [
    useHeroCaption,
    relatedTravelActionStack,
    categoryLabel,
    isDrivingLoading,
    hasDrivingInfo,
    drivingText,
    title,
    renderText,
    displaySubtitle,
    hasCoord,
    displayCoord,
    onCopyCoord,
    showTitleShare,
    onShareTelegram,
    popupTooltips.copyCoords,
    popupTooltips.shareTelegram,
    styles,
    colors.textOnDark,
  ]);

  // Source pager (#1572): рисуется поверх фото как сиблинг hero-Pressable — вложенные
  // кнопки заставили бы каждый тап по ним ещё и открывать полноэкранное фото.
  const hasSourcePager = sourceCount > 1 && !!onPrevSource && !!onNextSource;
  const noopSource = useCallback(() => {}, []);
  const sourceSwipeHandlers = usePlaceSourceSwipeHandlers(
    hasSourcePager,
    onPrevSource ?? noopSource,
    onNextSource ?? noopSource,
  );

  // Без фото hero-контейнера нет: pager становится строкой в потоке карточки,
  // иначе на материале без снимка стрелки оказались бы поверх текста места (или
  // в коробке нулевой высоты) и вернуться назад было бы нечем.
  const useOverlaySourcePager = hasSourcePager && !!imageUrl;
  const sourcePagerSlot = useMemo(() => {
    if (!hasSourcePager) return null;
    return (
      <PlaceSourcePager
        total={sourceCount}
        currentIndex={activeSourceIndex}
        articleTitle={activeSourceTitle}
        onPrev={onPrevSource!}
        onNext={onNextSource!}
        colors={colors}
        compact={useCompactLayout}
        inline={!imageUrl}
      />
    );
  }, [
    hasSourcePager,
    sourceCount,
    activeSourceIndex,
    activeSourceTitle,
    onPrevSource,
    onNextSource,
    colors,
    useCompactLayout,
    imageUrl,
  ]);

  const footerSlot = useMemo(() => (
    <View style={styles.footerStack}>
      {/* #1779: координаты и ♥/статус делят ОДИН ряд. Hero-caption mode рисует и
          то, и другое на самом фото, поэтому под фото этого ряда нет вовсе. */}
      {!useHeroCaption && (hasCoord || (relatedTravelActionsInline && !!relatedTravelActionStack)) ? (
        <View style={styles.metaActionsRow}>
          {hasCoord ? (
            <View style={styles.coordRow}>
              <Feather name="map-pin" size={13} color={colors.textMuted} style={{ flexShrink: 0 } as any} />
              <Text style={styles.coordText} numberOfLines={1} selectable>{displayCoord}</Text>
              {onCopyCoord ? (
                <CardActionPressable
                  accessibilityLabel={i18nT('map:components.MapPage.Map.PlacePopupCard.index.skopirovat_koordinaty_662a5c44')}
                  onPress={() => void onCopyCoord()}
                  title={popupTooltips.copyCoords}
                  enableWebClickFallback
                  style={({ pressed }) => [styles.coordCopyTouchFrame, pressed && styles.iconActionBtnPressed]}
                >
                  <View style={styles.coordCopyButton}>
                    <Feather name="copy" size={13} color={colors.textMuted} />
                  </View>
                </CardActionPressable>
              ) : null}
            </View>
          ) : null}

          {relatedTravelActionsInline && relatedTravelActionStack ? (
            <View style={styles.relatedTravelInlineSection}>
              {relatedTravelActionStack}
            </View>
          ) : null}
        </View>
      ) : null}

      {placeDescription ? (
        <Text testID="map-place-description" style={styles.descriptionText}>{placeDescription}</Text>
      ) : null}
      <View style={styles.actionsStack}>
        {primaryActionOverride && primaryAction ? (
          // Feature popups (e.g. quest details) keep the prominent CTA button;
          // they don't expose the route/article/save/nav action set below.
          <CardActionPressable
            accessibilityLabel={primaryAction.accessibilityLabel}
            onPress={primaryAction.onPress}
            title={primaryAction.tooltip}
            testID="popup-primary-action"
            enableWebClickFallback
            style={({ pressed }) => [
              styles.primaryActionBtn,
              pressed && styles.primaryActionBtnPressed,
            ]}
          >
            <Feather name={primaryAction.icon} size={15} color={colors.textOnPrimary ?? colors.textOnDark} />
            <Text style={styles.primaryActionText} numberOfLines={1}>{primaryAction.label}</Text>
          </CardActionPressable>
        ) : (
          <>
            {useNavSheet ? <View style={styles.blockDivider} /> : null}
            <View style={styles.actionGroup}>
              <View style={styles.iconActionRow}>
                {renderFallbackPrimaryAction && primaryAction && (
                  <CardActionPressable
                    accessibilityLabel={primaryAction.accessibilityLabel}
                    onPress={primaryAction.onPress}
                    title={primaryAction.tooltip}
                    testID="popup-primary-action"
                    enableWebClickFallback
                    style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconActionBtnPressed]}
                  >
                    <View style={[styles.iconActionBubble, styles.iconActionBubblePrimary]}>
                      <Feather name={primaryAction.icon} size={19} color={colors.textOnPrimary ?? colors.textOnDark} />
                    </View>
                    <View style={styles.iconActionLabelRow}>
                      <Text style={styles.iconActionLabel} numberOfLines={1}>{primaryIconActionLabel}</Text>
                    </View>
                  </CardActionPressable>
                )}

                {routeEndpointAction && (
                  <CardActionPressable
                    accessibilityLabel={
                      routeEndpointAction.kind === 'start'
                        ? i18nT('map:components.MapPage.Map.PlacePopupCard.index.sdelat_eto_mesto_startom_marshruta_5d0e2a71')
                        : i18nT('map:components.MapPage.Map.PlacePopupCard.index.sdelat_eto_mesto_finishem_marshruta_8b3c41f6')
                    }
                    onPress={routeEndpointAction.onPress}
                    title={
                      routeEndpointAction.kind === 'start'
                        ? i18nT('map:components.MapPage.Map.PlacePopupCard.index.sdelat_eto_mesto_startom_marshruta_5d0e2a71')
                        : i18nT('map:components.MapPage.Map.PlacePopupCard.index.sdelat_eto_mesto_finishem_marshruta_8b3c41f6')
                    }
                    testID="popup-route-endpoint-action"
                    enableWebClickFallback
                    style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconActionBtnPressed]}
                  >
                    <View style={[styles.iconActionBubble, styles.iconActionBubblePrimary]}>
                      <Feather
                        name={routeEndpointAction.kind === 'start' ? 'play-circle' : 'flag'}
                        size={19}
                        color={colors.textOnPrimary ?? colors.textOnDark}
                      />
                    </View>
                    <View style={styles.iconActionLabelRow}>
                      <Text style={styles.iconActionLabel} numberOfLines={2}>
                        {routeEndpointAction.kind === 'start'
                          ? i18nT('map:components.MapPage.Map.PlacePopupCard.index.start_zdes_2f7a90c4')
                          : i18nT('map:components.MapPage.Map.PlacePopupCard.index.finish_zdes_c61e8d13')}
                      </Text>
                    </View>
                  </CardActionPressable>
                )}

                {onBuildRoute && (
                  <CardActionPressable
                    accessibilityLabel={i18nT('map:components.MapPage.Map.PlacePopupCard.index.postroit_marshrut_ot_moego_mestopolozheniya_0949dacc')}
                    onPress={onBuildRoute}
                    title={popupTooltips.buildRoute}
                    testID="popup-primary-action"
                    enableWebClickFallback
                    style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconActionBtnPressed]}
                  >
                    <View style={[styles.iconActionBubble, styles.iconActionBubblePrimary]}>
                      <Feather name="corner-up-right" size={20} color={colors.textOnPrimary ?? colors.textOnDark} />
                    </View>
                    <View style={styles.iconActionLabelRow}>
                      <Text style={styles.iconActionLabel} numberOfLines={2}>{i18nT('map:components.MapPage.Map.PlacePopupCard.index.marshrut_ot_menya_617360ad')}</Text>
                    </View>
                  </CardActionPressable>
                )}

              {!!articleHref && !!onOpenArticle && (
                <CardActionPressable
                  // #3603 — the action opens the related article, not a page of the place:
                  // the visible label, the accessible name and the tooltip say so in the same words.
                  accessibilityLabel={i18nT('map:components.MapPage.Map.PlacePopupCard.index.chitat_statyu_840cc19c')}
                  onPress={onOpenArticle}
                  title={i18nT('map:components.MapPage.Map.PlacePopupCard.index.chitat_statyu_840cc19c')}
                  testID="popup-article-action"
                  enableWebClickFallback
                  style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconActionBtnPressed]}
                >
                  <View style={styles.iconActionBubble}>
                    <Feather name="book-open" size={19} color={colors.primaryDark} />
                  </View>
                  <View style={styles.iconActionLabelRow}>
                    <Text style={styles.iconActionLabel} numberOfLines={2}>{i18nT('map:components.MapPage.Map.PlacePopupCard.index.chitat_statyu_840cc19c')}</Text>
                  </View>
                </CardActionPressable>
              )}

              {(extraActions ?? []).map((action) => (
                <CardActionPressable
                  key={action.key}
                  accessibilityLabel={action.accessibilityLabel ?? action.label}
                  onPress={action.onPress}
                  title={action.tooltip ?? action.label}
                  enableWebClickFallback
                  style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconActionBtnPressed]}
                >
                  <View style={styles.iconActionBubble}>
                    <Feather name={action.icon} size={19} color={colors.text} />
                  </View>
                  <View style={styles.iconActionLabelRow}>
                    <Text style={styles.iconActionLabel} numberOfLines={1}>{action.label}</Text>
                  </View>
                </CardActionPressable>
              ))}

              {showNavToggle && (
                <CardActionPressable
                  accessibilityLabel={
                    useNavSheet
                      ? i18nT('map:components.MapPage.Map.PlacePopupCard.index.otkryt_sposoby_navigatsii_e0698aef')
                      : navExpanded
                        ? i18nT('map:components.MapPage.Map.PlacePopupCard.index.skryt_sposoby_navigatsii_832d2fb9')
                        : i18nT('map:components.MapPage.Map.PlacePopupCard.index.pokazat_sposoby_navigatsii_11235d85')
                  }
                  accessibilityState={useNavSheet ? { expanded: navSheetVisible } : { expanded: navExpanded }}
                  onPress={toggleNav}
                  title={popupTooltips.moreNavigation}
                  enableWebClickFallback
                  style={({ pressed }) => [styles.iconActionBtn, pressed && styles.iconActionBtnPressed]}
                >
                  <View style={[styles.iconActionBubble, navExpanded && styles.iconActionBubbleActive]}>
                    {/* #842: единая иконка «Навигация» (компас) — как в PointNavigationMenu и на карточках. */}
                    <Feather name={SEMANTIC_ACTION_ICON.navigationMenu} size={19} color={colors.text} />
                    {/* Индикатор «ещё» живёт в пузыре на всех раскладках (#3131): в строке
                        подписи он отнимал ширину у равной колонки, и в desktop-попапе
                        с пятью действиями «Навигация» резалась до «Навига…». */}
                    <Feather
                      name={useNavSheet || !isBottomCardLayout ? 'more-horizontal' : navExpanded ? 'chevron-up' : 'chevron-down'}
                      size={11}
                      color={colors.textMuted}
                      style={{ position: 'absolute', right: 6, bottom: 5 } as any}
                    />
                  </View>
                  <View style={styles.iconActionLabelRow}>
                    <Text style={styles.iconActionLabel} numberOfLines={1}>{i18nT('map:components.MapPage.Map.PlacePopupCard.index.navigatsiya_b55f1991')}</Text>
                  </View>
                </CardActionPressable>
              )}
            </View>
            </View>

            {showNavGrid && (
              <View style={styles.navSection}>
                <Text style={styles.navSectionTitle}>{i18nT('map:components.MapPage.Map.PlacePopupCard.index.otkryt_v_navigatore_0753f1fd')}</Text>
                <View style={styles.navGrid}>
                  {navActions.map((action) => (
                    <CardActionPressable
                      key={action.key}
                      accessibilityLabel={action.accessibilityLabel}
                      onPress={action.onPress}
                      title={action.title}
                      enableWebClickFallback
                      style={({ pressed }) => [styles.navGridItem, pressed && styles.iconActionBtnPressed]}
                    >
                      <View style={[styles.iconActionBubble, { backgroundColor: action.tintBg, borderColor: action.tintBg }]}>
                        <Feather name={action.icon} size={19} color={action.iconColor} />
                      </View>
                      <Text style={styles.iconActionLabel} numberOfLines={isBottomCardLayout ? 2 : 1}>
                        {action.label}
                      </Text>
                    </CardActionPressable>
                  ))}
                </View>
              </View>
            )}
          </>
        )}
      </View>

      {gamesSlot ? <View style={styles.gamesSlotReserve} testID="place-popup-games-reserve">{gamesSlot}</View> : null}

      {placeId != null ? (
        <>
          <View style={styles.blockDivider} />
          <PlaceRatingSection
            compact
            placeId={placeId}
            initialRating={initialRating}
            initialCount={initialCount}
            initialUserRating={initialUserRating}
          />
        </>
      ) : null}
    </View>
  ), [
    gamesSlot,
    placeDescription,
    placeId,
    initialRating,
    initialCount,
    initialUserRating,
    navActions,
    articleHref,
    colors.primaryDark,
    colors.text,
    colors.textMuted,
    displayCoord,
    extraActions,
    hasCoord,
    useHeroCaption,
    isBottomCardLayout,
    navExpanded,
    navSheetVisible,
    relatedTravelActionStack,
    relatedTravelActionsInline,
    useNavSheet,
    onBuildRoute,
    routeEndpointAction,
    onCopyCoord,
    onOpenArticle,
    primaryAction,
    primaryIconActionLabel,
    primaryActionOverride,
    popupTooltips.buildRoute,
    popupTooltips.copyCoords,
    popupTooltips.moreNavigation,
    renderFallbackPrimaryAction,
    showNavGrid,
    showNavToggle,
    styles,
    toggleNav,
    colors.textOnDark,
    colors.textOnPrimary,
  ]);

  // Desktop Leaflet popup only: ♥/status in the hero corner. Bottom cards and the
  // fullscreen mobile overlay place the same stack inline (hero caption / footer row).
  const relatedTravelOverlays = relatedTravelActionStack && !relatedTravelActionsInline ? (
    <>
      {/* Soft scrim so the semi-transparent ♥/status buttons stay readable over
          busy photos in the desktop popup hero corner. */}
      <View
        pointerEvents="none"
        style={styles.relatedTravelScrim}
        {...(Platform.OS === 'web' ? ({ 'aria-hidden': 'true' } as any) : null)}
      />
      <View style={styles.relatedTravelActions} pointerEvents="box-none">
        {relatedTravelActionStack}
      </View>
    </>
  ) : null;

  const closeControl = onClose && !suppressInlineClose ? (
    <CardActionPressable
      accessibilityLabel={i18nT('map:components.MapPage.Map.PlacePopupCard.index.zakryt_popap_252bac72')}
      onPress={onClose}
      title={i18nT('common:action.close')}
      enableWebClickFallback
      style={({ pressed }) => [styles.closeButton, pressed && styles.closeButtonPressed]}
    >
      <Feather name="x" size={useCompactLayout ? 20 : 22} color={colors.text} />
    </CardActionPressable>
  ) : null;

  const heroImage = imageUrl ? (
    <Pressable
      ref={webTitleRef(popupTooltips.openPhoto)}
      onPress={handleOpenFullscreen}
      onMouseDown={stopWebPopupEvent as any}
      onPointerDown={stopWebPopupEvent as any}
      onTouchStart={stopWebPopupEvent as any}
      accessibilityRole="button"
      accessibilityLabel={i18nT('map:components.MapPage.Map.PlacePopupCard.index.otkryt_foto_na_ves_ekran_af231f16')}
      {...(Platform.OS === 'web'
        ? ({
            dataSet: { cardAction: 'true' },
            onMouseDownCapture: handleOpenFullscreen,
            onPointerDownCapture: handleOpenFullscreen,
            onClickCapture: handleOpenFullscreen,
            onTouchStartCapture: stopWebPopupEvent,
            onTouchEndCapture: handleOpenFullscreen,
          } as any)
        : null)}
      style={({ pressed, hovered }: any) => [
        styles.imageContainer,
        useSplitLayout && styles.imageContainerSplit,
        // Bottom-sheet split: fill the fixed hero header (62% of the sheet) instead
        // of the card's own fixed photo height, so the photo never jerks/leaves a gap.
        // Desktop popup split: hero container has a fixed natural height — fill it.
        (bottomSheetSplit || popupSplit) && Platform.OS === 'web' ? styles.imageContainerFill : null,
        hovered && styles.imageContainerHovered,
        pressed && styles.imageContainerPressed,
      ]}
    >
      {({ pressed, hovered }: any) => (
        <>
          <ImageCardMedia
            src={heroSrc}
            alt={title}
            fit="contain"
            blurBackground={!avoidIOSSafariBottomCardBlur}
            allowCriticalWebBlur={!avoidIOSSafariBottomCardBlur}
            revealOnLoadOnly={revealPopupImageOnLoadOnly}
            priority="high"
            loading="eager"
            optimizeWeb={false}
            onTerminalError={handleHeroError}
            style={StyleSheet.absoluteFill}
          />
          {Platform.OS === 'web' ? (
            <span
              data-card-action="true"
              aria-hidden="true"
              title={popupTooltips.openPhoto}
              onMouseDownCapture={handleOpenFullscreen}
              onPointerDownCapture={handleOpenFullscreen}
              onClickCapture={handleOpenFullscreen}
              onTouchStartCapture={stopWebPopupEvent as any}
              onTouchEndCapture={handleOpenFullscreen}
              onClick={handleOpenFullscreen}
              onMouseDown={stopWebPopupEvent as any}
              onPointerDown={stopWebPopupEvent as any}
              onTouchStart={stopWebPopupEvent as any}
              onTouchEnd={handleOpenFullscreen}
              style={{
                position: 'absolute',
                // Hero-caption mode: the caption owns the photo's bottom edge, so
                // the ⤢ affordance moves to the free top-right corner.
                ...(useHeroCaption
                  ? { top: useCompactLayout ? 8 : 10 }
                  : { bottom: useCompactLayout ? 8 : 10 }),
                right: useCompactLayout ? 8 : 10,
                width: useCompactLayout ? 30 : 34,
                height: useCompactLayout ? 30 : 34,
                borderRadius: 9999,
                border: 'none',
                padding: 0,
                backgroundColor: pressed
                  ? 'rgba(15,23,42,0.85)'
                  : hovered
                    ? 'rgba(15,23,42,0.78)'
                    : 'rgba(15,23,42,0.58)',
                color: colors.textOnDark,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                // Live backdrop blur recomposites the map region on close (jank on
                // mobile, CLAUDE.md arch #2). Desktop only; the static dark frost
                // (rgba(15,23,42,0.58)) keeps the icon legible on mobile.
                ...(useCompactLayout
                  ? null
                  : { backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }),
                transform: pressed ? 'scale(0.94)' : hovered ? 'scale(1.06)' : 'scale(1)',
                transition: 'background-color 0.15s ease, transform 0.15s ease',
              }}
            >
              <Feather name="maximize-2" size={16} color={colors.textOnDark} />
            </span>
          ) : (
            <View
              pointerEvents="none"
              style={[
                styles.imageExpandButton,
                useHeroCaption && styles.imageExpandButtonTop,
                hovered && styles.imageExpandButtonHovered,
                pressed && styles.imageExpandButtonPressed,
              ]}
            >
              <Feather name="maximize-2" size={16} color={colors.textOnDark} />
            </View>
          )}
        </>
      )}
    </Pressable>
  ) : null;

  // Mobile bottom-sheet split (web): FIXED hero header + scrollable caption/actions.
  // The photo stays pinned while the text scrolls beneath it, so expanding «Ещё»
  // never jerks the photo. The hero keeps contain+blur (ImageCardMedia) intact.
  if (bottomSheetSplit && Platform.OS === 'web' && imageUrl) {
    return (
      <>
        <View
          ref={setCardRootNode}
          style={styles.splitRoot}
          {...({
            onClick: stopWebPopupEvent,
            onMouseDown: stopWebPopupEvent,
            onMouseUp: stopWebPopupEvent,
            onPointerDown: stopWebPopupEvent,
            onPointerUp: stopWebPopupEvent,
            onTouchStart: stopWebPopupEvent,
            onTouchEnd: stopWebPopupEvent,
          } as any)}
        >
          <View style={styles.splitHero} {...(sourceSwipeHandlers ?? {})}>
            {relatedTravelOverlays}
            {heroImage}
            {sourcePagerSlot}
            {heroCaptionSlot}
            {closeControl}
          </View>
          {/* Hero-caption mode: the info lives on the photo, no scroll region —
              the hero (flex:1) absorbs the freed space. Legacy fallback keeps the
              scrollable caption for callers without the bottom-card chrome. */}
          {useHeroCaption ? null : (
            <View style={styles.splitScroll}>
              <View style={styles.splitContentPadding}>
                {topInfoSlot}
              </View>
            </View>
          )}
          {/* Action bar pinned below the scroll: on content-rich points the info
              above overflows and scrolls, but ♥ / «Был/Хочу/Планирую» / навигация
              stay anchored here so they never slide under the bottom dock. */}
          <View style={styles.splitFooterPinned}>
            <View style={styles.footerContainer}>
              {footerSlot}
            </View>
          </View>
        </View>

        {imageUrl && (
          <FullscreenImageViewer
            imageUrl={imageUrl}
            alt={title || 'Point image'}
            visible={fullscreenVisible}
            onClose={handleCloseFullscreen}
            colors={colors}
          />
        )}

        {useNavSheet && navSheetActions.length > 0 ? (
          <ActionListSheet
            visible={navSheetVisible}
            onClose={closeNavSheet}
            title={i18nT('map:components.MapPage.Map.PlacePopupCard.index.navigatsiya_i_deystviya_0965c43c')}
            actions={navSheetActions}
          />
        ) : null}
      </>
    );
  }

  // Desktop Leaflet popup split (web): FIXED natural-height hero + scrollable
  // caption/actions. The popup box is height-capped by CSS (max-height), so expanding
  // «Ещё» scrolls only the body UNDER a pinned photo — the popup never grows off-screen
  // and Leaflet never re-pans. Only used when there's a photo to pin; image-less popups
  // fall through to the stacked layout below. Hero keeps contain+blur (ImageCardMedia).
  if (popupSplit && imageUrl && !useFullscreenMobileOverlay && Platform.OS === 'web') {
    return (
      <>
        <View
          ref={setCardRootNode}
          style={[styles.popupSplitRoot, { maxWidth: maxPopupWidth }]}
          {...({
            onClick: stopWebPopupEvent,
            onMouseDown: stopWebPopupEvent,
            onMouseUp: stopWebPopupEvent,
            onPointerDown: stopWebPopupEvent,
            onPointerUp: stopWebPopupEvent,
            onTouchStart: stopWebPopupEvent,
            onTouchEnd: stopWebPopupEvent,
          } as any)}
        >
          <View style={styles.popupSplitHero} {...(sourceSwipeHandlers ?? {})}>
            {relatedTravelOverlays}
            {heroImage}
            {sourcePagerSlot}
            {closeControl}
          </View>
          <View style={styles.popupSplitScroll} testID="place-popup-scroll-body">
            <View style={styles.splitContentPadding}>
              {topInfoSlot}
            </View>
            <View style={styles.footerContainer}>
              {footerSlot}
            </View>
          </View>
        </View>

        {imageUrl && (
          <FullscreenImageViewer
            imageUrl={imageUrl}
            alt={title || 'Point image'}
            visible={fullscreenVisible}
            onClose={handleCloseFullscreen}
            colors={colors}
          />
        )}

        {useNavSheet && navSheetActions.length > 0 ? (
          <ActionListSheet
            visible={navSheetVisible}
            onClose={closeNavSheet}
            title={i18nT('map:components.MapPage.Map.PlacePopupCard.index.navigatsiya_i_deystviya_0965c43c')}
            actions={navSheetActions}
          />
        ) : null}
      </>
    );
  }

  const cardBody = (
    <View
      ref={setCardRootNode}
      style={[
        styles.container,
        isBottomCardLayout ? null : { maxWidth: maxPopupWidth },
        popupSplit && !imageUrl && Platform.OS === 'web' ? styles.popupScrollWithoutImage : null,
      ]}
      {...(Platform.OS === 'web'
        ? ({
            onClick: stopWebPopupEvent,
            onMouseDown: stopWebPopupEvent,
            onMouseUp: stopWebPopupEvent,
            onPointerDown: stopWebPopupEvent,
            onPointerUp: stopWebPopupEvent,
            onTouchStart: stopWebPopupEvent,
            onTouchEnd: stopWebPopupEvent,
          } as any)
        : null)}
    >
      <View style={styles.popupCard}>
        {relatedTravelOverlays}
        {closeControl}
        <View
          style={[styles.topSection, useSplitLayout && styles.topSectionSplit]}
          {...(sourceSwipeHandlers ?? {})}
        >
          {/* Оверлейный pager должен накрывать ТОЛЬКО фото: в этой секции ниже
              живёт ещё и блок названия/адреса, поверх которого стрелки не имеют
              смысла. Рамка добавляется лишь для многоисточникового места, чтобы
              геометрия одиночной карточки не менялась. */}
          {useOverlaySourcePager ? (
            <View style={styles.heroPagerFrame}>
              {heroImage}
              {sourcePagerSlot}
            </View>
          ) : (
            <>
              {heroImage}
              {sourcePagerSlot}
            </>
          )}
          {heroCaptionSlot}

          {/* Hero-caption mode (native bottom card / >560 tablet card): the info
              is on the photo; the hero stays the only flow child so the absolute
              caption aligns with its bottom edge. */}
          {useHeroCaption ? null : (
            <View
              style={[
                styles.contentContainer,
                useSplitLayout && styles.contentContainerSplit,
                reserveInlineCloseSpace ? { paddingRight: 58 } : null,
              ]}
            >
              {topInfoSlot}
            </View>
          )}
        </View>

        <View style={styles.footerContainer}>
          {footerSlot}
        </View>
      </View>
    </View>
  );

  return (
    <>
      {useFullscreenMobileOverlay ? (
        <>
          <View style={{ width: 1, height: 1, opacity: 0 }} />
          <FullscreenPopupOverlay
            visible
            onClose={onClose ?? (() => {})}
            colors={colors}
            imageUrl={imageUrl}
            imageAlt={title}
            topInfoSlot={topInfoSlot}
            footerSlot={footerSlot}
            pagerSlot={sourcePagerSlot}
            onOpenFullscreenImage={imageUrl ? handleOpenFullscreen : undefined}
            topInset={fullscreenTopInset}
            bottomInset={fullscreenBottomInset}
          />
        </>
      ) : (
        cardBody
      )}

      {imageUrl && (
        <FullscreenImageViewer
          imageUrl={imageUrl}
          alt={title || 'Point image'}
          visible={fullscreenVisible}
          onClose={handleCloseFullscreen}
          colors={colors}
        />
      )}

      {useNavSheet && navSheetActions.length > 0 ? (
        <ActionListSheet
          visible={navSheetVisible}
          onClose={closeNavSheet}
          title={i18nT('map:components.MapPage.Map.PlacePopupCard.index.navigatsiya_i_deystviya_0965c43c')}
          actions={navSheetActions}
        />
      ) : null}
    </>
  );
};

export default React.memo(PlacePopupCard);
