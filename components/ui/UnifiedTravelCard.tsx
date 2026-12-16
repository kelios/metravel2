import { memo, useMemo, useState, useCallback, useEffect, useRef } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import type { StyleProp, ViewProps, ViewStyle } from 'react-native';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';

import Feather from '@expo/vector-icons/Feather';

import ImageCardMedia from '@/components/ui/ImageCardMedia';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useBreakpoints } from '@/hooks/useResponsive';
import { dispatchWebWindow } from '@/utils/externalLinks';
import { optimizeImageUrl, getOptimalImageWidth } from '@/utils/imageOptimization';
import { hapticImpact } from '@/utils/haptics';
// AND-16: Native spring animation on press
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { translate as i18nT } from '@/i18n'

import {
  CARD_TOP_SLOT_INSET,
  CARD_TOP_SLOT_Z_INDEX,
  CARD_HOVER_LIFT_TRANSFORM,
} from '@/components/ui/unifiedTravelCardTokens'
import { isPhoneLayout } from '@/utils/phoneLayout'

const MAP_PIN_ICON_STYLE = { marginRight: 4 } as const;
// Modern, легко читаемый sans-serif стек для подписей на изображении карточки.
const REFINED_CARD_TITLE_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const HERO_TITLE_OVERLAY_GRADIENT =
  'linear-gradient(to top, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0.18) 80%, rgba(0,0,0,0) 100%)';
export type UnifiedTravelCardBadge = {
  icon: keyof typeof Feather.glyphMap;
  backgroundColor: string;
  iconColor: string;
};

type Props = {
  title: string;
  accessibilityLabel?: string;
  /** Optional language markup; strings remain authoritative for labels and media. */
  renderText?: (text: string) => ReactNode;
  imageUrl?: string | null;
  metaText?: string | null;
  metaEndSlot?: ReactNode;
  rating?: number | null;
  ratingCount?: number;
  onPress: () => void;
  /** AND-13: Long press callback — used for share on native */
  onLongPress?: () => void;
  onMediaPress?: () => void;
  mediaFit?: 'contain' | 'cover';
  heroTitleOverlay?: boolean;
  heroTitleMaxLines?: number;
  badge?: UnifiedTravelCardBadge;
  leftTopSlot?: ReactNode;
  rightTopSlot?: ReactNode;
  /**
   * When the card has no image, a neutral grey placeholder is shown. Pass a slot
   * (category icon + label etc.) so the empty media area reads as intentional
   * instead of a broken/empty block.
   */
  mediaPlaceholderSlot?: ReactNode;
  /**
   * Render a subtle contrast scrim behind the rightTopSlot action buttons so
   * grey-on-grey controls (favourite/save) stay legible over a light/empty
   * media area.
   */
  rightTopSlotScrim?: boolean;
  bottomLeftSlot?: ReactNode;
  bottomRightSlot?: ReactNode;
  containerOverlaySlot?: ReactNode;
  contentSlot?: ReactNode;
  contentPosition?: 'belowMedia' | 'aboveMedia';
  mediaProps?: {
    placeholderBlurhash?: string;
    placeholderColor?: string | null;
    placeholderSrc?: string | null;
    blurRadius?: number;
    blurBackground?: boolean;
    allowCriticalWebBlur?: boolean;
    revealOnLoadOnly?: boolean;
    retainWebRequestOnRecycle?: boolean;
    recyclingKey?: string;
    priority?: 'low' | 'normal' | 'high';
    loading?: 'lazy' | 'eager';
    showImmediately?: boolean;
    optimizeWeb?: boolean;
    transition?: number;
    imageProps?: ComponentProps<typeof ImageCardMedia>['imageProps'];
    showLoadingIndicator?: boolean;
    webResponsiveSource?: ComponentProps<typeof ImageCardMedia>['webResponsiveSource'];
  };
  width?: number;
  imageHeight?: number;
  /**
   * #1487: пропорции медиа-бокса. Заданы — бокс живёт на `aspectRatio`, а
   * `imageHeight` остаётся только запасной высотой для обложек с неизвестными
   * пропорциями. Так слот `contain` совпадает с кадром и не оставляет плоских
   * полей `dominant_color` по бокам.
   */
  mediaAspectRatio?: number;
  /**
   * #1487: ширина медиа-слота, известная вызывающему (сетка/рейл). Идёт ТОЛЬКО
   * в сайзинг растра — native-URL Glide и intrinsic-подсказку web-`<img>`, — и
   * никогда в раскладку: геометрию задаёт `mediaAspectRatio`. Без неё на native
   * в `buildNativeSharpImageSource` не остаётся ни одного числа, и ExpoImage
   * тянет ОРИГИНАЛ обложки (регрессия #1103).
   */
  mediaSlotWidth?: number;
  /** Карточка смонтирована после гидратации: брейкпоинты без «нулевого» кадра (#3430). */ layoutClientOnly?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  insetMedia?: boolean;
  style?: StyleProp<ViewStyle>;
  /**
   * Стиль внешней обёртки. `style` ложится на контейнер внутри неё, поэтому
   * растяжение по родителю (`flexGrow`) без этого стиля до контейнера не доходит.
   */
  wrapperStyle?: StyleProp<ViewStyle>;
  testID?: string;
  webAsView?: boolean;
  webPressableProps?: any;
  /**
   * Web navigation owner. `external` is for callers that wrap the card in a
   * real `<a href>`: the card must then stay out of the tab/accessibility tree
   * and must not cancel the anchor's modifier/middle-click behavior.
   */
  webNavigationOwner?: 'card' | 'external';
  /**
   * #3500: адрес карточки для web. Слой основного действия (`role="link"`) тогда
   * рендерится настоящим `<a href>`, а не `<div role="link">` без адреса, на
   * котором краулеры собирают `<страница>/null`. Переход остаётся за `onPress`.
   */
  webHref?: string;
  visualVariant?: 'default' | 'featured';
  webHoverScale?: boolean;
  webTouchAction?: string;
  nativePressScaleEnabled?: boolean;
};

