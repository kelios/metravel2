import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Text, StyleSheet, Platform, ActivityIndicator, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useNativeScrollNoticeReserve } from '@/components/layout/bottomChromeInset';
import { useNativeBottomOverlayInset } from '@/components/layout/useNativeBottomOverlayInset';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { requestNativeNetworkRefresh, type NativeNetworkRefreshResult } from '@/utils/nativeQueryOnlineListener';
import { translate as i18nT } from '@/i18n'


/**
 * AND-10: Компонент «Синхронизация данных...»
 *
 * Появляется при восстановлении связи после offline-периода.
 * Показывает spinner + текст на 3 секунды, затем скрывается.
 * На web не рендерится (web NetworkStatus уже показывает «Соединение восстановлено»).
 */
export function SyncIndicator() {
  // На web NetworkStatus.web.tsx уже обрабатывает восстановление — не дублируем
  if (Platform.OS === 'web') return null;

  return <SyncIndicatorNative />;
}

function SyncIndicatorNative() {
  const networkStatus = useNetworkStatus();
  const isConnected = networkStatus.isConnected && networkStatus.isInternetReachable !== false;
  const [visible, setVisible] = useState(false);
  const wasOfflineRef = useRef(false);
  const translateY = useSharedValue(60);

  useEffect((): (() => void) | void => {
    if (!isConnected) {
      wasOfflineRef.current = true;
      setVisible(true);
      translateY.value = withTiming(0, { duration: 200 });
      return;
    }

    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setVisible(true);
      translateY.value = withTiming(0, { duration: 300 });

      let settleTimer: ReturnType<typeof setTimeout> | null = null;
      const hideTimer = setTimeout(() => {
        translateY.value = withTiming(60, { duration: 300 });
        settleTimer = setTimeout(() => setVisible(false), 350);
      }, 3000);

      return () => {
        clearTimeout(hideTimer);
        // The nested timer used to outlive the effect and set state on an
        // unmounted/re-rendered indicator (LC-3).
        if (settleTimer) clearTimeout(settleTimer);
      };
    }
  }, [isConnected, translateY]);

  if (!visible) return null;

  return <SyncIndicatorBanner isConnected={isConnected} translateY={translateY} />;
}

function SyncIndicatorBanner({ isConnected, translateY }: {
  isConnected: boolean;
  translateY: SharedValue<number>;
}) {
  const router = useRouter();
  const { layerRef, measureLayer, reserve } = useNativeBottomOverlayInset();
  const colors = useThemedColors();
  const owner = useId();
  const { register, release } = useNativeScrollNoticeReserve();
  const [layerHeight, setLayerHeight] = useState<number | null>(null);
  const [bannerTop, setBannerTop] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<NativeNetworkRefreshResult | null>(null);
  const checkInFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (isConnected) setCheckResult(null); }, [isConnected]);
  const checkConnection = async () => {
    if (checkInFlight.current) return;
    checkInFlight.current = true;
    setChecking(true);
    setCheckResult(null);
    try {
      const result = await requestNativeNetworkRefresh();
      if (mounted.current) setCheckResult(result);
    } catch {
      if (mounted.current) setCheckResult('unavailable');
    } finally {
      checkInFlight.current = false;
      if (mounted.current) setChecking(false);
    }
  };
  const checkLabel = i18nT(checking ? 'offline:checkingConnection' : 'offline:checkConnection');
  const onLayerLayout = useCallback((event: LayoutChangeEvent) => {
    measureLayer();
    setLayerHeight(event.nativeEvent.layout.height);
  }, [measureLayer]);
  const onBannerLayout = useCallback((event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setBannerTop(height > 0 ? y : null);
  }, []);

  useLayoutEffect(() => {
    if (layerHeight === null || bannerTop === null || layerHeight <= 0) {
      release(owner);
      return;
    }
    // Yoga's layout is in the host layer's coordinates and ignores the slide
    // transform. Reserve the fully shown position through the hide animation.
    register(owner, Math.max(0, layerHeight - bannerTop));
  }, [bannerTop, layerHeight, owner, register, release]);
  useLayoutEffect(() => () => release(owner), [owner, release]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <View
      ref={layerRef}
      collapsable={false}
      onLayout={onLayerLayout}
      pointerEvents="box-none"
      style={styles.layer}
      testID="sync-indicator-layer"
    >
    <Animated.View
      onLayout={onBannerLayout}
      pointerEvents="box-none"
      style={[
        styles.container,
        animatedStyle,
        { backgroundColor: colors.info, bottom: reserve + DESIGN_TOKENS.spacing.xs },
      ]}
      testID="sync-indicator-banner"
    >
      <View pointerEvents="box-none" style={[styles.content, !isConnected && styles.offlineContent]}>
        {isConnected ? <ActivityIndicator size="small" color={colors.textInverse} /> : null}
        <Text
          accessibilityRole="alert"
          accessibilityLabel={isConnected
            ? i18nT('shared:components.ui.SyncIndicator.sinhronizatsiya_dannyh_b1e3ca28')
            : i18nT('offline:offlineBanner')}
          numberOfLines={2}
          style={[styles.text, !isConnected && styles.offlineText, { color: colors.textInverse }]}
        >
          {isConnected
            ? i18nT('shared:components.ui.SyncIndicator.sinhronizatsiya_dannyh_80179835')
            : i18nT('offline:offlineBanner')}
        </Text>
        {!isConnected ? (
          <View pointerEvents="box-none" style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={i18nT('offline:openSaved')}
            onPress={() => router.push('/offline')}
            style={[styles.action, { borderColor: colors.textInverse }]}
          >
            <Text
              style={[styles.actionText, { color: colors.textInverse }]}
            >
              {i18nT('offline:openSaved')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={checkLabel}
            accessibilityState={{ disabled: checking, busy: checking }}
            disabled={checking}
            onPress={() => void checkConnection()}
            style={[styles.action, { borderColor: colors.textInverse }]}
          >
            <Text style={[styles.actionText, { color: colors.textInverse }]}>{checkLabel}</Text>
          </Pressable>
          </View>
        ) : null}
      </View>
      {!isConnected && checkResult && checkResult !== 'online' && !checking ? (
        <Text accessibilityRole="alert" style={[styles.feedback, { color: colors.textInverse }]}>
          {i18nT(checkResult === 'offline' ? 'offline:connectionStillOffline' : 'offline:connectionCheckFailed')}
        </Text>
      ) : null}
    </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    zIndex: DESIGN_TOKENS.zIndex.overlay,
    elevation: DESIGN_TOKENS.zIndex.overlay,
  },
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  offlineContent: { flexDirection: 'column', alignItems: 'flex-start' },
  offlineText: { flex: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, maxWidth: '100%' },
  feedback: { marginTop: 4, fontSize: 13 },
  text: {
    flex: 1,
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '500',
    textAlign: 'left',
  },
  action: {
    minHeight: 44,
    flexShrink: 1,
    maxWidth: '100%',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.pill,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
