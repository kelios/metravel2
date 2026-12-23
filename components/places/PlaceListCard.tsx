import React, { useMemo } from 'react';
import { buildPreferredNavigationActions, usePreferredNavigator } from './preferredNavigator'
import { Platform, StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import UnifiedTravelCard from '@/components/ui/UnifiedTravelCard';
import CardActionPressable from '@/components/ui/CardActionPressable';
import RelatedTravelActionStack from '@/components/travel/RelatedTravelActionStack'
import PlaceSaveHeartButton, { type PlaceSaveHeart } from './PlaceSaveHeartButton'
import PlaceSourcePager from '@/components/MapPage/Map/PlacePopupCard/PlaceSourcePager';
import { ReadyBookRelatedLink, useReadyBookAction } from '@/components/books/ReadyBookRelatedLink'

import { useThemedColors } from '@/hooks/useTheme';
import { SEMANTIC_ACTION_ICON } from '@/components/navigation/navigationActionMeta';
import {
  CardMeta,
  LabeledActionChip,
  MapActionChip,
  PlaceCardOverflowControl,
} from './PlaceListCard.parts';
import PlaceRatingBadge from './PlaceRatingBadge';
import type { ActionChip, PlaceListCardProps } from './PlaceListCard.types';
import { buildPlaceListCardActionModel } from './placeListCardActionModel';
import { translate as i18nT } from '@/i18n'


const IS_WEB = Platform.OS === 'web';

const PlaceListCard: React.FC<PlaceListCardProps> = ({
  title,
  gamesSlot,
  imageUrl,
  placeholderColor,
  placeholderBlurhash,
  categoryLabel,
  coord,
  badges = [],
  onCardPress,
  primaryActionAccessibilityLabel,
  onMediaPress,
  onCopyCoord,
  onShare,
  mapActions = [],
  preferNavigator = false,
  inlineActions = [],
  menuActions = [],
  quickActions = [],
  onAddPoint,
  addDisabled = false,
  isAdding = false,
  isSaved = false,
  width,
  imageHeight = 140,
  eagerImage = false,
  testID,
  style,
  fillHeight = false,
  showActionRow = true,
  webTouchAction,
  compact = false,
  titleLayout = 'overlay',
  titleNumberOfLines = 2,
  popupAligned = false,
  actionBudget = false,
  actionContextName,
  travelPointActionContextName,
  announceRatingVotes = false,
  relatedTravelUrl,
  relatedTravelImageUrl = imageUrl,
  relatedTravelTitle,
  relatedTravelId,
  sourcePointId,
  relatedTravelCountry,
  relatedTravelCity,
  rating = null,
  ratingSlot = null,
  sourcePager,
}) => {
  const colors = useThemedColors();
  const showTitleInContent = titleLayout === 'content';
  const styles = useMemo(
    () => createStyles(colors, compact, showTitleInContent, popupAligned),
    [colors, compact, showTitleInContent, popupAligned],
  );

  const webTravelPointName = Platform.OS === 'web' ? travelPointActionContextName : undefined
  const webNavigationContextName = Platform.OS === 'web' ? webTravelPointName ?? actionContextName : undefined
  const getAccessibleActionName = (action: string, name: string | undefined) => name
    ? i18nT('sharedStatic:cardAction.accessibleName', { action, name })
    : action
  const hasCoord = !!coord;
  // Книга карточки — только по точке-источнику (как и раньше), не по статье.
  const readyBook = useReadyBookAction(
    sourcePointId != null ? { pointId: sourcePointId, sourceTravelId: relatedTravelId } : {},
  );
  const relatedBookAction: ActionChip | null = readyBook
    ? { key: 'ready-book', icon: 'book', ...readyBook }
    : null;
  const isCompactActionCard = compact;
  const preferenceEnabled = preferNavigator && Platform.OS === 'web' && !!coord
  const { preferred, setPreferred } = usePreferredNavigator(preferenceEnabled)
  const navigationPreference = preferenceEnabled
    ? buildPreferredNavigationActions(mapActions, preferred, next => { void setPreferred(next) })
    : null
  const preferredAction = navigationPreference?.quickAction
  const effectiveInlineActions = preferredAction
    ? [...inlineActions.slice(0, 1), { ...preferredAction, key: 'preferred-' + preferredAction.key,
        accessibilityLabel: preferredAction.accessibilityLabel ?? getAccessibleActionName(preferredAction.title ?? preferredAction.label, webNavigationContextName) },
        ...inlineActions.slice(1)]
    : inlineActions
  const {
    hasActionRow,
    overflowActionLabel,
    overflowActionTitle,
    overflowActions,
    overflowHasMapActions,
    showInlineRelatedTravelActions,
    showCopyChip,
    showRowQuickActions,
    showShareChip,
    showTitleShare,
    showStandaloneRelatedBook,
    visibleInlineActions,
    visibleMapActions,
  } = buildPlaceListCardActionModel({
    actionBudget,
    hasCoord,
    inlineActions: effectiveInlineActions,
    isCompactActionCard,
    mapActions,
    menuActions: navigationPreference ? [...menuActions, ...navigationPreference.controls] : menuActions,
    onCopyCoord,
    onShare,
    popupAligned,
    quickActions,
    relatedBookAction,
    relatedTravelUrl,
    showActionRow,
    showTitleInContent,
  });
  // ♥ на карточке места = сохранить ЭТУ точку в «Мои точки» (08.11.2026).
  // Отдельной плитки/кнопки «Сохранить» больше нет: одно действие — одно место.
  // Без `onAddPoint` (например, карточка самих «Моих точек») ♥ связанной статьи
  // остаётся прежним — «Хочу поехать». В inline-раскладке ♥ точки тоже на фото,
  // а секция «Статус поездки» ниже несёт только статус (`statusOnly`).
  const placeSave: PlaceSaveHeart | undefined = onAddPoint
    ? { isSaved, onToggle: onAddPoint, busy: isAdding, disabled: addDisabled, actionContextName: webTravelPointName }
    : undefined;

  const favoriteAffordance = relatedTravelUrl && !showInlineRelatedTravelActions ? (
    <RelatedTravelActionStack
      relatedTravelUrl={relatedTravelUrl}
      relatedTravelId={relatedTravelId}
      fallbackTitle={relatedTravelTitle || title}
      fallbackImageUrl={relatedTravelImageUrl}
      fallbackCountry={relatedTravelCountry}
      fallbackCity={relatedTravelCity}
      placeSave={placeSave}
    />
  ) : placeSave ? (
    // Без статьи — или статус вынесен в подписанную секцию ниже: ♥ точки на фото.
    <PlaceSaveHeartButton {...placeSave} />
  ) : null

  // Popup parity: in popup-aligned mode the hero corner stack holds ONLY the two
  // primary affordances (♥ favorite + trip-status), exactly like the map popup
  // and the travel-points card. Any quick action (e.g. «Построить маршрут сюда»)
  // moves OUT of the corner into the action row as a labeled tile (see
  // `rowQuickActions` below) so the photo keeps just 2 corner icons.
  const cornerQuickActions = popupAligned ? [] : quickActions;
  const quickActionButtons = cornerQuickActions.map((action) => (
    <CardActionPressable
      key={action.key}
      accessibilityRole="button"
      accessibilityLabel={action.accessibilityLabel ?? action.title ?? action.label}
      onPress={action.onPress}
      title={action.title ?? action.label}
      style={({ pressed }) => [
        styles.fallbackFavButton,
        styles.quickActionButton,
        pressed && styles.iconBtnPressed,
      ]}
    >
      <Feather
        name={action.icon}
        size={18}
        color={colors.textOnPrimary ?? colors.textOnDark}
      />
    </CardActionPressable>
  ))

  const relatedTravelActions =
    quickActionButtons.length > 0 || favoriteAffordance ? (
      <View style={[styles.fallbackActionStack, popupAligned && styles.fallbackActionStackStart]}>
        {quickActionButtons}
        {favoriteAffordance}
      </View>
    ) : null

  // Rating pill always sits in the photo corner OPPOSITE the ♥/status action stack so
  // the two never collide: the action stack is left-aligned in popup layout and
  // right-aligned otherwise, so the badge takes the other corner accordingly.
  const ratingBadge = rating && rating.value != null ? (
    <PlaceRatingBadge rating={rating} announceWebVoteCount={announceRatingVotes} />
  ) : null

  return (
    <UnifiedTravelCard
      title={title}
      accessibilityLabel={primaryActionAccessibilityLabel}
      imageUrl={imageUrl}
      metaText={categoryLabel ?? undefined}
      onPress={onCardPress ?? (() => {})}
      // #3511: основное действие карточки места — выбор точки или фокус карты, не переход
      // на страницу; без адреса слой карточки на web — кнопка, а не ссылка.
      webHref={undefined}
      onMediaPress={onMediaPress}
      mediaFit="contain"
      imageHeight={imageHeight}
      width={width}
      testID={testID}
      style={[fillHeight && styles.fillHeight, style] as React.ComponentProps<typeof UnifiedTravelCard>['style']}
      wrapperStyle={fillHeight ? styles.fillHeight : undefined}
      heroTitleOverlay={!showTitleInContent}
      webHoverScale={false}
      webTouchAction={webTouchAction}
      leftTopSlot={popupAligned ? relatedTravelActions : (ratingBadge ?? undefined)}
      rightTopSlot={popupAligned ? (ratingBadge ?? undefined) : relatedTravelActions}
      rightTopSlotScrim={!popupAligned}
      mediaPlaceholderSlot={<View style={styles.mediaPlaceholder} />}
      contentSlot={
        <View style={[styles.content, fillHeight && styles.fillHeight]}>
          {showTitleInContent && (
            <View style={styles.titleBlock}>
              {!!categoryLabel && (
                <View style={styles.categoryPill}>
                  <Text style={styles.categoryPillText} numberOfLines={1}>
                    {categoryLabel}
                  </Text>
                </View>
              )}
              {showTitleShare && onShare ? (
                <View style={styles.titleShareRow}>
                  <Text
                    style={[styles.titleText, styles.titleTextFlex]}
                    numberOfLines={titleNumberOfLines}
                  >
                    {title}
                  </Text>
                  <CardActionPressable
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('map:components.places.PlaceListCard.podelitsya_v_telegram_a5cebf19')}
                    onPress={() => void onShare()}
                    title={i18nT('map:components.places.PlaceListCard.podelitsya_v_telegram_a5cebf19')}
                    style={({ pressed }) => [
                      styles.titleShareButton,
                      pressed && styles.iconBtnPressed,
                    ]}
                  >
                    <Feather name={SEMANTIC_ACTION_ICON.telegramShare} size={18} color={colors.primaryDark} />
                  </CardActionPressable>
                </View>
              ) : (
                <Text style={styles.titleText} numberOfLines={titleNumberOfLines}>
                  {title}
                </Text>
              )}
            </View>
          )}

          {sourcePager && <PlaceSourcePager {...sourcePager} colors={colors} compact={compact} inline />}

          <CardMeta
            showTitleInContent={showTitleInContent}
            categoryLabel={categoryLabel}
            badges={badges}
            compact={compact}
            styles={styles}
          />

          {gamesSlot}

          {ratingSlot ? <View style={styles.ratingSlot}>{ratingSlot}</View> : null}
          {/* Без ряда действий ссылка на книгу — отдельная иконка; иначе она действие ряда/листа. */}
          {showStandaloneRelatedBook && (
            <ReadyBookRelatedLink pointId={sourcePointId} sourceTravelId={relatedTravelId} iconOnly />
          )}

          {showInlineRelatedTravelActions && relatedTravelUrl ? (
            <View style={styles.inlineRelatedTravelActions}>
              <Text style={styles.inlineSectionLabel}>{i18nT('map:components.places.PlaceListCard.status_poezdki_718acbe9')}</Text>
              <RelatedTravelActionStack
                relatedTravelUrl={relatedTravelUrl}
                relatedTravelId={relatedTravelId}
                fallbackTitle={relatedTravelTitle || title}
                fallbackImageUrl={relatedTravelImageUrl}
                fallbackCountry={relatedTravelCountry}
                fallbackCity={relatedTravelCity}
                variant="inline"
                style={styles.inlineRelatedTravelActionStack}
                // ♥ точки — на фото; под подписью «Статус поездки» только статус.
                statusOnly={Boolean(placeSave)}
              />
            </View>
          ) : null}

          {hasActionRow && (
            <View style={[styles.actionsRow, fillHeight && styles.actionsRowPinned]}>
              {showRowQuickActions &&
                quickActions.map((action) => (
                  <LabeledActionChip
                    key={action.key}
                    accessibilityLabel={action.accessibilityLabel ?? action.title ?? action.label}
                    icon={action.icon}
                    iconColor={colors.textMuted}
                    label={action.label}
                    onPress={action.onPress}
                    styles={styles}
                    title={action.title ?? action.label}
                  />
                ))}

              {showCopyChip && onCopyCoord && (
                <LabeledActionChip
                  accessibilityLabel={getAccessibleActionName(i18nT('map:components.places.PlaceListCard.skopirovat_koordinaty_6eaf9e07'), webTravelPointName)}
                  icon="copy"
                  iconColor={colors.textMuted}
                  label={i18nT('map:components.places.PlaceListCard.koord_f65169a2')}
                  onPress={() => void onCopyCoord()}
                  styles={styles}
                  title={coord || i18nT('map:components.places.PlaceListCard.skopirovat_koordinaty_6eaf9e07')}
                />
              )}

              {showShareChip && onShare && (
                <LabeledActionChip
                  accessibilityLabel={i18nT('map:components.places.PlaceListCard.podelitsya_v_telegram_a5cebf19')}
                  icon={SEMANTIC_ACTION_ICON.telegramShare}
                  iconColor={colors.textMuted}
                  label={i18nT('map:components.places.PlaceListCard.telegram_5a2f6e04')}
                  onPress={() => void onShare()}
                  styles={styles}
                  title={i18nT('map:components.places.PlaceListCard.telegram_6d191220')}
                />
              )}

              {visibleMapActions.map((action) => (
                <MapActionChip
                  key={action.key}
                  action={action}
                  colors={colors}
                  styles={styles}
                />
              ))}

              {visibleInlineActions.map((action) => (
                <LabeledActionChip
                  webHref={action.webHref}
                  key={action.key}
                  accessibilityLabel={action.accessibilityLabel ?? action.title ?? action.label}
                  icon={action.icon}
                  iconColor={colors.textMuted}
                  label={action.label}
                  onPress={action.onPress}
                  styles={styles}
                  title={action.title ?? action.label}
                />
              ))}

              {overflowActions.length > 0 && (
                <PlaceCardOverflowControl
                  actions={overflowActions}
                  colors={colors}
                  compact={isCompactActionCard}
                  hasMapActions={overflowHasMapActions}
                  label={overflowActionLabel}
                  styles={styles}
                  title={overflowActionTitle}
                  accessibilityLabel={webNavigationContextName
                    ? getAccessibleActionName(overflowActionTitle, webNavigationContextName)
                    : undefined}
                />
              )}

            </View>
          )}

        </View>
      }
      mediaProps={{
        blurBackground: !!imageUrl,
        allowCriticalWebBlur: IS_WEB,
        blurRadius: 16,
        // #1208: поля вокруг `contain`-снимка заливает dominant_color манифеста.
        // На native тем же манифестом приходит blurhash — там слой рисует expo-image.
        placeholderColor,
        placeholderBlurhash: IS_WEB ? undefined : (placeholderBlurhash ?? undefined),
        loading: eagerImage ? 'eager' : 'lazy',
        priority: eagerImage ? 'high' : 'low',
        // #1221: здесь стоял `optimizeWeb: false` — карточка отдавала в `<img>`
        // адрес из API как есть, без `?w=`, а ownership-роут на запрос без ширины
        // отвечает МАСТЕРОМ с `no-store` (мимо кэша nginx и браузера). Замер прода
        // 2026-08-03 на `/places`: 12 из 12 медиа-запросов уходили голыми, 619 КБ,
        // при слоте 299×280 CSS — `address-image/355/…webp` приезжал 1024×768.
        // Ширину теперь считает `UnifiedTravelCard` от своего `width`.
      }}
      contentContainerStyle={[styles.contentContainer, fillHeight && styles.fillHeight]}
    />
  );
};

