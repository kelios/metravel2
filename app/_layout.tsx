import React, { startTransition, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Image, Platform, StatusBar as RNStatusBar, StyleSheet, View, LogBox, useWindowDimensions } from "react-native";
import { DarkTheme, DefaultTheme, SplashScreen, ThemeProvider as NavigationThemeProvider, usePathname, useSegments } from "expo-router";
import AppProviders from "@/components/layout/AppProviders";
import NativeAppRuntime from "@/components/layout/NativeAppRuntime";
import LaunchCover from "@/components/layout/LaunchCover";
import { useLaunchSplash } from "@/hooks/useLaunchSplash";
import BlockedAuthorsRuntime from "@/components/profile/BlockedAuthorsRuntime";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import ConfirmDialogHost from "@/components/ui/ConfirmDialogHost";
import {
  ProfileLanguageSyncRuntime,
  QuestProgressQueueRuntime,
  TermsReacceptGate,
} from "@/components/layout/rootIdleRuntimes";
import {
  NativeFooterComponent,
  ReactQueryDevtoolsComponent,
  RootWebDeferredChromeComponent,
  RootWebFooterComponent,
  SyncIndicatorComponent,
  ToastComponent,
} from "@/components/layout/rootRuntimeComponents";

/** ===== Helpers ===== */
const isWeb = Platform.OS === "web";

// На native нижний док (Footer → BottomDock) не входит в web-only chrome — рендерим отдельно
// ВНИМАНИЕ (verify pending, dev-client 2026-06-11): GestureHandlerRootView в корне на текущем
// Android dev-client рендерится как ReactUnimplementedView (Fabric-дескриптор RNGH RootView
// отсутствует в нативной сборке) → чёрный экран. До пересборки dev-client с проверенным RNGH
// корень остаётся обычным View; Gorhom-шит «Ещё» в BottomDock не монтируется (см. BottomDock).
const RootContainerView: React.ComponentType<any> = View;
// Метка экрана без нижнего дока → `data-mt-dock="off"` (читает app/global.css, #2153).
const DOCK_OFF_DATASET = { mtDock: 'off' } as const;
import { DESIGN_TOKENS } from "@/constants/designSystem";
import { createOptimizedQueryClient } from "@/utils/reactQueryConfig";
import { DocumentViewProvider, getDocumentPresentation, hasPostHeaderSkipTarget, NOT_FOUND_NAVIGATION_ID, useDocumentView, useRootDocumentView } from '@/components/layout/documentView';
import RootDocumentStack from '@/components/layout/RootDocumentStack';
import { observeRelatedTravelRoute } from '@/components/travel/details/relatedTravelReturn';
import { initializeDocumentPrehydrationInputTransaction, observePrehydrationRoute } from '@/utils/prehydrationInputTransaction';
import { patchWebShadowStyles } from "@/utils/patchWebShadowStyles";
import { installChunkErrorReloadHandler } from "@/utils/chunkReload";
import { installCrashReporting } from "@/utils/crashReporting";
import { installAppEventTelemetry } from "@/utils/appEventTelemetry";
import { ThemeProvider, useThemedColors, useTheme } from "@/hooks/useTheme";
import { useLaunchReadinessStore } from '@/stores/launchReadinessStore';
import { navigationThemeColors } from "@/components/layout/navigationTheme";
import SkipLinks from '@/components/layout/SkipLinks';
import { shouldRunRuntimeConfigDiagnostics } from '@/utils/runtimeConfigDiagnostics';
import { installQaDebug } from '@/utils/qaDebug';
import { useAriaHiddenFocusGuard } from "@/hooks/useAriaHiddenFocusGuard";
import { useWebScrollDelegation } from "@/hooks/useWebScrollDelegation";
import { recordVisitedPath } from "@/utils/navigationTrail";
import { BottomChromeInsetProvider } from "@/components/layout/bottomChromeInset";
import { ROOT_ICON_FONTS } from '@/components/layout/rootIconFonts';

if (__DEV__) {
  require("@expo/metro-runtime");
}

