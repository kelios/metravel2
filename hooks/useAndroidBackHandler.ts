// hooks/useAndroidBackHandler.ts
// AND-07: Centralized Android back button handling.
// - Home screen: double-tap to exit with Toast.
// - Modals/sheets: close on back press.
// - Default: let the router handle navigation.
import { useCallback, useEffect, useRef } from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';
import { useFocusEffect, usePathname, useRouter } from 'expo-router';
import { translate as i18nT } from '@/i18n'


// Только главная: двойное нажатие «Назад» для выхода. Вкладка «Маршруты»
// (/search) — обычный экран: Back уходит назад, а без истории — на главную
// (#3535; раньше /search числился «домашним» и показывал тост выхода).
const HOME_PATHS = ['/', '/index', '/(tabs)', '/(tabs)/index'];

// Корневые вкладки без собственной цели Back: при пустой истории ведут на
// главную, а не закрывают приложение (холодный старт по ссылке на /search).
const HOME_FALLBACK_PATHS = ['/search'];

type AndroidBackHandlerOptions = {
  /**
   * Явная цель аппаратной кнопки «Назад». Нужна, когда экран открыт переходом
   * между tab-роутами (напр. Профиль → Мои точки): `router.back()` уводит на
   * предыдущую вкладку (Главную), а не на экран-источник (#548). Возврат `true`
   * означает, что переход выполнен и событие поглощено.
   */
  resolveBack?: () => boolean;
};

type BackLayer = { dismiss: () => boolean; resolve: () => boolean };

// Все подписчики хука на видимых экранах, новые в конце. Android зовёт первым
// последнего подписчика, а нижний док монтируется заново после /login и встаёт
// новее экрана. Поэтому решает не порядок подписки, а порядок шагов: сначала
// панели всех слоёв, потом явные цели, и только затем переход назад (#5433).
// Обходит слои только верхний подписчик. Если он вернул false (второе нажатие на
// главной — выход), Android зовёт следующих, и они обязаны промолчать.
const activeLayers: BackLayer[] = [];

/**
 * Hook that manages Android hardware back button behavior.
 *
 * The BackHandler subscription lives only while the calling screen is focused.
 * `BackHandler` serves the NEWEST subscription first and tab screens stay mounted
 * after the user leaves them, so a subscription that followed every render (it
 * used to re-subscribe on each `pathname` or callback change) let a hidden
 * screen win the hardware Back press — Calendar sent the user to the profile,
 * Messages closed an invisible thread (NAV-1).
 *
 * @param onDismiss - Optional callback to close a visible modal/sheet.
 *                    Return `true` if the modal was dismissed (back press consumed).
 *                    Return `false` to let the default behavior proceed.
 * @param options   - Optional explicit back target (`resolveBack`).
 */
export function useAndroidBackHandler(
  onDismiss?: () => boolean,
  options?: AndroidBackHandlerOptions,
) {
  const pathname = usePathname();
  const router = useRouter();
  const lastBackPressTime = useRef(0);
  const resolveBack = options?.resolveBack;

  // Latest inputs live in refs so the subscription depends on focus only, not on
  // the identity of the callbacks or the current route.
  const pathnameRef = useRef(pathname);
  const onDismissRef = useRef(onDismiss);
  const resolveBackRef = useRef(resolveBack);
  useEffect(() => {
    pathnameRef.current = pathname;
    onDismissRef.current = onDismiss;
    resolveBackRef.current = resolveBack;
  });

  const handleBackPress = useCallback((own: BackLayer): boolean => {
    if (activeLayers[activeLayers.length - 1] !== own) return false;
    const layers = [...activeLayers].reverse();

    // 1. Try to dismiss the active modal/sheet of any visible layer first
    if (layers.some((layer) => layer.dismiss())) return true;

    // 2. Explicit back target (e.g. Профиль для экранов, открытых из профиля).
    if (layers.some((layer) => layer.resolve())) return true;

    // 3. On home screen — double-tap to exit
    const normalized = pathnameRef.current.replace(/^\/\(tabs\)/, '') || '/';
    const isHome = HOME_PATHS.includes(normalized);

    if (isHome) {
      const now = Date.now();
      if (now - lastBackPressTime.current < 2000) {
        // Second press within 2 seconds — let the app exit
        return false;
      }
      lastBackPressTime.current = now;
      ToastAndroid.show(i18nT('shared:hooks.useAndroidBackHandler.nazhmite_esche_raz_dlya_vyhoda_6b6fd338'), ToastAndroid.SHORT);
      return true;
    }

    // 4. Default: let the router go back
    if (router.canGoBack()) {
      router.back();
      return true;
    }

    if (HOME_FALLBACK_PATHS.includes(normalized)) {
      router.replace('/');
      return true;
    }

    return false;
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return undefined;

      const layer: BackLayer = {
        dismiss: () => onDismissRef.current?.() ?? false,
        resolve: () => resolveBackRef.current?.() ?? false,
      };
      activeLayers.push(layer);
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => handleBackPress(layer));
      return () => {
        activeLayers.splice(activeLayers.indexOf(layer), 1);
        subscription.remove();
      };
    }, [handleBackPress]),
  );
}
