import React, { useEffect, useMemo, useRef } from 'react'
import {
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { useTheme, useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { useSafeAreaInsetsSafe as useSafeAreaInsets } from '@/hooks/useSafeAreaInsetsSafe'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { createMapPopupComponent } from './Map/createMapPopupComponent'
import { useUserLocationSignal } from './Map/userLocationSignal'
import type { Point } from './Map/types'
import { translate as i18nT } from '@/i18n'


const IS_WEB = Platform.OS === 'web'
const SWIPE_CLOSE_THRESHOLD_PX = 64
const WEB_COMPAT_CLICK_GUARD_MS = 700
const WEB_COMPAT_CLICK_RADIUS_PX = 24
const cancelWebCloseContinuation = (event: any) => {
  event?.preventDefault?.()
  event?.stopPropagation?.()
  event?.nativeEvent?.preventDefault?.()
  event?.nativeEvent?.stopPropagation?.()
  event?.nativeEvent?.stopImmediatePropagation?.()
}
const guardWebCompatibilityClick = (event: any) => {
  if (!IS_WEB || typeof document === 'undefined') return

  const nativeEvent = event?.nativeEvent ?? event
  const changedTouch = nativeEvent?.changedTouches?.[0]
  const clientX = Number(changedTouch?.clientX ?? nativeEvent?.clientX)
  const clientY = Number(changedTouch?.clientY ?? nativeEvent?.clientY)
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return

  let timeoutId: ReturnType<typeof setTimeout> | null = null
  const cleanup = () => {
    document.removeEventListener('click', stopCompatibilityClick, true)
    document.removeEventListener('pointerdown', cleanup, true)
    if (timeoutId != null) clearTimeout(timeoutId)
  }
  const stopCompatibilityClick = (clickEvent: MouseEvent) => {
    const isSameTouchPoint =
      Math.abs(clickEvent.clientX - clientX) <= WEB_COMPAT_CLICK_RADIUS_PX &&
      Math.abs(clickEvent.clientY - clientY) <= WEB_COMPAT_CLICK_RADIUS_PX
    if (!isSameTouchPoint) return

    clickEvent.preventDefault()
    clickEvent.stopPropagation()
    clickEvent.stopImmediatePropagation()
    cleanup()
  }

  document.addEventListener('click', stopCompatibilityClick, true)
  // Совместимый click закрывающего жеста всегда приходит раньше pointerdown
  // следующего. Chromium-мышь его не шлёт (карточка размонтирована на pointerup),
  // а тач ставит гард дважды (pointerup + touchend) — без снятия на новом жесте
  // гард съедал бы первое нажатие в той же точке, например «Маршрут» (#2813).
  document.addEventListener('pointerdown', cleanup, true)
  timeoutId = setTimeout(cleanup, WEB_COMPAT_CLICK_GUARD_MS)
}
// Android renders elevated descendants (map FABs / WebView controls) above a
// later sibling unless the sibling establishes its own native Z plane.  The
// place-card root must own that plane so its backdrop receives taps and every
// map control stays below the hero while the card is open.
const NATIVE_CARD_OVERLAY_ELEVATION = 32
// Native bottom sheet: vertical budget the block below the hero needs, so the
// hero can take the rest without forcing a scroll on tall content.
// Hero-caption relayout: title/address/chips/coordinates moved ONTO the photo
// (PlacePopupCard hero caption). #1779 moved the ♥/«Был здесь» pair there too, so
// below the hero only the 4-icon action row remains. Recomputed: handle row ~44 +
// footer paddings ~18 + divider ~9 + action row (44 bubble + label) ~73 + body pad
// ~12 ≈ 156; 176 keeps slack for the future inline rating row (#986). Оставить
// прежние 224 значило бы и дальше резать фото под ряд, которого уже нет.
const NATIVE_CONTENT_RESERVE = 176

type MapPlaceBottomCardProps = {
  /** Selected single marker; when null the card is not rendered. */
  point: Point | null
  /** Live user location for distance/time + «Маршрут» action. */
  userLocation: { latitude: number; longitude: number } | null
  /** Close the card (button / swipe / map tap). */
  onClose: () => void
  /** Bottom inset so the card clears the global dock / tab bar. */
  bottomInset?: number
  /** Top inset so the sheet's max-height leaves the app header visible. */
  topInset?: number
  /** #3583 — основная карта: «Старт здесь» / «Финиш здесь» в режиме «Маршрут». */
  offerRouteEndpoints?: boolean
}

/**
 * #207 — maps.me-style bottom-anchored sheet for a tapped single marker on the
 * mobile map. The map stays visible above it; the sheet is content-sized (caps at
 * `nativeSheetMaxHeight`) and slides up from the bottom over a soft backdrop.
 *
 * Reuses the SAME content as the Leaflet popup: `createMapPopupComponent` returns
 * a component that renders `PlacePopupCard` (photo via ImageCardMedia contain+blur,
 * title, category · distance · drive time, address, actions) WITHOUT the Leaflet
 * popup wrapper, so it drops straight into the sheet.
 */
const MapPlaceBottomCard: React.FC<MapPlaceBottomCardProps> = ({
  point,
  userLocation,
  onClose,
  bottomInset = 0,
  topInset = 0,
  offerRouteEndpoints = false,
}) => {
  const colors = useThemedColors()
  const themeContextValue = useTheme()
  const insets = useSafeAreaInsets()
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions()
  // On mobile web the card uses a BOUNDED bottom sheet (maps.me-style): the map
  // stays visible above it, the photo is a fixed hero, and the caption/actions
  // scroll beneath it so every element stays reachable and the photo never jerks
  // when «Ещё» expands. Native uses a bottom-anchored content-sized sheet.
  const isFullscreenWeb = IS_WEB && viewportWidth <= 560
  const styles = useMemo(() => getStyles(colors), [colors])

  // createMapPopupComponent reads userLocation from a subscribe-able signal: precise
  // coordinates via `.current` (no re-render per GPS tick — factory identity stays
  // stable, no remount → no lost state), plus a coarse `hasLocation()` boolean the
  // popup subscribes to so «Маршрут» + distance chip appear the moment the first fix
  // arrives (null→present), instead of only after an unrelated re-render (#…).
  const userLocationSignal = useUserLocationSignal(
    userLocation ? { lat: userLocation.latitude, lng: userLocation.longitude } : null,
  )

  const topChromeInset = Math.max(0, topInset || 0)
  const bottomChromeInset = (bottomInset || 0) + (insets?.bottom ?? 0)
  // `bottomInset` carries a +16 breathing-room baked into NATIVE_MOBILE_BOTTOM_DOCK_INSET
  // (= tabBarHeight + 16). The dock itself only occupies tabBarHeight + safe-area, so
  // applying the full inset as the panel's marginBottom leaves a 16px gap above the dock.
  // Drop that breathing-room so the sheet sits flush on top of the dock (no gap).
  const DOCK_BREATHING_GAP = 16
  const nativePanelMargin = Math.max(0, bottomChromeInset - DOCK_BREATHING_GAP)

  // Native bottom sheet sizing. The sheet sits above the bottom chrome and caps its
  // height so the app header / map stay visible above it (content-sized otherwise).
  const nativeSheetTopInset = insets?.top ?? 0
  const nativeSheetMaxHeight = Math.round(
    Math.max(360, viewportHeight - bottomChromeInset - nativeSheetTopInset - 12),
  )
  // 0.56 (was 0.52): with the caption drawn on the photo the hero is the whole
  // upper card, matching the ~70%-of-card contract now that the text rows are gone.
  const nativeHeroHeight = IS_WEB
    ? undefined
    : Math.max(
        180,
        Math.min(Math.round(viewportHeight * 0.56), nativeSheetMaxHeight - NATIVE_CONTENT_RESERVE),
      )

  const PopupComponent = useMemo(
    () =>
      createMapPopupComponent({
        colors,
        themeContextValue,
        compactLayout: true,
        // The bottom card IS the surface; do not also render the popup's own
        // fullscreen mobile overlay (that would double up the chrome).
        fullscreenOnMobile: false,
        // Mobile web sheet: fixed hero photo + scrollable caption/actions so the
        // photo never jerks when «Ещё» expands (the text scrolls under it).
        bottomSheetSplit: isFullscreenWeb,
        // The sheet header already draws its own ✕ — drop the card's inner top-right
        // cross so the corner doesn't show two stacked crosses (native + mobile web).
        suppressInlineClose: true,
        bottomCardImageHeight: nativeHeroHeight,
        // #FIX-3 — Telegram is a share action, not a map-app: surface it as the
        // title-row share icon and drop it from the «Навигация и действия» sheet.
        shareInActionRow: true,
        userLocationSignal,
        offerRouteEndpoints,
      }),
    [colors, themeContextValue, isFullscreenWeb, nativeHeroHeight, userLocationSignal, offerRouteEndpoints],
  )

  // On the mobile sheet the close button wires BOTH RN-Web `onPress` and a native
  // `onPointerUp` (the responder race can swallow either one). On touch both can
  // fire → double `clearSelectedPlace`. `closedRef` guarantees a single onClose
  // per gesture. It resets on unmount with the component, so reopening works.
  const closedRef = useRef(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const handleClose = useRef(() => {
    if (closedRef.current) return
    closedRef.current = true
    onCloseRef.current()
  }).current

  // #497 — the card is reused (React.memo) when the user taps another marker
  // without closing the current one: `selectedPlace` changes but the component
  // stays mounted, so `closedRef` (set true by a previous close) would make the
  // ✕ a permanent no-op. Reset it whenever a new point is shown.
  const pointKey = point ? String(point.coord ?? point.id ?? '') : null
  useEffect(() => {
    closedRef.current = false
  }, [pointKey])

  // #497 — native swipe-down-to-close on the grabber/header. The web grabber uses
  // pointer events (webSwipeHandlers); native needs a PanResponder because RN-Web
  // pointer props don't exist on real RN. Captures a downward drag past the
  // threshold and closes the card (parity with maps.me / web swipe).
  const nativeSwipeResponder = useMemo(() => {
    if (IS_WEB) return null
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) =>
        gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      // Capture before a neighbouring Pressable/ScrollView becomes responder.
      // Without the capture callback Android can keep the gesture in the child
      // native view and the handle never sees release/terminate.
      onMoveShouldSetPanResponderCapture: (_evt, gesture) =>
        gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderRelease: (_evt, gesture) => {
        if (gesture.dy > SWIPE_CLOSE_THRESHOLD_PX) handleClose()
      },
      // A terminated responder can still have native touch events in flight.
      // Unmounting the sheet here lets the tail of the same gesture land on the
      // map/travel UI underneath and may open an unrelated route. Only a clean
      // release is allowed to dismiss the card.
      onPanResponderTerminate: () => undefined,
    })
  }, [handleClose])
  const nativeSwipeHandlers = nativeSwipeResponder?.panHandlers ?? null

  // Web swipe-down-to-close on the grabber/header.
  const dragStartYRef = useRef<number | null>(null)
  const webSwipeHandlers = useMemo(() => {
    if (!IS_WEB) return null
    return {
      onPointerDown: (e: any) => {
        dragStartYRef.current = e?.clientY ?? null
      },
      onPointerUp: (e: any) => {
        const start = dragStartYRef.current
        dragStartYRef.current = null
        if (start == null) return
        const dy = (e?.clientY ?? start) - start
        if (dy > SWIPE_CLOSE_THRESHOLD_PX) handleClose()
      },
    } as any
  }, [handleClose])

  if (!point) return null

  const bottomContentInset = IS_WEB ? bottomChromeInset + 12 : 12
  const visibleViewportHeight = 'var(--metravel-map-vh, 100svh)'

  // On web, close from the low-level pointer stream instead of relying solely on
  // RN-Web's synthetic `onPress`. WebKit dispatches pointerup before touchend; the
  // close unmount then drops touchend and can retarget the compatibility click to a
  // map control underneath. Cancel both pointer phases before dismissing the card.
  const webCloseHandlers = IS_WEB
    ? ({
        onPointerDown: (e: any) => {
          cancelWebCloseContinuation(e)
        },
        onPointerUp: (e: any) => {
          // WebKit dispatches pointerup before touchend. Closing here unmounts the
          // target, so touchend may never reach it; cancel the compatibility click
          // now, before it can be retargeted to a Leaflet control underneath.
          cancelWebCloseContinuation(e)
          guardWebCompatibilityClick(e)
          handleClose()
        },
        onTouchEnd: (e: any) => {
          cancelWebCloseContinuation(e)
          guardWebCompatibilityClick(e)
          handleClose()
        },
      } as any)
    : null

  // Corner-pill ✕ used ONLY by the legacy wide-web (>560) tablet card. The mobile
  // web sheet (≤560) and native both use the header-row close button below to match
  // the device (golden reference).
  const closeButton = (
    // Rendered after the body so it paints on top of the edge-to-edge hero
    // photo (RN has no zIndex across siblings without elevation); dark pill
    // + white glyph keeps it visible on any image.
    <Pressable
      testID="map-place-bottom-card-close"
      onPress={handleClose}
      accessibilityRole="button"
      accessibilityLabel={i18nT('map:components.MapPage.MapPlaceBottomCard.zakryt_kartochku_mesta_e4d7f18c')}
      style={({ pressed }) => [styles.closeButton, pressed && { opacity: 0.7 }]}
      {...(webCloseHandlers ?? {})}
    >
      <Feather name="x" size={18} color="#fff" />
    </Pressable>
  )

  // Mobile web: a BOUNDED bottom sheet (maps.me-style) anchored to the bottom so the
  // map stays visible above it. The sheet hosts the split layout (fixed hero photo +
  // scrollable caption/actions) so every element stays reachable and the photo never
  // jerks when «Ещё» expands. Sits above the global bottom dock.
  // #FIX-1 — the ✕ matches the native bottom card: a header row (grabber + a
  // round close button aligned to the top-right of the sheet header) instead of a
  // dark pill floating over the hero photo. Native is the golden reference, so the
  // mobile web sheet uses the SAME header-row close button.
  const headerCloseButton = (
    <Pressable
      testID="map-place-bottom-card-close"
      onPress={handleClose}
      accessibilityRole="button"
      accessibilityLabel={i18nT('map:components.MapPage.MapPlaceBottomCard.zakryt_kartochku_mesta_e4d7f18c')}
      style={({ pressed }) => [styles.headerCloseButton, pressed && { opacity: 0.6 }]}
      {...(webCloseHandlers ?? {})}
    >
      <Feather name="x" size={20} color={colors.text} />
    </Pressable>
  )

  if (isFullscreenWeb) {
    return (
      <View
        style={styles.sheetRoot}
        testID="map-place-bottom-card"
        pointerEvents="box-none"
      >
        <View
          style={[
            styles.sheetCard,
            {
              height: `calc(${visibleViewportHeight} - ${topChromeInset + bottomChromeInset}px)`,
              maxHeight: `calc(${visibleViewportHeight} - ${topChromeInset + bottomChromeInset}px)`,
              marginTop: topChromeInset,
              marginBottom: bottomChromeInset,
              paddingTop: insets?.top ?? 0,
              paddingBottom: insets?.bottom ?? 0,
            },
          ]}
          {...({ pointerEvents: 'auto' } as any)}
        >
          <View style={styles.handleRow}>
            {/* Keep the swipe responder on its own target. The close button used
                to be its child, so iOS Safari handed the same touch between the
                swipe target and Pressable and occasionally delayed dismissal. */}
            <View style={styles.webSwipeZone} {...(webSwipeHandlers ?? {})}>
              <View style={styles.grabber} />
            </View>
            {headerCloseButton}
          </View>
          <PopupComponent point={point} closePopup={handleClose} />
        </View>
      </View>
    )
  }

  if (IS_WEB) {
    // Mobile-web wide (>560): the legacy bounded card anchored to the bottom dock.
    return (
      <View
        style={[styles.root, { paddingBottom: bottomContentInset }]}
        testID="map-place-bottom-card"
        pointerEvents="box-none"
      >
        <View style={styles.card}>
          <View style={styles.handleZone} {...(webSwipeHandlers ?? {})}>
            <View style={styles.grabber} />
          </View>
          <View style={styles.body}>
            <PopupComponent point={point} closePopup={handleClose} />
          </View>
          {closeButton}
        </View>
      </View>
    )
  }

  // Native: a bottom-anchored, content-sized sheet over a soft backdrop. Tapping the
  // backdrop closes the card; the panel caps at `nativeSheetMaxHeight` so the app
  // header / map stay visible above it. A grabber + ✕ header row hosts swipe-down-to
  // close; the body is a content-driven ScrollView fallback for tall content.
  return (
    <View style={styles.nativeRoot} testID="map-place-bottom-card" pointerEvents="auto">
      <Pressable
        testID="map-place-bottom-card-backdrop"
        accessibilityLabel={i18nT('map:components.MapPage.MapPlaceBottomCard.zakryt_kartochku_mesta_e4d7f18c')}
        accessibilityRole="button"
        onPress={handleClose}
        // Android WebView + RNGH can finish the native touch without RN's
        // synthetic Pressability release. The raw touch-end callback mirrors
        // the close button's native fallback; closedRef de-duplicates it when
        // onPress is emitted too.
        onTouchEnd={handleClose}
        style={styles.nativeBackdrop}
      />
      <View style={[styles.nativePanel, { maxHeight: nativeSheetMaxHeight, marginBottom: nativePanelMargin }]}>
        <View style={styles.handleRow} {...(nativeSwipeHandlers ?? {})}>
          <View style={styles.grabber} />
          <Pressable
            testID="map-place-bottom-card-close"
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel={i18nT('map:components.MapPage.MapPlaceBottomCard.zakryt_kartochku_mesta_e4d7f18c')}
            style={({ pressed }) => [styles.headerCloseButton, pressed && { opacity: 0.6 }]}
          >
            <Feather name="x" size={20} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView
          style={styles.nativeScroll}
          contentContainerStyle={[styles.body, { paddingBottom: bottomContentInset }]}
          showsVerticalScrollIndicator={false}
          bounces={false}
          keyboardShouldPersistTaps="handled"
        >
          <PopupComponent point={point} closePopup={handleClose} />
        </ScrollView>
      </View>
    </View>
  )
}