const createStyles = (
  colors: ReturnType<typeof useThemedColors>,
  compact: boolean,
  showTitleInContent: boolean,
  popupAligned: boolean,
) => {
  // Modern compact spacing scale (4pt grid).
  const padX = compact ? 12 : showTitleInContent ? 16 : 14
  const padY = compact ? 10 : showTitleInContent ? 14 : 12
  const stackGap = compact ? 6 : showTitleInContent ? 10 : 8
  const chipPadX = compact ? 9 : 11
  const chipPadY = compact ? 4 : 5
  const webTransition = (props: string) =>
    Platform.select({ web: { transition: props } as any })

  return StyleSheet.create({
    contentContainer: {
      paddingHorizontal: padX,
      paddingTop: padY,
      paddingBottom: padY,
    },
    mediaPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 16,
      backgroundColor: colors.backgroundSecondary,
    },
    content: {
      gap: stackGap,
    },
    // fillHeight: каждый уровень (обёртка → карточка → контент) растёт до высоты
    // родителя; `height: '100%'` от обёртки с auto-высотой не разрешается.
    fillHeight: {
      flexGrow: 1,
    },
    actionsRowPinned: {
      marginTop: 'auto',
    },
    titleBlock: {
      gap: compact ? 6 : 8,
    },
    titleText: {
      fontSize: compact ? 15 : 18,
      lineHeight: compact ? 20 : 24,
      fontWeight: '800',
      letterSpacing: compact ? -0.3 : -0.45,
      color: colors.text,
    },
    titleShareRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
    },
    titleTextFlex: {
      flex: 1,
    },
    titleShareButton: {
      flexShrink: 0,
      // Размер вью и есть тач-таргет: раньше он вытекал из `padding: 6` вокруг
      // иконки 18dp и давал 30dp (#1297, замер в браузере).
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: -2,
      borderRadius: 999,
      ...Platform.select({ web: { cursor: 'pointer' as any } }),
    },
    metaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: compact ? 6 : 8,
    },
    detailRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: compact ? 6 : 8,
    },
    // Plain inline category text (overlay layout, non-compact).
    categoryText: {
      fontSize: compact ? 11 : 12.5,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: colors.textMuted,
    },
    badgeText: {
      fontSize: compact ? 11 : 12,
      fontWeight: '600',
      color: colors.textMuted,
    },
    // Accent category pill (content layout title block).
    categoryPill: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      paddingHorizontal: chipPadX,
      paddingVertical: chipPadY,
      borderRadius: 999,
      backgroundColor: colors.primarySoft ?? colors.backgroundSecondary,
    },
    categoryPillText: {
      fontSize: compact ? 10.5 : 11.5,
      lineHeight: compact ? 13 : 15,
      color: colors.primaryText,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },
    // Neutral info pill (badges in content layout).
    detailChip: {
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: chipPadX,
      paddingVertical: chipPadY,
      borderRadius: 999,
      backgroundColor: colors.backgroundSecondary,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight,
    },
    detailChipText: {
      fontSize: compact ? 11 : 12,
      lineHeight: compact ? 14 : 16,
      color: colors.textMuted,
      fontWeight: '600',
      letterSpacing: 0.1,
    },
    // Subtle ghost pill (category in overlay/compact layout).
    metaChip: {
      maxWidth: '100%',
      paddingHorizontal: compact ? 8 : 9,
      paddingVertical: compact ? 3 : 4,
      borderRadius: 999,
      backgroundColor: colors.backgroundSecondary,
    },
    metaChipText: {
      fontSize: 10.5,
      lineHeight: 13,
      color: colors.textMuted,
      fontWeight: '700',
      letterSpacing: 0.2,
    },
    actionsRow: {
      flexDirection: 'row',
      // Popup-aligned: keep all tiles on ONE row spanning the full width (flex:1
      // chips shrink to fit) so labels are not pushed to a second line.
      flexWrap: popupAligned ? 'nowrap' : 'wrap',
      alignItems: 'flex-start',
      gap: compact ? 6 : 8,
      marginTop: 2,
    },
    iconBtnPressed: {
      opacity: 0.65,
      ...Platform.select({ web: { transform: 'scale(0.97)' as any } }),
    },
    fallbackActionStack: {
      flexDirection: 'column',
      alignItems: 'flex-end',
      gap: 6,
    },
    // Popup-aligned points card: hero TOP-LEFT corner stack (♥ + compact status),
    // matching the map popup — left-aligned instead of the default right corner.
    fallbackActionStackStart: {
      alignItems: 'flex-start',
    },
    fallbackFavButton: {
      alignSelf: 'flex-start',
      width: 44,
      height: 44,
      padding: 0,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.3)',
      ...Platform.select({ web: { cursor: 'pointer' as any } }),
    },
    // Own MeTravel rating row: sits between the meta chips and the action row,
    // so the score/stars read as part of the place info, not as another action.
    ratingSlot: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      columnGap: 12,
      marginTop: 2,
    },
    inlineRelatedTravelActions: {
      alignItems: 'flex-start',
      justifyContent: 'center',
      gap: compact ? 5 : 6,
    },
    inlineSectionLabel: {
      fontSize: compact ? 10.5 : 11.5,
      lineHeight: compact ? 13 : 15,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: 0.2,
    },
    inlineRelatedTravelActionStack: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
      flexWrap: 'wrap',
      gap: 8,
    },
    quickActionButton: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    iconBtnDisabled: {
      opacity: 0.45,
    },
    // Vertical icon+label action tile.
    // Popup-aligned mode: tiles distribute evenly across the FULL card width
    // (`flex:1, minWidth:0`) so 4 tiles each get ~¼ of the row and the labels
    // («Маршрут» / «Навигация») have room and never truncate. Non-popupAligned
    // (e.g. /places inline map-app chips) keep the fixed 56/62px width so many
    // inline chips don't squash.
    mapActionChip: {
      alignItems: 'center',
      justifyContent: 'flex-start',
      ...(popupAligned
        ? { flex: 1, minWidth: 0 }
        : { width: compact ? 56 : 62 }),
      minHeight: compact ? 54 : 60,
      paddingHorizontal: popupAligned ? 4 : 2,
      paddingVertical: compact ? 4 : 5,
      borderRadius: 14,
      gap: 5,
      ...webTransition('background-color 0.16s ease, transform 0.16s ease'),
    },
    mapActionIconBubble: {
      width: compact ? 34 : 38,
      height: compact ? 34 : 38,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.backgroundSecondary,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight,
    },
    mapActionLabel: {
      fontSize: compact ? 10 : 11,
      lineHeight: compact ? 12 : 14,
      fontWeight: '600',
      color: colors.textMuted,
      textAlign: 'center',
      // Popup-aligned tiles span the full card width, so the label uses the whole
      // tile (no cap → no «…» truncation). Non-popupAligned keeps the fixed cap.
      ...(popupAligned ? { alignSelf: 'stretch' } : { maxWidth: compact ? 56 : 62 }),
    },
    overflowMenuContent: {
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight,
      borderRadius: 14,
      minWidth: compact ? 184 : 208,
      ...Platform.select({
        web: { boxShadow: '0 8px 28px rgba(15,23,42,0.16)' as any },
      }),
    },
    overflowMenuItem: {
      minHeight: compact ? 42 : 46,
    },
    overflowMenuItemTitle: {
      fontSize: compact ? 13 : 14,
      fontWeight: '600',
      color: colors.text,
    },
  })
}

export default React.memo(PlaceListCard);
