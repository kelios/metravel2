// TabLayout.tsx — кастомный header + полный офф таббара
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import { Platform } from 'react-native';
import { useIsFocused, usePathname } from 'expo-router';
import Tabs from '@/components/layout/RouteTabs';
import CustomHeader from '@/components/layout/CustomHeader';
import LoaderScreenErrorBoundary from '@/components/ui/LoaderScreenErrorBoundary';
import { isQuestDetailHeaderPath, shouldShowBrandRow, shouldShowHeaderContextBar } from '@/components/layout/customHeaderModel';
import {
    HEADER_HEIGHT_FALLBACK,
    HEADER_LAYOUT_BREAKPOINTS,
    getHeaderVariantForBand,
    getHeaderVariantForWidth,
    type HeaderVariant,
    type HeaderViewportBand,
} from '@/components/layout/headerLayoutContract';
import { useHasListFilterQuery } from '@/components/layout/useListFilterQuery';
import { useHydrationReady } from '@/hooks/useHydrationReady';
import { readViewportWidth } from '@/utils/viewportMetrics';
import { resolveQuestHeaderPresentation } from '@/components/layout/questHeaderPresentation';
import { useDocumentRouteRegistration } from '@/components/layout/documentView';
import { inactiveScreenWebAttributes, renderInactiveScreenBoundary } from '@/components/layout/InactiveScreenBoundary';

const getHeaderHeightCacheKey = (variant: HeaderVariant) => `mt:header-height:${variant}`;

// #1643: ширина берётся из общего кэша вьюпорта, а не прямым
// `window.innerWidth`. Прямое чтение — forced layout, а этот хелпер зовётся из
// двух эффектов шапки поверх такого же чтения в сторе `useResponsive`: прод-профиль
// 2026-08-30 (mobile, CPU ×4) насчитал тут 18.0 мс на `/` и 42.1 мс на
// travel-детали. Кэш сбрасывается на `resize`/`orientationchange`, поэтому
// значение остаётся точным. Непригодное чтение (нет окна, 0/NaN) даёт
// `compactRow` — тот же fallback, что стоял здесь для не-web.
// #1725: отфильтрованный список несёт строку возврата, то есть у него ДРУГОЙ
// вариант шапки, а вариант служит ключом кэша измеренной высоты — иначе высота
// бара уехала бы в ключ варианта без бара. `hasFilterQuery` приходит ПАРАМЕТРОМ,
// из тех же параметров роутера, по которым решает `CustomHeader`: читать здесь
// `window.location.search` нельзя, `ListTravelBase` синхронизирует `search`/`sort`
// через `history.replaceState`, и адрес расходится с параметрами роутера —
// резерв высоты тогда обещал бы бар, которого на экране нет.
const getHeaderVariant = (pathname: string, hasFilterQuery: boolean): HeaderVariant => {
    const width =
        Platform.OS === 'web'
            ? readViewportWidth() ?? HEADER_LAYOUT_BREAKPOINTS.compactRow
            : HEADER_LAYOUT_BREAKPOINTS.compactRow;
    const isCompact = width < HEADER_LAYOUT_BREAKPOINTS.compactRow;
    if (Platform.OS === 'web' && isQuestDetailHeaderPath(pathname)) {
        return resolveQuestHeaderPresentation({ width, height: 0, isWeb: true }).headerInScreenRow
            ? 'quest-screen'
            : 'wide-nobar';
    }
    // Строку «←» в телефонном виде рисует бар только ниже mobileContext (#2099).
    const isBarMobile = width < HEADER_LAYOUT_BREAKPOINTS.mobileContext;
    const hasBar = shouldShowHeaderContextBar(pathname || '/', isCompact, hasFilterQuery, isBarMobile);
    return getHeaderVariantForWidth(width, hasBar, shouldShowBrandRow(pathname || '/', isBarMobile));
};

// SSR/первый-рендер вариант: НЕ читаем window/sessionStorage, иначе статический
// HTML (всегда desktop) не совпадёт с первым клиентским рендером → hydration mismatch (#418).
// Реальный вариант/высоту подтягивает useEffect после маунта.
const getStaticHeaderVariant = (pathname: string): HeaderVariant => {
    if (Platform.OS === 'web' && isQuestDetailHeaderPath(pathname)) return 'wide-nobar';
    const hasBar = shouldShowHeaderContextBar(pathname || '/', false);
    return getHeaderVariantForBand('wide', hasBar);
};