// ✅ ИСПРАВЛЕНИЕ: Глобальный CSS для web (box-sizing fix)
if (Platform.OS === 'web') {
  initializeDocumentPrehydrationInputTransaction();
  require('./global.css');
  patchWebShadowStyles();
  // Recover from blank pages when navigating after a new deploy: asyncRoutes
  // splits every web route into a hashed chunk, and a stale client requesting a
  // now-missing chunk would otherwise hang on a blank screen.
  installChunkErrorReloadHandler();
}

// useLayoutEffect warning is suppressed by the inline script in +html.tsx

// Подавляем внешние депрекейшн-варнинги от зависимостей (react-native-element-dropdown)
LogBox.ignoreLogs([
  'TouchableWithoutFeedback is deprecated. Please use Pressable.',
  'Image: style.tintColor is deprecated. Please use props.tintColor.',
]);

// Upstream-артефакт expo-router asyncRoutes (native dev): asyncRequire пробует sync importAll
// ДО fetch'а route-чанка ("try importing first"), guardedLoadModule репортит этот ожидаемый
// промах как fatal через ErrorUtils → красный LogBox на каждый layout при старте. Чанк затем
// догружается, маршруты работают. Прячем только из LogBox (в терминале Metro ошибки видны).
// Правильный фикс — asyncRoutes: { web: true, default: false } в app.json (protected file).
if (!isWeb) {
  LogBox.ignoreLogs([/Requiring unknown module/]);
}

const useAppFonts: any = isWeb
  ? () => [true, null]
  : require('expo-font').useFonts;

/** Тема */
// ✅ ИСПРАВЛЕНИЕ: Унифицирована цветовая палитра - используется DESIGN_TOKENS

/** Splash на native */
if (!isWeb) {
    SplashScreen.preventAutoHideAsync().catch(() => {});
}

/** Сбор падений в наш бэкенд — как можно раньше, до первого рендера (#2840). */
installCrashReporting();
/** События удержания: первое открытие, сессия, очередь (#2841). На web — пустышка. */
installAppEventTelemetry();

export default function RootLayout() {
    // Web-only: снимает фокус с элементов, попавших под aria-hidden (см. хук).
    useAriaHiddenFocusGuard();
    // Web-only: переадресует колесо/вертикальный свайп из инертного хрома
    // оболочки основному владельцу прокрутки экрана (см. хук).
    useWebScrollDelegation();

    useEffect(() => {
        if (typeof process !== 'undefined' && process.env.NODE_ENV === 'test') return;
        if (!shouldRunRuntimeConfigDiagnostics({
          isDev: __DEV__,
          isWeb,
          hostname: isWeb && typeof window !== 'undefined' ? window.location?.hostname : null,
          pathname: isWeb && typeof window !== 'undefined' ? window.location?.pathname : null,
        })) return;
        void Promise.resolve(import('@/utils/runtimeConfigDiagnostics'))
          .then(async ({ getRuntimeConfigDiagnostics }) => {
            const diagnostics = getRuntimeConfigDiagnostics();
            if (diagnostics.length === 0) return;

            const { devError, devWarn } = await import('@/utils/logger');
            for (const diagnostic of diagnostics) {
              const line = `[Config:${diagnostic.code}] ${diagnostic.message}`;
              if (diagnostic.severity === 'error') {
                devError(line);
              } else {
                devWarn(line);
              }
            }
          })
          .catch(() => undefined);
    }, []);

    return <RootLayoutNav />;
}