function UnifiedTravelCard({
  title,
  accessibilityLabel,
  renderText,
  imageUrl,
  metaText,
  metaEndSlot,
  rating: _rating,
  ratingCount: _ratingCount,
  onPress,
  onLongPress,
  onMediaPress,
  mediaFit = 'contain',
  heroTitleOverlay = false,
  heroTitleMaxLines = 2,
  badge,
  leftTopSlot,
  rightTopSlot,
  mediaPlaceholderSlot,
  rightTopSlotScrim = false,
  bottomLeftSlot,
  bottomRightSlot,
  containerOverlaySlot,
  contentSlot,
  contentPosition = 'belowMedia',
  mediaProps,
  width,
  imageHeight,
  mediaAspectRatio,
  mediaSlotWidth,
  layoutClientOnly = false,
  contentContainerStyle,
  insetMedia = false,
  style,
  wrapperStyle: wrapperStyleProp,
  testID,
  webPressableProps,
  webAsView = false,
  webNavigationOwner = 'card',
  webHref,
  visualVariant = 'default',
  webHoverScale = true,
  webTouchAction,
  nativePressScaleEnabled = true,
}: Props) {
  const isWeb = Platform.OS === 'web' || webAsView;
  const colors = useThemedColors();
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const isFeatured = visualVariant === 'featured';
  const enableWebHoverEffects = isWeb && webHoverScale;
  const { width: viewportWidth, isPhone, isLargePhone } = useBreakpoints({ clientOnly: layoutClientOnly });
  const isMobileDevice = isPhoneLayout({ width: viewportWidth, isPhone, isLargePhone });
  const cardActionLabel = accessibilityLabel ?? i18nT('shared:components.ui.UnifiedTravelCard.otkryt_marshrut_value1_12fea2fb', { value1: title });
  const mediaActionLabel = i18nT('shared:components.ui.UnifiedTravelCard.otkryt_foto_marshruta_value1_485b08c5', { value1: title });

  // AND-13: Long press handler with haptic feedback for share action
  const handleLongPress = useCallback(() => {
    if (onLongPress) {
      hapticImpact('medium');
      onLongPress();
    }
  }, [onLongPress]);

  // AND-16: Native spring animation on press (scale down → up)
  const pressScale = useSharedValue(1);
  const animatedCardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));
  const handlePressIn = useCallback(() => {
    if (!isWeb && nativePressScaleEnabled) {
      pressScale.value = withSpring(0.97, { damping: 15, stiffness: 300 });
    }
  }, [isWeb, nativePressScaleEnabled, pressScale]);
  const handlePressOut = useCallback(() => {
    if (!isWeb && nativePressScaleEnabled) {
      pressScale.value = withSpring(1, { damping: 12, stiffness: 200 });
    }
  }, [isWeb, nativePressScaleEnabled, pressScale]);
  const optimizedImageUrl = useMemo(() => {
    if (!imageUrl || !isWeb) return imageUrl ?? null;
    if (mediaProps?.optimizeWeb === false) return imageUrl;

    const targetWidth =
      typeof width === 'number'
        ? width
        : isFeatured
          ? 480
          : 320;

    // Bake devicePixelRatio (capped at 2 on web) into the requested width so
    // retina screens receive a sharp variant instead of an upscaled low-res image.
    // Without this the proxy returned a CSS-pixel-sized image (e.g. 320px) that the
    // browser then stretched ~2x on retina, producing the visible blur.
    const requestWidth = getOptimalImageWidth(targetWidth);

    return (
      optimizeImageUrl(imageUrl, {
        width: requestWidth,
        quality: isFeatured ? 66 : 60,
        fit: mediaFit === 'contain' ? 'contain' : 'cover',
      }) ?? imageUrl
    );
  }, [imageUrl, isFeatured, isWeb, mediaFit, mediaProps?.optimizeWeb, width]);
  const [imageFailed, setImageFailed] = useState(false);
  // A transient hiccup from the on-the-fly resize proxy (502/timeout under load)
  // would otherwise blank the cover permanently, because imageFailed only clears
  // when the URL changes. Retry once with a cache-busting param before giving up.
  const [retryNonce, setRetryNonce] = useState(0);
  const retriedRef = useRef(false);
  // Reset the failed flag when the image source changes so that recycled list
  // cells (FlashList/FlatList) render a new valid URL instead of staying broken.
  useEffect(() => {
    setImageFailed(false);
    setRetryNonce(0);
    retriedRef.current = false;
  }, [optimizedImageUrl]);
  const displayImageUrl = useMemo(() => {
    if (!optimizedImageUrl || retryNonce === 0) return optimizedImageUrl;
    return `${optimizedImageUrl}${optimizedImageUrl.includes('?') ? '&' : '?'}retry=${retryNonce}`;
  }, [optimizedImageUrl, retryNonce]);
  const handleImageLoad = useCallback(() => {
    setImageFailed(false);
  }, []);
  const handleImageError = useCallback(() => {
    if (!retriedRef.current) {
      retriedRef.current = true;
      setRetryNonce(Date.now());
      return;
    }
    setImageFailed(true);
  }, []);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          backgroundColor: colors.surface,
          borderRadius: 14,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.borderLight,
          ...Platform.select({
            web: {
              boxShadow: (colors.boxShadows as any)?.medium ?? DESIGN_TOKENS.shadows.card,
              transition: 'transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease',
              display: 'flex',
              flexDirection: 'column',
              contain: 'layout style',
            } as any,
            default: DESIGN_TOKENS.shadowsNative.light,
          }),
        },
        containerHovered: {
          ...Platform.select({
            web: {
              // ANIM-02: optional scale + translateY hover effect for dense grids
              ...(webHoverScale ? { transform: CARD_HOVER_LIFT_TRANSFORM } : { transform: 'translateY(-3px)' }),
              borderColor: colors.primary,
              boxShadow: '0 12px 32px rgba(59, 130, 246, 0.15), 0 8px 16px rgba(0, 0, 0, 0.1), 0 0 0 1px rgba(59, 130, 246, 0.1)',
            } as any,
          }),
        },
        containerFocused: {
          ...Platform.select({
            web: {
              borderColor: colors.primary,
              boxShadow: `${DESIGN_TOKENS.shadows.light}, 0 0 0 3px ${colors.primaryAlpha30}`,
            } as any,
          }),
        },
        containerFeatured: {
          borderWidth: 1,
          borderColor: colors.primaryAlpha30,
          ...Platform.select({
            web: {
              boxShadow: DESIGN_TOKENS.shadows.medium,
              transition: 'transform 0.3s ease, box-shadow 0.3s ease, border-color 0.2s ease',
              backgroundImage: `linear-gradient(180deg, ${colors.surface} 0%, ${colors.backgroundSecondary} 100%)`,
              backgroundRepeat: 'no-repeat',
              contain: 'layout style',
            } as any,
          }),
        },
        containerFeaturedHovered: {
          ...Platform.select({
            web: {
              ...(webHoverScale ? { transform: 'translateY(-4px) scale(1.01)' } : null),
              borderColor: colors.primaryAlpha40,
              boxShadow: `${DESIGN_TOKENS.shadows.heavy}, 0 12px 28px ${colors.primaryAlpha30}`,
            } as any,
          }),
        },
        imageContainer: {
          width: '100%',
          // CARD-01: Используем единый токен высоты изображения вместо hardcoded
          // Парити mobile web ↔ Android: одинаковая высота фото на обеих платформах
          // (раньше native был на 20px ниже без обоснования).
          height: DESIGN_TOKENS.cardImageHeights.medium,
          position: 'relative',
          // Native Fabric: an ExpoImage child with contentFit reports an intrinsic
          // aspect ratio that can override this fixed height; clip + flexShrink:0
          // keep the media box at exactly `height` instead of the photo's ratio.
          overflow: 'hidden',
          flexShrink: 0,
          backgroundColor: colors.backgroundSecondary,
        },
        imageContainerInset: {
          overflow: 'hidden',
          borderRadius: DESIGN_TOKENS.radii.lg,
          marginHorizontal: DESIGN_TOKENS.spacing.sm,
          marginBottom: DESIGN_TOKENS.spacing.sm,
        },
        imagePlaceholder: {
          ...StyleSheet.absoluteFill,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: colors.backgroundSecondary,
          borderBottomWidth: 1,
          borderBottomColor: colors.borderLight,
        },
        // CARD-03: Иконка-подсказка «фото кликабельно»
        mediaActionHint: {
          position: 'absolute',
          bottom: 8,
          right: 8,
          width: 28,
          height: 28,
          borderRadius: 8,
          backgroundColor: 'rgba(0,0,0,0.35)',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 3,
        },
        imageTitleOverlay: {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: 14,
          paddingTop: 32,
          paddingBottom: 14,
          alignItems: 'stretch',
        },
        imageTitleOverlayBg: {
          ...StyleSheet.absoluteFill,
          ...(isWeb
            ? ({
                backgroundImage: HERO_TITLE_OVERLAY_GRADIENT,
              } as any)
            : ({ backgroundColor: 'rgba(0,0,0,0.55)' } as any)),
        },
        imageTitleOverlayText: {
          fontSize: isWeb ? 16 : 15,
          fontWeight: '600',
          lineHeight: isWeb ? 21 : 20,
          color: colors.textOnDark,
          letterSpacing: -0.3,
          textAlign: 'left',
          ...(isWeb
            ? {
                fontFamily: REFINED_CARD_TITLE_FONT_FAMILY,
                textShadow: '0 1px 8px rgba(0,0,0,0.45)',
                WebkitFontSmoothing: 'antialiased',
                MozOsxFontSmoothing: 'grayscale',
              } as any
            : {
                textShadowColor: 'rgba(0,0,0,0.5)',
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 6,
              }),
        },
        imageVignetteOverlay: {},
        imageVignetteOverlayFeatured: {
          ...StyleSheet.absoluteFill,
          ...Platform.select({
            web: ({
              backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0) 42%, ${colors.overlay} 100%)`,
              pointerEvents: 'none',
            } as any),
          }),
        },
        rightTopSlot: {
          position: 'absolute',
          top: CARD_TOP_SLOT_INSET,
          right: CARD_TOP_SLOT_INSET,
          zIndex: CARD_TOP_SLOT_Z_INDEX,
        },
        rightTopSlotScrim: {
          padding: 4,
          borderRadius: DESIGN_TOKENS.radii.pill,
          backgroundColor: colors.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.borderLight,
          ...Platform.select({
            web: { boxShadow: '0 2px 8px rgba(15,23,42,0.16)' as any },
          }),
        },
        leftTopSlot: {
          position: 'absolute',
          top: CARD_TOP_SLOT_INSET,
          left: CARD_TOP_SLOT_INSET,
          zIndex: CARD_TOP_SLOT_Z_INDEX,
        },
        bottomLeftSlot: {
          position: 'absolute',
          left: 10,
          bottom: 10,
          zIndex: 10,
        },
        bottomRightSlot: {
          position: 'absolute',
          right: 10,
          bottom: 10,
          zIndex: 10,
        },
        badge: {
          position: 'absolute',
          top: 10,
          right: 10,
          width: 24,
          height: 24,
          borderRadius: 999,
          justifyContent: 'center',
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.borderLight,
        },
        content: {
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: 10,
          backgroundColor: colors.surface,
          gap: 0,
          // `flex: 0` expands to a zero flex-basis on web. Inside a card with a
          // constrained height that collapses the title/meta block to 0px and
          // lets its children overflow invisibly. Keep the block non-shrinking
          // while preserving its natural content height.
          ...(isWeb ? { flexShrink: 0 } : {}),
        },
        contentAboveMedia: {
          paddingBottom: 6,
        },
        title: {
          fontSize: 14,
          fontWeight: '600',
          color: colors.text,
          lineHeight: 18,
          letterSpacing: -0.2,
        },
        metaRow: {
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 18,
        },
        metaText: {
          fontSize: 13,
          fontWeight: '600',
          color: colors.textSecondary,
          flex: 1,
        },
      }),
    [colors, isWeb, webHoverScale],
  );

  // On web we avoid rendering <button> because cards often contain interactive children
  // (e.g. favorite button). Nested <button> triggers validateDOMNesting warnings.
  const ContainerComponent: any = isWeb || webPressableProps ? View : Pressable;
  // #3511: роль «ссылка» — только с настоящим адресом. Без `webHref` слой — кнопка:
  // `<div role="link">` без href краулеры превращают в `<страница>/null`.
  // Клик мышью приходит на контейнер (слой не принимает указатель): клик с модификатором
  // и средняя кнопка открывают адрес в новой вкладке там (см. `containerProps`).
  const defaultWebProps = useMemo(
    () => ({
      tabIndex: 0,
      role: webHref ? 'link' : 'button',
      href: webHref,
      'aria-label': cardActionLabel,
      onClick: (e: any) => {
        const target = e?.target as any;
        if (target?.closest?.('[data-card-action="true"]')) {
          return;
        }
        e?.preventDefault?.();
        onPress();
      },
      onKeyDown: (e: any) => {
        if (e.key === 'Enter' || e.key === ' ') {
          const target = e?.target as any;
          if (target?.closest?.('[data-card-action="true"]')) {
            return;
          }
          e.preventDefault();
          onPress();
        }
      },
    }),
    [cardActionLabel, onPress, webHref],
  );

  const webPrimaryActionProps = useMemo(() => {
    if (!isWeb || webNavigationOwner === 'external') return null;
    const merged = { ...defaultWebProps, ...webPressableProps };
    // Чужая роль из webPressableProps (например checkbox режима выбора) адреса не несёт.
    const { href: _mergedHref, ...withoutHref } = merged;
    const actionProps = merged.role === 'link' ? merged : withoutHref;
    return {
      ...actionProps,
      onClick: (event: any) => {
        event?.stopPropagation?.();
        actionProps.onClick?.(event);
      },
      style: {
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
      },
    };
  }, [defaultWebProps, isWeb, webNavigationOwner, webPressableProps]);

  const containerProps = useMemo(() => {
    if (!isWeb) return { onPress, ...(onLongPress ? { onLongPress: handleLongPress } : {}) };

    const base = {
      ...(webNavigationOwner === 'external' ? {} : defaultWebProps),
      ...webPressableProps,
    };
    const originalMouseEnter = base?.onMouseEnter;
    const originalMouseLeave = base?.onMouseLeave;
    const originalFocus = base?.onFocus;
    const originalBlur = base?.onBlur;
    const originalClick = base?.onClick;
    // #3511: слой-ссылка не принимает указатель (`pointerEvents: 'none'`, иначе перекрыл бы
    // вложенные кнопки), поэтому клик мышью приходит на контейнер, а не на `<a>`. Клик с
    // модификатором и средняя кнопка открывают тот же адрес в новой вкладке, как у ссылки.
    const linkHref = base?.role === 'link' ? base.href : undefined;
    const openInNewTab = (e: any) => {
      if (!linkHref || e?.defaultPrevented || e?.target?.closest?.('[data-card-action="true"]')
        || !(e?.button === 1 || e?.metaKey || e?.ctrlKey || e?.shiftKey)) return false;
      e.preventDefault();
      dispatchWebWindow(linkHref, { target: '_blank', windowFeatures: 'noopener' });
      return true;
    };
    const {
      role: _role,
      // Адрес — только у слоя основного действия: контейнер с href стал бы вторым <a>.
      href: _href,
      tabIndex: _tabIndex,
      'aria-label': _ariaLabel,
      'aria-checked': _ariaChecked,
      'aria-pressed': _ariaPressed,
      onKeyDown: _onKeyDown,
      ...containerEventProps
    } = base;

    return {
      ...containerEventProps,
      ...(linkHref
        ? { onClick: (e: any) => { if (!openInNewTab(e)) originalClick?.(e); }, onAuxClick: openInNewTab }
        : null),
      onMouseEnter: (e: any) => {
        if (enableWebHoverEffects) {
          setIsHovered(true);
        }
        originalMouseEnter?.(e);
      },
      onMouseLeave: (e: any) => {
        if (enableWebHoverEffects) {
          setIsHovered(false);
        }
        originalMouseLeave?.(e);
      },
      onFocus: (e: any) => {
        setIsFocused(true);
        originalFocus?.(e);
      },
      onBlur: (e: any) => {
        setIsFocused(false);
        originalBlur?.(e);
      },
    };
  }, [
    defaultWebProps,
    enableWebHoverEffects,
    isWeb,
    onPress,
    onLongPress,
    handleLongPress,
    webNavigationOwner,
    webPressableProps,
  ]);

  const showHeroTitle = heroTitleOverlay && title.trim().length > 0;
  const normalizedMetaText = typeof metaText === 'string' ? metaText.trim() : '';
  const displayMetaText = normalizedMetaText || i18nT('sharedStatic:travel.locationPending');

  // AND-16: Wrap in Animated.View for native spring, plain View for web
  const shouldUseNativePressScale = !isWeb && nativePressScaleEnabled;
  // Оба варианта принимают ViewProps; явный тип снимает несовместимость сигнатур
  // Animated.View и View в RN 0.88 (JSX требует единую конструктор-сигнатуру).
  const CardWrapper = (shouldUseNativePressScale ? Animated.View : View) as React.ComponentType<ViewProps>;
  const wrapperStyle = shouldUseNativePressScale
    ? [animatedCardStyle, typeof width === 'number' ? { width } : undefined, wrapperStyleProp]
    : [typeof width === 'number' ? { width } : undefined, wrapperStyleProp];
  // #1487: `imageHeight === 0` остаётся способом скрыть медиа-бокс целиком,
  // пропорции его не воскрешают.
  const hasMediaAspectRatio =
    typeof mediaAspectRatio === 'number' &&
    Number.isFinite(mediaAspectRatio) &&
    mediaAspectRatio > 0 &&
    imageHeight !== 0;
  // Число для сайзинга растра. При адаптивном слоте в `ImageCardMedia` уходит
  // ТОЛЬКО `width` (оценка ширины слота): `buildNativeSharpImageSource` берёт
  // `baseWidth = width ?? height`, так что ширины достаточно для `?w=` (#1103).
  // `height` при пропорциях не передаётся вовсе — числовая высота доезжает до
  // `OptimizedImage` и на native ложится жёсткой высотой ExpoImage поверх
  // `height:'100%'`; при оценке слота от вьюпорта это высота БОЛЬШЕ реального
  // бокса, contain центрирует кадр в ней, и `overflow:'hidden'` медиа-бокса
  // срезает низ фото. Принудительный 100%-стиль ниже держит только КОРЕНЬ
  // ImageCardMedia и до ExpoImage не доходит.
  const mediaRasterWidth = hasMediaAspectRatio
    ? typeof mediaSlotWidth === 'number' && mediaSlotWidth > 0
      ? Math.round(mediaSlotWidth)
      : typeof width === 'number' && width > 0
        ? Math.round(width)
        : undefined
    : typeof width === 'number'
      ? width
      : undefined;
  const mediaPixelHeight = hasMediaAspectRatio
    ? undefined
    : typeof imageHeight === 'number'
      ? imageHeight
      : undefined;
  const mediaNode = (
    <View
      key="media"
      style={[
        styles.imageContainer,
        // #1487: пропорции кадра вместо фиксированной высоты. Ветки взаимно
        // исключающие намеренно: `maxHeight` из фиксированной высоты зажал бы
        // бокс обратно, а `height: 'auto'` обязателен, чтобы перебить высоту из
        // `styles.imageContainer` — иначе и Yoga, и CSS оставят прежний бокс, а
        // `aspectRatio` уйдёт в ширину.
        hasMediaAspectRatio
          ? { aspectRatio: mediaAspectRatio, height: 'auto' as const }
          : typeof imageHeight === 'number'
            ? { height: imageHeight, maxHeight: imageHeight }
            : null,
        imageHeight === 0 && { display: 'none' },
        insetMedia ? styles.imageContainerInset : null,
      ]}
      accessible={false}
      importantForAccessibility="no"
    >
      {optimizedImageUrl && !imageFailed ? (
        <>
          <ImageCardMedia
            liquidGlass
            src={mediaProps?.webResponsiveSource?.src ?? displayImageUrl}
            alt={title}
            width={mediaRasterWidth}
            height={mediaPixelHeight}
            fit={mediaFit}
            blurBackground={mediaProps?.blurBackground ?? true}
            allowCriticalWebBlur={mediaProps?.allowCriticalWebBlur ?? false}
            revealOnLoadOnly={mediaProps?.revealOnLoadOnly ?? false}
            retainWebRequestOnRecycle={mediaProps?.retainWebRequestOnRecycle ?? false}
            blurRadius={mediaProps?.blurRadius ?? 16}
            placeholderBlurhash={mediaProps?.placeholderBlurhash}
            placeholderColor={mediaProps?.placeholderColor}
            placeholderSrc={mediaProps?.placeholderSrc}
            recyclingKey={mediaProps?.recyclingKey}
            style={[
              StyleSheet.absoluteFill,
              // #1487: числа выше нужны URL, а не раскладке. `absoluteFill` сам
              // по себе не гасит `width`/`height` из пропов (и в CSS, и в Yoga
              // явный размер выигрывает у пары инсетов), поэтому бокс явно
              // возвращается к размеру родителя — им управляет `aspectRatio`.
              hasMediaAspectRatio ? ({ width: '100%', height: '100%' } as const) : null,
              isWeb && onMediaPress ? ({ pointerEvents: 'none' } as any) : null,
            ]}
            loading={mediaProps?.loading ?? (isWeb ? 'lazy' : 'lazy')}
            priority={mediaProps?.priority ?? (isWeb ? 'low' : 'normal')}
            showImmediately={mediaProps?.showImmediately ?? false}
            optimizeWeb={mediaProps?.optimizeWeb ?? true}
            transition={mediaProps?.transition}
            imageProps={mediaProps?.imageProps}
            showLoadingIndicator={mediaProps?.showLoadingIndicator ?? true}
            webResponsiveSource={mediaProps?.webResponsiveSource}
            onLoad={handleImageLoad}
            onError={handleImageError}
          />
        </>
      ) : (
        <View
          testID="image-stub"
          style={[
            styles.imagePlaceholder,
            isWeb && onMediaPress ? ({ pointerEvents: 'none' } as any) : null,
          ]}
          {...(process.env.NODE_ENV === 'test'
            ? {}
            : ({ accessibilityElementsHidden: true, 'aria-hidden': true } as any))}
        >
          {mediaPlaceholderSlot ?? (
            <Feather name="image" size={28} color={colors.textMuted} />
          )}
        </View>
      )}

      {onMediaPress ? (
        isWeb ? (
          <View
            style={StyleSheet.absoluteFill}
            {...({
              tabIndex: 0,
              role: 'button',
              'aria-label': mediaActionLabel,
              onClick: (e: any) => {
                e?.preventDefault?.();
                e?.stopPropagation?.();
                onMediaPress();
              },
              onKeyDown: (e: any) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e?.stopPropagation?.();
                  onMediaPress();
                }
              },
              // Только `dataSet`: сырой `data-*` react-native-web с RN-компонента
              // в DOM не переносит, и маркер, по которому карточка отличает клик
              // по своей кнопке от клика по себе, молча отсутствовал.
              dataSet: { cardAction: 'true' },
              style: { cursor: 'pointer', position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
            } as any)}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mediaActionLabel}
            onPress={onMediaPress}
            style={StyleSheet.absoluteFill}
            {...({ dataSet: { cardAction: 'true' } } as any)}
          />
        )
      ) : null}

      {onMediaPress && !showHeroTitle ? (
        <View style={[styles.mediaActionHint, { pointerEvents: 'none' }]}>
          <Feather name="maximize-2" size={14} color={colors.textOnDark} />
        </View>
      ) : null}

      {showHeroTitle ? (
        <View style={StyleSheet.absoluteFill}>
          <View style={styles.imageVignetteOverlay} />
          {isFeatured ? <View style={styles.imageVignetteOverlayFeatured} /> : null}
          <View style={styles.imageTitleOverlay}>
            <View style={styles.imageTitleOverlayBg} />
            <Text style={styles.imageTitleOverlayText} numberOfLines={heroTitleMaxLines}>
              {renderText ? renderText(title) : title}
            </Text>
          </View>
        </View>
      ) : null}

      {containerOverlaySlot ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            isWeb ? ({ pointerEvents: 'none' } as any) : ({ pointerEvents: 'box-none' } as any),
          ]}
        >
          {containerOverlaySlot}
        </View>
      ) : null}
      {leftTopSlot ? <View style={styles.leftTopSlot}>{leftTopSlot}</View> : null}
      {rightTopSlot ? (
        <View
          style={[
            styles.rightTopSlot,
            rightTopSlotScrim && (!optimizedImageUrl || imageFailed) ? styles.rightTopSlotScrim : null,
          ]}
        >
          {rightTopSlot}
        </View>
      ) : null}
      {badge ? (
        <View style={[styles.badge, { backgroundColor: badge.backgroundColor }]}>
          <Feather name={badge.icon as any} size={14} color={badge.iconColor} />
        </View>
      ) : null}
      {bottomLeftSlot ? <View style={styles.bottomLeftSlot}>{bottomLeftSlot}</View> : null}
      {bottomRightSlot ? <View style={styles.bottomRightSlot}>{bottomRightSlot}</View> : null}
    </View>
  );
  const contentNode = contentSlot != null ? (
    <View
      key="content"
      style={[
        styles.content,
        contentPosition === 'aboveMedia' ? styles.contentAboveMedia : null,
        contentContainerStyle,
      ]}
    >
      {contentSlot}
    </View>
  ) : (
    <View key="content-default" style={styles.content}>
      {!heroTitleOverlay && (
        <Text style={styles.title} numberOfLines={isMobileDevice ? 1 : 2} ellipsizeMode="tail">
          {renderText ? renderText(title) : title}
        </Text>
      )}
      <View style={styles.metaRow}>
        <Feather name="map-pin" size={12} color={colors.textMuted} style={MAP_PIN_ICON_STYLE as any} />
        <Text style={styles.metaText} numberOfLines={1} ellipsizeMode="tail">
          {renderText ? renderText(displayMetaText) : displayMetaText}
        </Text>
        {metaEndSlot}
      </View>
    </View>
  );
  const orderedContent = contentPosition === 'aboveMedia'
    ? [contentNode, mediaNode]
    : [mediaNode, contentNode];

  return (
    <CardWrapper style={wrapperStyle as any}>
    <ContainerComponent
      {...containerProps}
      // AND-16: Press handlers for spring animation on native
      {...(!isWeb ? { onPressIn: handlePressIn, onPressOut: handlePressOut } : {})}
      style={[
        styles.container,
        enableWebHoverEffects && !isFeatured && isHovered && styles.containerHovered,
        isFeatured && styles.containerFeatured,
        isFeatured && enableWebHoverEffects && isHovered && styles.containerFeaturedHovered,
        isWeb && isFocused && styles.containerFocused,
        typeof width === 'number' ? { width } : null,
        isWeb ? ({ touchAction: webTouchAction ?? 'pan-y' } as any) : null,
        style,
      ]}
      accessibilityRole={isWeb ? undefined : 'button'}
      accessibilityLabel={isWeb ? undefined : cardActionLabel}
      testID={testID}
      // AND-27: Material Design ripple effect on Android
      {...(!isWeb ? { android_ripple: { color: 'rgba(0,0,0,0.08)', borderless: false } } : {})}
      {...Platform.select({ web: { cursor: 'pointer' } as any })}
    >
      {webPrimaryActionProps ? <View {...(webPrimaryActionProps as any)} /> : null}
      {orderedContent}
    </ContainerComponent>
    </CardWrapper>
  );
}

export default memo(UnifiedTravelCard);