const readCachedHeaderHeight = (variant: HeaderVariant): number => {
    const fallback = HEADER_HEIGHT_FALLBACK[variant];
    if (Platform.OS !== 'web' || typeof window === 'undefined') return fallback;
    try {
        const raw = window.sessionStorage?.getItem(getHeaderHeightCacheKey(variant));
        const parsed = raw ? Number(raw) : NaN;
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } catch {
        /* noop */
    }
    return fallback;
};

// R-1 — на табе карты прячем глобальную шапку на мобильном (native + web-mobile):
// собственная строка поиска карты («Искать места») должна быть верхним элементом,
// как в Google/Organic Maps. Глобальная шапка дублировала поиск и занимала полосу.
// На desktop-web шапку оставляем: там нет нижнего дока, и nav-бар нужен.
const MAP_HEADER_MOBILE_BREAKPOINT = HEADER_LAYOUT_BREAKPOINTS.mobileContext;
const isMapRoute = (pathname: string) => pathname === '/map' || pathname.startsWith('/map/');
const shouldHideHeaderForMap = (pathname: string): boolean => {
    if (!isMapRoute(pathname)) return false;
    if (Platform.OS !== 'web') return true;
    // The SSR marker lets critical CSS hide this slot on mobile before paint.
    // `readViewportWidth()` отдаёт null не только без окна, но и когда браузер
    // вернул 0/NaN (скрытая вкладка, панель нулевой ширины). Раньше нулевая
    // ширина проходила как «мобильный» и прятала шапку; теперь непригодное
    // чтение уходит в ту же ветку, что и SSR, то есть совпадает со статическим
    // HTML и не может дать рассинхрон гидрации.
    const width = readViewportWidth();
    if (width === null) return false;
    return width < MAP_HEADER_MOBILE_BREAKPOINT;
};