function useDeferredRootWebChrome(isTravelRoute: boolean, isMounted: boolean) {
  const [isReady, setIsReady] = useState(() => !isWeb || !isMounted || !isTravelRoute);

  useEffect(() => {
    if (!isWeb) {
      setIsReady(true);
      return;
    }
    if (!isMounted) return;
    if (!isTravelRoute) {
      setIsReady(true);
      return;
    }

    setIsReady(false);

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let idleId: number | null = null;
    let cancelled = false;

    const reveal = () => {
      if (cancelled) return;
      setIsReady(true);
    };

    if ('requestIdleCallback' in window) {
      idleId = (window as any).requestIdleCallback(reveal, { timeout: 250 });
    }
    timeoutId = setTimeout(reveal, 250);

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
      if (idleId !== null) {
        try {
          ;(window as any).cancelIdleCallback(idleId);
        } catch {
          // noop
        }
      }
    };
  }, [isMounted, isTravelRoute]);

  return isReady;
}

	function RootLayoutNav() {
	    const pathname = usePathname();
      useEffect(() => {
        if (!isWeb || window.navigation) return;
        observeRelatedTravelRoute(pathname);
        // Expo Router may mirror the committed pathname into window after
        // the React commit. Do not retain an older target during that gap.
        const frame = window.requestAnimationFrame(() => observeRelatedTravelRoute(pathname));
        return () => window.cancelAnimationFrame(frame);
      }, [pathname]);

      const segments = useSegments();
      const { width } = useWindowDimensions();
      const [isViewportHydrated, setIsViewportHydrated] = useState(!isWeb);

    // Web analytics page-view tracking is handled centrally in getAnalyticsInlineScript().
    // Keeping additional tracking here duplicates GA/Yandex events on route changes.

    // Root layout only needs a stable mobile/desktop split.
    // While web hydration is not complete we keep desktop layout to avoid mismatch.
    const isMobile =
      Platform.OS !== "web"
        ? true
        : isViewportHydrated
          ? width < DESIGN_TOKENS.breakpoints.mobile
          : false;


    // usePathname() is the reactive source of truth and re-runs this memo on every
    // client-side navigation. Empty segments distinguish the unresolved '/' from
    // the actual Home route: linking mirrors a committed navigation to window
    // later, so reading its old URL for a resolved Home would retain editor chrome.
    const effectivePathname = useMemo(() => {
      if (typeof pathname === 'string' && pathname.length > 0 && (pathname !== '/' || segments.length > 0)) {
        return pathname;
      }
      if (isWeb && typeof window !== 'undefined') {
        return window.location?.pathname || pathname || '';
      }
      return pathname || '';
    }, [pathname, segments]);

    // Only the committed route can dispose the original document's pending input.
    useLayoutEffect(() => { observePrehydrationRoute(effectivePathname); }, [effectivePathname]);

    // #3284: форма контактов сообщает, с какого экрана человек в неё перешёл.
    useEffect(() => {
      recordVisitedPath(effectivePathname);
    }, [effectivePathname]);

    // Dev-only QA: дамп runtime-состояния в logcat ([QA-STATE]) на смене роута +
    // globalThis.__QA__(). No-op в проде. Помогает device-QA читать состояние без правок кода.
    useEffect(() => {
      installQaDebug(effectivePathname);
    }, [effectivePathname]);

    const documentView = useRootDocumentView(effectivePathname, segments);
    const presentation = getDocumentPresentation(documentView);
    const { showFooter } = presentation;
    // ✅ FIX: Создаем queryClient внутри компонента для избежания проблем с SSR/гидрацией
    //
    // NOTE: enableStaticPrefetch is a one-shot flag — createOptimizedQueryClient()
    // consumes it synchronously at creation time and schedules a single idle-time
    // static prefetch (filters/countries) for the QueryClient's whole lifetime.
    // It is NOT a per-route toggle, so it is decided once, under the entry route:
    // only the routes that actually read those two query keys warm them up (see
    // shouldPrefetchTravelStatics). Everything else — /quests, /map, articles,
    // profile — used to pay ~25 KB for dictionaries it never reads. On a client-side
    // navigation INTO the wizard or the roulette the data is not pre-warmed; those
    // screens request it on demand through the very same query keys.
    const [queryClient] = useState(() => {
      const client = createOptimizedQueryClient(
        {
          mutations: {
            retry: false,
          },
        },
        {
          enableStaticPrefetch: presentation.prefetchTravelStatics,
        }
      );
      return client;
    });

    /** === динамическая высота ДОКА футера (вместе с нижней safe-area) === */
    // null — замера ещё не было (экраны берут фолбэк). 0 — док скрыт.
    // Единственный потребитель — BottomChromeInsetProvider: экраны и ToastHost
    // читают резерв оттуда (#2097, #2161).
    const [dockHeight, setDockHeight] = useState<number | null>(null);
    useEffect(() => {
        if (!showFooter) setDockHeight(0);
    }, [showFooter, setDockHeight]);
    
    /** === SSR-safe Toast: рендерим только на клиенте === */
    const [isMounted, setIsMounted] = useState(false);
    useEffect(() => {
        let cancelled = false;
        let mountedTimer: ReturnType<typeof setTimeout> | null = null;
        let rafOne: number | null = null;
        let rafTwo: number | null = null;

        const revealClientOnlyUi = () => {
          if (cancelled) return;
          startTransition(() => {
            if (isWeb) setIsViewportHydrated(true);
            setIsMounted(true);
          });
        };

        if (!isWeb || typeof window === 'undefined') {
          revealClientOnlyUi();
          return () => {
            cancelled = true;
          };
        }

        // Route modules such as /map and /travel/new hydrate inside Suspense
        // boundaries. Mounting web-only chrome immediately after commit can send
        // an update before those boundaries finish hydrating, which React reports
        // in production as #419. Wait for the browser to paint the hydrated shell
        // first, then reveal mobile chrome/toasts as a transition.
        if (typeof window.requestAnimationFrame === 'function') {
          rafOne = window.requestAnimationFrame(() => {
            rafTwo = window.requestAnimationFrame(() => {
              mountedTimer = setTimeout(revealClientOnlyUi, 120);
            });
          });
        } else {
          mountedTimer = setTimeout(revealClientOnlyUi, 120);
        }

        return () => {
          cancelled = true;
          if (rafOne !== null) window.cancelAnimationFrame(rafOne);
          if (rafTwo !== null) window.cancelAnimationFrame(rafTwo);
          if (mountedTimer) clearTimeout(mountedTimer);
        };
    }, []);

    // Fonts:
    // - On native we only load the icon font (Feather) used across the UI.
    //   Text uses the platform system font (San Francisco / Roboto), so no custom
    //   text faces are bundled — fewer weights to download/parse, faster first paint.
    // - On web we do not load fonts via expo-font here. @expo/vector-icons manages its own
    //   web font injection; attempting to load via expo-font can cause timeouts and missing glyphs.
    // Native preload lives behind a platform file. Web resolves the empty
    // `.web` map and does not pull native glyph maps into every route chunk.
    const [fontsLoaded, fontError] = useAppFonts(ROOT_ICON_FONTS);

    // Launch contract (#2142): the native splash hides once the icon font and
    // the biometric gate are ready (see hooks/useLaunchSplash). AND-06: a font
    // error counts as ready, otherwise fontsLoaded stays false and the start hangs.
    const fontsReady = isWeb || Boolean(fontsLoaded || fontError);
    const launchFailsafeExpired = useLaunchSplash(fontsReady);

    useEffect(() => {
      if (fontError && !isWeb) {
        console.error("Font loading error:", fontError);
      }
    }, [fontError]);

    // Behind the native splash until the font is ready; past the failsafe the
    // UI renders with system glyphs.
    if (!fontsReady && !launchFailsafeExpired) {
      return <LaunchCover />;
    }


    // Показываем фон-карту только на экранах рулетки, на остальных страницах сохраняем чистый белый фон
    // На мобильном web фон мешает доку/контенту — отключаем.
    const showMapBackground =
      Platform.OS === 'web' &&
      !isMobile &&
      presentation.hasMapBackground;

    return (
      <DocumentViewProvider value={documentView}>
      <ThemeProvider>
        <ErrorBoundary>
          <ThemedContent
            showMapBackground={showMapBackground}
            showFooter={showFooter}
            isMobile={isMobile}
            pathname={effectivePathname}
            setDockHeight={setDockHeight}
            measuredDockHeight={dockHeight}
            isMounted={isMounted}
            queryClient={queryClient}
          />
        </ErrorBoundary>
      </ThemeProvider>
      </DocumentViewProvider>
    );
}