export default React.memo(MapPlaceBottomCard)

const getStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    // Web (wide >560): bounded card anchored to the bottom dock.
    root: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: 8,
      ...(IS_WEB ? ({ zIndex: 1200 } as any) : null),
    },
    // Native bottom-anchored sheet over a soft backdrop.
    nativeRoot: {
      ...StyleSheet.absoluteFill,
      justifyContent: 'flex-end',
      zIndex: NATIVE_CARD_OVERLAY_ELEVATION,
      elevation: NATIVE_CARD_OVERLAY_ELEVATION,
    },
    nativeBackdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(15, 23, 42, 0.18)',
    },
    nativePanel: {
      width: '100%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      overflow: 'hidden',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.18,
      shadowRadius: 18,
      elevation: 18,
    },
    // Shared header row (native bottom sheet + mobile web sheet): centered grabber
    // with a round close button pinned top-right. Golden reference = native.
    handleRow: {
      minHeight: 40,
      paddingTop: 8,
      paddingBottom: 4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Web-only drag target inside the shared header. Keeping touch-action:none
    // off the parent leaves the adjacent close Pressable on Safari's direct tap
    // path while preserving swipe-down-to-close on the centered grabber.
    webSwipeZone: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: '50%',
      marginLeft: -48,
      width: 96,
      alignItems: 'center',
      justifyContent: 'center',
      ...(IS_WEB ? ({ cursor: 'grab', touchAction: 'none' } as any) : null),
    },
    headerCloseButton: {
      position: 'absolute',
      right: 12,
      top: 2,
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.backgroundSecondary ?? colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderLight,
      ...(IS_WEB ? ({ cursor: 'pointer', touchAction: 'manipulation', zIndex: 6 } as any) : null),
    },
    nativeScroll: {
      flexGrow: 0,
    },
    // Mobile web BOUNDED bottom sheet (maps.me-style): anchored to the visible
    // viewport bottom so the map shows above it. Web-only (guarded by isFullscreenWeb).
    sheetRoot: {
      ...(IS_WEB
        ? ({
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 5000,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
          } as any)
        : null),
    },
    sheetCard: {
      width: '100%',
      backgroundColor: colors.surface,
      position: 'relative',
      overflow: 'hidden',
      borderTopLeftRadius: 0,
      borderTopRightRadius: 0,
      ...(IS_WEB
        ? ({
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 -8px 28px rgba(15,23,42,0.22)',
          } as any)
        : null),
    },
    card: {
      width: '100%',
      backgroundColor: colors.surface,
      overflow: 'hidden',
      position: 'relative',
      ...(IS_WEB
        ? {
            alignSelf: 'center',
            maxWidth: 560,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            borderBottomLeftRadius: 16,
            borderBottomRightRadius: 16,
            borderWidth: 1,
            borderColor: colors.borderLight,
            ...({ boxShadow: DESIGN_TOKENS.shadows.card } as any),
          }
        : null),
    },
    handleZone: {
      paddingTop: 8,
      paddingBottom: 4,
      alignItems: 'center',
      justifyContent: 'center',
      ...(IS_WEB ? ({ cursor: 'grab', touchAction: 'none' } as any) : null),
    },
    grabber: {
      width: 40,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.borderStrong,
    },
    closeButton: {
      position: 'absolute',
      right: 8,
      top: 8,
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.6)',
      borderWidth: 1.5,
      borderColor: 'rgba(255,255,255,0.85)',
      ...(IS_WEB
        ? ({ zIndex: 5, boxShadow: '0 2px 8px rgba(0,0,0,0.45)' } as any)
        : {
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.45,
            shadowRadius: 6,
            elevation: 6,
          }),
    },
    body: {
      // Photo runs edge-to-edge: the popup card's own contentContainer/footerContainer
      // carry the horizontal padding for the caption/actions below the hero.
      paddingHorizontal: 0,
      paddingBottom: 4,
    },
  })