const Header = React.memo(function Header() {
    // The header element is rendered inside its screen's navigation/focus
    // providers; expo-router 58 warns when `navigation.isFocused()` runs during
    // render, so focus is read through the hook with the same semantics.
    const isNavigationTarget = useIsFocused();
    const pathname = usePathname() || '/';
    const hydrationReady = useHydrationReady();
    // До гидратации всегда `false`: статический HTML один и тот же для `/search`
    // и `/search?categoryTravelAddress=33,43` (#1725).
    const hasFilterQuery = useHasListFilterQuery(hydrationReady);
    const [, setVariant] = useState<HeaderVariant>(() => getStaticHeaderVariant(pathname));
    // Mobile-only: re-evaluate header suppression on resize/route so the map tab
    // drops the global header bar once we know the viewport is mobile.
    const [hideForMap, setHideForMap] = useState<boolean>(() =>
        Platform.OS === 'web' ? false : shouldHideHeaderForMap(pathname)
    );
    const [measuredHeight, setMeasuredHeight] = useState<number>(
        () => HEADER_HEIGHT_FALLBACK[getStaticHeaderVariant(pathname)],
    );
    // #1144: `measuredHeight` до первого `onLayout` — это «десктопная» догадка
    // (`getStaticHeaderVariant` обязан совпасть со статическим HTML, иначе hydration
    // mismatch, #418). Ставить её инлайном нельзя: `useHydrationReady` переключается
    // сразу после первого коммита, то есть ещё ДО первого кадра, и мобильный первый
    // экран успевал отрисоваться с 78 px вместо 116 px. Пользователь скачка не видел
    // (сверху лежал SSG-скелет), но Chrome фиксировал позицию `main` и при снятии
    // скелета записывал сдвиг: замер прода 2026-07-30 — одна запись 0.1508 из 0.1665.
    // До реального измерения высоту держит медиазапрос `[data-header-slot]`.
    const [hasMeasuredHeight, setHasMeasuredHeight] = useState(false);

    useEffect(() => {
        if (!hydrationReady) return;
        const next = getHeaderVariant(pathname, hasFilterQuery);
        setVariant(next);
        setMeasuredHeight(readCachedHeaderHeight(next));
        setHideForMap(shouldHideHeaderForMap(pathname));
    }, [hasFilterQuery, hydrationReady, pathname]);

    useEffect(() => {
        if (!hydrationReady || Platform.OS !== 'web' || typeof window === 'undefined') return;
        const onResize = () => {
            const next = getHeaderVariant(pathname, hasFilterQuery);
            setVariant((prev) => {
                if (prev === next) return prev;
                setMeasuredHeight(readCachedHeaderHeight(next));
                return next;
            });
            setHideForMap((prev) => {
                const nextHide = shouldHideHeaderForMap(pathname);
                return prev === nextHide ? prev : nextHide;
            });
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, [hasFilterQuery, hydrationReady, pathname]);

    const handleHeaderHeight = useCallback((h: number) => {
        // The SSR/first-client placeholder can report a route-specific interim
        // height. It must not replace the CSS reservation before hydrated
        // responsive geometry and Suspense fallbacks are in place.
        if (!hydrationReady || h <= 0) return;
        setHasMeasuredHeight(true);
        setMeasuredHeight((prev) => (prev === h ? prev : h));
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            try {
                const v = getHeaderVariant(pathname, hasFilterQuery);
                window.sessionStorage?.setItem(getHeaderHeightCacheKey(v), String(Math.round(h)));
            } catch {
                /* noop */
            }
        }
    }, [hasFilterQuery, hydrationReady, pathname]);

    // R-1 — на табе карты (мобильный) шапки нет вовсе: ни самой шапки, ни
    // зарезервированной высоты-обёртки, иначе сверху осталась бы пустая «дырка».
    if (hideForMap) return null;

    if (Platform.OS === 'web') {
        // #1144: до гидрации вариант шапки приходится считать «десктопным» — статический
        // HTML один на все вьюпорты, и любое чтение window здесь дало бы hydration mismatch
        // (#418). Из-за этого мобильный первый экран резервировал 78 px вместо 116 px, а
        // после гидрации весь `main` уезжал вниз на 38 px: замер прода 2026-07-30 —
        // одна запись layout-shift 0.1508 при бюджете 0.1 на всю страницу.
        //
        // Высоту-заглушку задаём медиазапросом (`[data-header-slot=""]` в
        // utils/criticalCSSBuilder.ts):
        // разметка одинакова на сервере и клиенте, а нужный размер выбирает CSS ещё до
        // первого кадра. Инлайновую высоту ставим только после гидрации — тогда она уже
        // основана на реальном измерении и совпадает с зарезервированной.
        // Параметры запроса сюда НЕ входят намеренно: это до-гидратационный
        // резерв, а статический HTML один и тот же для `/search` и
        // `/search?categoryTravelAddress=33,43` (#1725).
        const hasPhoneContextBar = shouldShowHeaderContextBar(pathname || '/', true, false, true);
        // #2100: вложенный экран телефона резервирует только строку «←» (52).
        const hasPhoneBrandRow = shouldShowBrandRow(pathname || '/', true);
        const hasCompactContextBar = shouldShowHeaderContextBar(pathname || '/', true, false, false);
        const hasWideContextBar = shouldShowHeaderContextBar(pathname || '/', false);
        const heightForBand = (band: HeaderViewportBand, hasBar: boolean, hasBrandRow = true) =>
            HEADER_HEIGHT_FALLBACK[getHeaderVariantForBand(band, hasBar, hasBrandRow)];
        const mobileHeight = heightForBand('mobile', hasPhoneContextBar, hasPhoneBrandRow);
        const isQuestDetail = isQuestDetailHeaderPath(pathname);
        const compactHeight = isQuestDetail
            ? HEADER_HEIGHT_FALLBACK['quest-screen']
            : heightForBand('compact', hasCompactContextBar);
        const wideHeight = heightForBand('wide', hasWideContextBar);
        const headerSlotStyle: React.CSSProperties & {
            '--mt-header-slot-mobile': string;
            '--mt-header-slot-compact': string;
            '--mt-header-slot-wide': string;
        } = {
            '--mt-header-slot-mobile': `${isQuestDetail ? HEADER_HEIGHT_FALLBACK['quest-screen'] : mobileHeight}px`,
            '--mt-header-slot-compact': `${compactHeight}px`,
            '--mt-header-slot-wide': `${wideHeight}px`,
            ...(hasMeasuredHeight ? { height: measuredHeight } : null),
        };

        return React.createElement(
            'div',
            {
                'data-header-slot': '',
                'data-map-header-slot': isMapRoute(pathname) ? 'true' : undefined,
                style: headerSlotStyle,
                // #2910: шапка прежнего экрана рендерится навигатором вне его
                // `screenLayout` — её прячем тем же правилом, что и сам экран.
                ...inactiveScreenWebAttributes(isNavigationTarget),
            },
            // #3467: шапка — своя Suspense-граница (в SSR только маркеры <!--$-->):
            // тап по статье в окне гидратации не дорисовывает шапку синхронно, а тап
            // по шапке — экран. Слот с резервом высоты остаётся снаружи.
            <React.Suspense fallback={null}>
                <CustomHeader
                    onHeightChange={handleHeaderHeight}
                    isNavigationTarget={isNavigationTarget}
                />
            </React.Suspense>,
        );
    }

    return (
      <CustomHeader isNavigationTarget={isNavigationTarget} />
    );
});

// Все экраны группы адресуемы (`href: undefined`) и скрыты из таббара.
// expo-router 58 (#2727): `href: null` у Tabs.Screen больше не «спрятать кнопку таба», а
// guarded-маршрут без назначения — прямой заход на /login, /registration, /profile (web)
// редиректил на первый таб и ронял auth/favorite/subscribe-флоу. Таббар здесь скрыт целиком
// (`tabBar={() => null}`), поэтому `href: null` не нужен ни одному экрану.
const HIDDEN = { title: '', href: undefined, lazy: true } as const;
const registrationOnlyLayout = () => <></>;

// #2822: упавший loader ловится на уровне экрана — шапка и URL остаются, «Попробовать снова»
// перерисовывает тот же экран, а не сбрасывает приложение на «/». Loader-ы есть только на web.
export const unstable_settings = {
    screenErrorBoundary: Platform.OS === 'web' ? LoaderScreenErrorBoundary : undefined,
};

export default function TabLayout() {
    const registrationOnly = useDocumentRouteRegistration();
    const tabBarHiddenStyle = useMemo(() => ({ display: 'none' as const }), []);
    const travelDetailsOptions =
      Platform.OS === 'web'
        ? { title: '', href: undefined, lazy: true }
        : { ...HIDDEN, lazy: false, freezeOnBlur: false };

    return (
        <>
            <Tabs
                layout={registrationOnly ? registrationOnlyLayout : undefined}
                tabBar={() => null}
                // #2910: посещённые экраны на web остаются смонтированными (Back
                // возвращает их с состоянием), но неактивный экран — `inert` +
                // `aria-hidden`: его кнопки не попадают в фокус и скринридер.
                screenLayout={Platform.OS === 'web' ? renderInactiveScreenBoundary : undefined}
                // Android hardware Back и router.back() должны возвращать на
                // предыдущий активный таб (напр. Профиль → Настройки → Back → Профиль),
                // а не сбрасывать на первый таб (index). Выход с главной всё ещё
                // обрабатывает useAndroidBackHandler (двойной тап) до этого поведения.
                // Web visits keep params for each dynamic route so article A→B
                // is a separate browser entry and app Back can restore A.
                backBehavior={Platform.OS === 'web' ? 'fullHistory' : 'history'}
                screenOptions={{
                    tabBarStyle: tabBarHiddenStyle,
                    // React Navigation keeps the previous screen header mounted during
                    // transitions. Only the focused header may own the skip-link target;
                    // otherwise redirect routes briefly duplicate `main-navigation`.
                    header: () => <Header />,
                    lazy: true,               // экраны создаются по первому фокусу
                    freezeOnBlur: false,      // не замораживаем экраны при потере фокуса
                }}
            >
                {/* #3467: экраны объявлены РОВНО в том порядке, в каком expo-router сортирует
                    файлы группы (sortRoutesWithInitial). Иначе у навигатора объявленные routeNames
                    расходятся с начальным состоянием, и на каждой загрузке из layout-эффекта уходит
                    синхронный ROUTE_NAMES_CHANGED: состояние навигации над ещё не гидратированными
                    Suspense-границами меняется, и React догидратирует всю страницу одной задачей —
                    в том числе внутри первого тапа (INP 450–850 мс на mobile).
                    expo-router 58 (#2727): маршрут, не объявленный здесь, становится placeholder-табом
                    (appendMissingPlaceholderTabRoutes) и в статическом экспорте рендерится пустым,
                    поэтому каждый файл-маршрут группы объявлен явно. Порядок и полноту держит
                    __tests__/app/tabsLayoutScreenOrder.test.ts. */}
                <Tabs.Screen name="index" />
                <Tabs.Screen name="map" options={HIDDEN} />
                <Tabs.Screen name="more" options={HIDDEN} />
                <Tabs.Screen name="about" options={HIDDEN} />
                <Tabs.Screen name="games" options={HIDDEN} />
                <Tabs.Screen name="login" options={HIDDEN} />
                <Tabs.Screen name="terms" options={HIDDEN} />
                <Tabs.Screen name="advent" options={HIDDEN} />
                <Tabs.Screen name="export" options={HIDDEN} />
                <Tabs.Screen name="places" options={HIDDEN} />
                <Tabs.Screen name="search" options={HIDDEN} />
                <Tabs.Screen name="cookies" options={HIDDEN} />
                <Tabs.Screen name="history" options={HIDDEN} />
                <Tabs.Screen name="offline" options={HIDDEN} />
                <Tabs.Screen name="privacy" options={HIDDEN} />
                <Tabs.Screen name="profile" options={HIDDEN} />
                <Tabs.Screen name="articles" options={HIDDEN} />
                <Tabs.Screen name="calendar" options={HIDDEN} />
                <Tabs.Screen name="messages" options={HIDDEN} />
                <Tabs.Screen name="metravel" options={HIDDEN} />
                <Tabs.Screen name="roulette" options={HIDDEN} />
                <Tabs.Screen name="settings" options={HIDDEN} />
                <Tabs.Screen name="trips/my" options={HIDDEN} />
                <Tabs.Screen name="app-stats" options={HIDDEN} />
                <Tabs.Screen name="assistant" options={HIDDEN} />
                <Tabs.Screen name="favorites" options={HIDDEN} />
                <Tabs.Screen name="travelsby" options={HIDDEN} />
                <Tabs.Screen name="disclaimer" options={HIDDEN} />
                <Tabs.Screen name="trip-rules" options={HIDDEN} />
                <Tabs.Screen name="userpoints" options={HIDDEN} />
                <Tabs.Screen name="quests/map" options={HIDDEN} />
                <Tabs.Screen name="travel/new" options={HIDDEN} />
                <Tabs.Screen name="travel/create" options={HIDDEN} />
                <Tabs.Screen name="books/index" options={HIDDEN} />
                <Tabs.Screen name="places/help" options={HIDDEN} />
                <Tabs.Screen name="trips/index" options={HIDDEN} />
                <Tabs.Screen name="registration" options={HIDDEN} />
                <Tabs.Screen name="set-password" options={HIDDEN} />
                <Tabs.Screen name="quests/index" options={HIDDEN} />
                <Tabs.Screen name="become-author" options={HIDDEN} />
                <Tabs.Screen name="subscriptions" options={HIDDEN} />
                <Tabs.Screen name="community-rules" options={HIDDEN} />
                <Tabs.Screen name="quests/scenario" options={HIDDEN} />
                <Tabs.Screen name="trips/community" options={HIDDEN} />
                <Tabs.Screen name="trips/plan/index" options={HIDDEN} />
                <Tabs.Screen name="subscribe/confirm" options={HIDDEN} />
                <Tabs.Screen name="trips/plan/create" options={HIDDEN} />
                <Tabs.Screen name="accountconfirmation" options={HIDDEN} />
                <Tabs.Screen name="subscribe/unsubscribe" options={HIDDEN} />
                <Tabs.Screen name="quests/[city]/[questId]" options={HIDDEN} />
                <Tabs.Screen name="article/[id]" options={HIDDEN} />
                <Tabs.Screen name="book-exports/[job_id]" options={HIDDEN} />
                <Tabs.Screen name="books/[slug]" options={HIDDEN} />
                <Tabs.Screen name="games/[slug]" options={HIDDEN} />
                <Tabs.Screen name="quests/[city]/index" options={HIDDEN} />
                <Tabs.Screen name="quests/country/[country]/index" options={HIDDEN} />
                <Tabs.Screen name="quests/theme/[theme]" options={HIDDEN} />
                <Tabs.Screen name="travel/[id]" options={HIDDEN} />
                <Tabs.Screen name="travels/[param]" options={travelDetailsOptions} />
                <Tabs.Screen name="trips/[id]" options={HIDDEN} />
                <Tabs.Screen name="trips/plan/[id]" options={HIDDEN} />
                <Tabs.Screen name="user/[id]" options={HIDDEN} />
            </Tabs>
        </>
    );
}