// Компонент с доступом к ThemeProvider
function ThemedContent({
  showMapBackground,
  showFooter,
  isMobile,
  pathname,
  setDockHeight,
  measuredDockHeight,
  isMounted,
  queryClient,
}: {
  showMapBackground: boolean;
  showFooter: boolean;
  isMobile: boolean;
  pathname?: string;
  setDockHeight: (h: number) => void;
  measuredDockHeight: number | null;
  isMounted: boolean;
  queryClient: any;
}) {
  const colors = useThemedColors();
  const documentView = useDocumentView();
  const { isDark, themeReady } = useTheme();
  const launchFailsafeExpired = useLaunchReadinessStore((state) => state.failsafeExpired);
  useEffect(() => {
    if (!isWeb && themeReady) {
      useLaunchReadinessStore.getState().markLaunchConditionReady('theme');
    }
  }, [themeReady]);
  const styles = useMemo(() => createStyles(colors), [colors]);

  const mapBackground = showMapBackground ? require("../assets/travel/roulette-map-bg.jpg") : null;
  const presentation = getDocumentPresentation(documentView ?? { kind: 'route', pathname: pathname ?? '' });
  const isTravelRoute = isWeb && presentation.isTravelRoute;
  const isMapRoute = isWeb && presentation.isMapRoute;
  // Travel details defer several below-the-fold/runtime widgets already.
  // Deferring the root auth/favorites providers swaps fallback contexts for
  // real providers after first interaction, which remounts the entire route
  // subtree and visibly replays the page skeleton on travel pages.
  const shouldDeferFavoritesProvider = false;
  const shouldDeferAuthProvider = false;
  const favoritesDeferMode =
    isTravelRoute ? 'interaction' : 'idle';
  const authDeferMode =
    isTravelRoute ? 'interaction' : 'idle';
  const showRootWebDeferredChrome = useDeferredRootWebChrome(isTravelRoute, isMounted);
  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        ...navigationThemeColors(colors),
      },
    }
  }, [colors, isDark]);

  if (!isWeb && themeReady === false && !launchFailsafeExpired) return <LaunchCover />;

  return (
    <BottomChromeInsetProvider measuredHeight={measuredDockHeight}>
    <AppProviders
      queryClient={queryClient}
      deferAuthProvider={shouldDeferAuthProvider}
      authDeferMode={authDeferMode}
      deferFavoritesProvider={shouldDeferFavoritesProvider}
      favoritesDeferMode={favoritesDeferMode}
    >
                          {/* #3467: фоновые рантаймы и skip-ссылки — своя Suspense-граница
                              (в SSR только маркеры <!--$-->). Иначе их рендер, эффекты и
                              модули входили в синхронный путь гидратации ЛЮБОГО тапа в окне
                              гидратации. Ничего не приостанавливают; на native граница пустая. */}
                          <React.Suspense fallback={null}>
                          {Platform.OS === 'web' ? (
                            <SkipLinks
                              preferPostHeaderTarget={documentView?.kind !== 'not-found' && hasPostHeaderSkipTarget(pathname)}
                              navigationTargetId={documentView?.kind === 'not-found' ? NOT_FOUND_NAVIGATION_ID : undefined}
                            />
                          ) : null}
                          <NativeAppRuntime />
                          {/* Скрытие контента заблокированных авторов во всех лентах (#2134).
                              Guard ставится до первой отрисовки лент, поэтому остаётся в корневом чанке. */}
                          <BlockedAuthorsRuntime />
                          </React.Suspense>
                          {/* Очередь прогресса квеста и синхронизация языка профиля не нужны
                              первому кадру: на web это lazy-чанки после гидратации. Своя
                              Suspense-граница — их загрузка не прячет skip-ссылки и
                              рантаймы выше, граница #3467 по-прежнему ничего не ждёт. */}
                          {(!isWeb || isMounted) && (
                            <React.Suspense fallback={null}>
                              <QuestProgressQueueRuntime />
                              <ProfileLanguageSyncRuntime />
                            </React.Suspense>
                          )}
                          {/* AND-08: Global StatusBar — syncs barStyle with current theme (native only) */}
                          {Platform.OS !== 'web' && (
                            <RNStatusBar
                              barStyle={isDark ? 'light-content' : 'dark-content'}
                            />
                          )}
                          <NavigationThemeProvider value={navigationTheme}>
                          <RootContainerView
                            style={styles.container}
                            // #2153: экран без дока обнуляет web-резерв `--mt-dock-h` (app/global.css).
                            {...(isWeb && !showFooter ? { dataSet: DOCK_OFF_DATASET } : null)}
                          >
                              {isWeb ? <ConfirmDialogHost /> : null}
                              {showMapBackground && (
                                <Image
                                  source={mapBackground}
                                  style={styles.backgroundImage}
                                  resizeMode="cover"
                                />
                              )}

                              {/* AND-10: Индикатор синхронизации при восстановлении сети (native only) */}
                              {!isWeb && SyncIndicatorComponent && (
                                <SyncIndicatorComponent />
                              )}

                              <View
                                style={[styles.content]}
                                nativeID="main-content"
                                {...(Platform.OS === 'web' ? ({ tabIndex: -1 } as any) : null)}
                              >
                                  <RootDocumentStack />
                              </View>

                              {Platform.OS === 'web' && __DEV__ && !isMobile && !isTravelRoute && !isMapRoute && ReactQueryDevtoolsComponent ? (
                                <React.Suspense fallback={null}>
                                  <ReactQueryDevtoolsComponent initialIsOpen={false} />
                                </React.Suspense>
                              ) : null}

                              {isWeb && showFooter && RootWebFooterComponent && <RootWebFooterComponent />}

                              {isWeb && isMounted && showRootWebDeferredChrome && RootWebDeferredChromeComponent && (
                                <React.Suspense fallback={null}>
                                  <RootWebDeferredChromeComponent
                                    isMobile={isMobile}
                                    pathname={pathname}
                                    showFooter={showFooter}
                                    isTravelPerformanceRoute={isTravelRoute}
                                    setDockHeight={setDockHeight}
                                  />
                                </React.Suspense>
                              )}

                              {!isWeb && showFooter && NativeFooterComponent && (
                                <NativeFooterComponent onDockHeight={setDockHeight} />
                              )}
                        </RootContainerView>
                          </NavigationThemeProvider>
            {/* ✅ FIX: Toast рендерится только на клиенте для избежания SSR warning.
                Монтируем на обеих платформах: на native — react-native-toast-message,
                на web — слушатель события metravel:toast (ToastHost.web). */}
            {isMounted && ToastComponent && (
              <ToastComponent />
            )}
            {/* #2132: повторное согласие с условиями для вошедшего аккаунта. */}
            {isMounted && (
              <React.Suspense fallback={null}>
                <TermsReacceptGate />
              </React.Suspense>
            )}
    </AppProviders>
    </BottomChromeInsetProvider>
  );
}

// ThemedPaperProvider is implemented as platform-specific component:
// - web: no-op wrapper
// - native: react-native-paper provider

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    container: {
        flex: 1,
        position: 'relative',
        flexDirection: 'column',
        // Динамический фон для поддержки тем
        backgroundColor: colors.background,
        ...(Platform.OS === 'web'
          ? ({
              minHeight: '100vh',
              overflow: 'visible',
            } as any)
          : null),
    },
    backgroundImage: {
        ...StyleSheet.absoluteFill,
        width: '100%',
        height: '100%',
        // Мягкая текстура: заметна, но не кричащая
        opacity: 0.45,
    },
    content: {
        flex: 1,
        flexBasis: 0,
        ...(Platform.OS === 'web'
          ? ({
              flexGrow: 1,
              minHeight: 0,
            } as any)
          : null),
    },
    footerWrapper: {
        marginTop: 'auto',
        flexShrink: 0,
        paddingVertical: 0,
        paddingHorizontal: 0,
        width: '100%',
        alignItems: 'center',
    },
    footerFallback: {
        padding: 12,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.backgroundTertiary,
    },
    fontLoader: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        // Динамический фон для экрана загрузки шрифтов
        backgroundColor: colors.background,
    },
});
