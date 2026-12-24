import React, { memo, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
    type ViewInstance,
    ScrollView,
    StyleSheet,
    Text,
    View,
    Platform,
    useWindowDimensions,
} from "react-native";
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { METRICS } from '@/constants/layout';
import { useThemedColors } from '@/hooks/useTheme';
import DeferredStableContent from '@/components/travel/DeferredStableContent';
import TravelDescriptionHtml from '@/components/travel/TravelDescriptionHtml';
import { runAfterInteractions } from '@/utils/runAfterInteractions';
import type { ArticleBodyMediaIndex } from '@/components/travel/stableContent/articleBodyMedia';
import { articleBodyIslandKey, resolveArticleBodyIsland } from '@/components/travel/stableContent/articleBodyIslandSource';
import { translate as i18nT } from '@/i18n'
import { useResponsive } from '@/hooks/useResponsive';
import { trackTravelDetailAction } from '@/utils/travelDetailAnalytics';
import { useTravelLoaderPayload } from '@/components/travel/details/travelLoaderData';
import ArticleReadingToolsPlaceholder from '@/components/travel/reading/ArticleReadingToolsPlaceholder';
import { isActualPublicArticleReadingPath, type PublicArticleReadingTarget } from '@/components/travel/reading/articleReadingPublicPath';


interface TravelDescriptionProps {
    htmlContent: string;
    contentLang?: string;
    title?: string;
    noBox?: boolean;
    // htmlContent — серверный canonical safe_html (#709): без полного sanitize, только дешёвый guard
    serverSanitized?: boolean;
    // #1256: индекс `media.article_body`. Есть только у тела статьи: у «Рекомендаций»,
    // «Плюсов» и «Минусов» манифеста нет, и они остаются на клиентской сборке URL.
    articleBodyMedia?: ArticleBodyMediaIndex | null;
    analyticsTravelId?: number;
    readingTarget?: PublicArticleReadingTarget;
    eager?: boolean;
}

const ArticleReadingTools = React.lazy(() => Promise.resolve(import('@/components/travel/reading/ArticleReadingTools')));

const HEAVY_HTML_REVEAL_ROOT_MARGIN = '0px 0px 400px 0px';
const OBSERVER_ATTACH_RETRY_MS = 50;
const OBSERVER_ATTACH_RETRY_LIMIT = 20;

function resolveWebElement(node: unknown): Element | null {
    if (node == null || typeof Element === 'undefined') return null;
    if (node instanceof Element) return node;
    if (typeof node !== 'object') return null;
    const host = node as { getNativeNode?: () => unknown; _nativeNode?: unknown };
    const native = typeof host.getNativeNode === 'function' ? host.getNativeNode() : host._nativeNode;
    return native instanceof Element ? native : null;
}

/**
 * Оптимизированное описание путешествия:
 * - На web монтаж тяжёлого HTML ждёт приближения плейсхолдера к viewport + idle:
 *   синхронный mount большого описания (десятки KB + Instagram-фасады) во время
 *   гидратации RN Web блокирует первый интерактив.
 *   До готовности рендера остаётся исходный серверный HTML или скелет.
 * - На native парсинг откладывается до простоя JS-потока (runAfterInteractions + 2s форсаж).
 */

type TravelDescriptionContentProps = TravelDescriptionProps & {
    dimensions: { width: number; height: number };
    hasLoaderTravel: boolean;
};

const TravelDescriptionContent: React.FC<TravelDescriptionContentProps> = ({
                                                                 htmlContent,
                                                                 contentLang,
                                                                 noBox = false,
                                                                 serverSanitized = false,
                                                                 articleBodyMedia = null,
                                                                 analyticsTravelId,
                                                                 readingTarget,
                                                                 eager = false,
                                                                 dimensions: { width, height },
                                                                 hasLoaderTravel,
                                                             }) => {
    const isMobileLayout = width < METRICS.breakpoints.tablet;
    const colors = useThemedColors();
    const shouldUseFullWidthLayout = noBox && !isMobileLayout;
    const descriptionRef = useRef<ViewInstance | null>(null);
    // null — адрес страницы ещё не проверен: место панели занято, но её самой нет.
    const [readingToolsReady, setReadingToolsReady] = useState<boolean | null>(null);
    useEffect(() => {
        setReadingToolsReady(Platform.OS === 'web' && !!readingTarget && isActualPublicArticleReadingPath(readingTarget.path));
    }, [readingTarget]);
    const readingRevision = useMemo(
        () => readingTarget && Platform.OS === 'web' ? articleBodyIslandKey(htmlContent) : null,
        [readingTarget, htmlContent],
    );

    useEffect(() => {
        if (Platform.OS !== 'web' || analyticsTravelId == null) return;
        const root = resolveWebElement(descriptionRef.current);
        if (!root) return;

        const handleContactClick = (event: Event) => {
            const anchor = event.target instanceof Element
                ? event.target.closest('a[href^="tel:" i]')
                : null;
            if (anchor && root.contains(anchor)) trackTravelDetailAction(analyticsTravelId, 'contact_phone');
        };

        // The wrapper is shared by the SSR description and the deferred HTML.
        root.addEventListener('click', handleContactClick, true);
        return () => root.removeEventListener('click', handleContactClick, true);
    }, [analyticsTravelId]);

    // ✅ ОПТИМИЗАЦИЯ: Адаптивные размеры контейнера
    const pageHeight = useMemo(() => Math.round(height * 0.7), [height]);
    const contentWidth = useMemo(() => {
        const maxContent = shouldUseFullWidthLayout ? width : Math.min(width, 760);
        const padding = shouldUseFullWidthLayout
            ? (width >= 768 ? 32 : width >= 480 ? 24 : 16)
            : (width >= 768 ? 64 : width >= 480 ? 40 : 32);
        return Math.max(maxContent - padding, 220);
    }, [shouldUseFullWidthLayout, width]);

    // «Вес» описания: лёгкое (короткий текст без эмбедов/множества фото) можно
    // монтировать сразу после кадров гидратации — idle-gate для него лишняя задержка.
    // estimatedHeight — резерв высоты плейсхолдера, чтобы swap placeholder→контент
    // не давал крупного CLS (#561).
    const { isEmptyHtml, isHeavyHtml, estimatedHeight } = useMemo(() => {
        const raw = String(htmlContent || '');
        const text = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const imgCount = (raw.match(/<img/gi) || []).length;
        const embedCount = (raw.match(/instagram\.com|<iframe/gi) || []).length;
        const heavy = raw.length > 6000 || embedCount > 0 || imgCount > 4;
        const charsPerLine = Math.max(28, Math.round(contentWidth / 8));
        const lines = Math.max(1, Math.ceil(text.length / charsPerLine));
        const reserve = Math.min(Math.max(lines * 26 + imgCount * 240 + embedCount * 420, 120), 4000);
        // After lifting the answer card out, a valid article body can contain only media.
        const isEmptyHtml = !text && imgCount === 0 && !/<(?:iframe|video)\b/i.test(raw);
        return { isEmptyHtml, isHeavyHtml: heavy, estimatedHeight: reserve };
    }, [htmlContent, contentWidth]);

    // Монтаж тяжёлого HTML откладываем на обеих платформах, чтобы не блокировать
    // первый интерактив (web: гидратация шелла/hero; native: взаимодействия).
    const [revealedHtml, setRevealedHtml] = useState<string | null>(null);
    const canParseHtml = eager || revealedHtml === htmlContent;
    const islandKey = useMemo(
        () => (Platform.OS === 'web' && serverSanitized && hasLoaderTravel ? articleBodyIslandKey(htmlContent) : null),
        [hasLoaderTravel, htmlContent, serverSanitized],
    );
    const initialDescriptionHtml = useMemo(
        () => islandKey === null
            ? null
            // #3237: серверный HTML несёт `alt` у каждой картинки — подпись автора или пустой.
            // #3316: адреса картинок отложены до LCP-фото первого экрана.
            // #3408: адреса — те же ступени, что у полного рендера, а не оригинал без `w`.
            // #3414, #4418: тот же резерв места и та же раскладка — подмена острова не двигает текст.
            // Строит его сервер; клиент берёт отрисованный из документа.
            : resolveArticleBodyIsland(htmlContent, articleBodyMedia, islandKey),
        [articleBodyMedia, htmlContent, islandKey],
    );
    const hasInitialDescription = initialDescriptionHtml !== null;

    useEffect(() => {
        if (eager) return;
        let cancelled = false;
        const reveal = () => {
            if (!cancelled) setRevealedHtml(htmlContent);
        };

        if (Platform.OS === "web") {
            const w = typeof window !== "undefined" ? (window as any) : null;
            let idleId: number | null = null;
            let observer: { observe: (target: unknown) => void; disconnect: () => void } | null = null;
            let revealTimeoutId: ReturnType<typeof setTimeout> | null = null;
            let revealScheduled = false;
            // Лёгкое описание раскрываем сразу после hydration effect: рендер был
            // одинаковым на первом клиентском проходе, поэтому mismatch'а нет, а
            // пользователь не ждёт proximity/idle-ворота (#557).
            if (!isHeavyHtml) {
                reveal();
                return () => {
                    cancelled = true;
                };
            }

            // #1552: тяжёлое тело статьи находится ниже первого экрана. Прежний
            // безусловный reveal через 800 мс запускал prepareStableContentHtml во
            // время поздней гидратации и добавлял 179–215 мс к production TBT.
            // Готовим HTML, когда зарезервированный плейсхолдер приблизился к
            // viewport, а затем отдаём работу первому idle-окну.
            const scheduleReveal = () => {
                if (cancelled || revealScheduled) return;
                revealScheduled = true;
                if (w?.requestIdleCallback) {
                    idleId = w.requestIdleCallback(reveal, { timeout: 600 });
                } else {
                    revealTimeoutId = setTimeout(reveal, 0);
                }
            };

            const Observer = w?.IntersectionObserver;
            let attachRetryCount = 0;
            const attachObserver = (): boolean => {
                if (typeof Observer !== 'function') {
                    scheduleReveal();
                    return true;
                }
                const target = resolveWebElement(descriptionRef.current) ?? descriptionRef.current;
                if (!target) return false;
                let created: { observe: (node: unknown) => void; disconnect: () => void }
                try {
                    created = new Observer(
                        (entries: Array<{
                            isIntersecting?: boolean;
                            intersectionRatio?: number;
                        }>) => {
                            const hasReachedDescription = entries.some((entry) =>
                                entry.isIntersecting ||
                                Number(entry.intersectionRatio) > 0
                            );
                            if (hasReachedDescription) {
                                observer?.disconnect();
                                scheduleReveal();
                            }
                        },
                        // A server-rendered article can exceed 100 viewports.
                        // Reveal on contact; a percentage of its full height may
                        // never fit inside the viewport, even while reading it.
                        {
                            // A readable server body does not need skeleton lookahead.
                            rootMargin: hasInitialDescription ? '0px' : HEAVY_HTML_REVEAL_ROOT_MARGIN,
                            threshold: 0,
                        },
                    )
                } catch {
                    observer = null;
                    scheduleReveal();
                    return true;
                }
                observer = created
                try {
                    created.observe(target);
                    return true;
                } catch {
                    created.disconnect();
                    observer = null;
                    return false;
                }
            };

            if (!attachObserver()) {
                const retryAttach = () => {
                    if (cancelled || revealScheduled) return;
                    if (attachObserver()) return;
                    attachRetryCount += 1;
                    if (attachRetryCount >= OBSERVER_ATTACH_RETRY_LIMIT) {
                        scheduleReveal();
                        return;
                    }
                    revealTimeoutId = setTimeout(retryAttach, OBSERVER_ATTACH_RETRY_MS);
                };
                revealTimeoutId = setTimeout(retryAttach, 0);
            }

            return () => {
                cancelled = true;
                observer?.disconnect();
                if (idleId != null && w?.cancelIdleCallback) w.cancelIdleCallback(idleId);
                if (revealTimeoutId) clearTimeout(revealTimeoutId);
            };
        }

        const task = runAfterInteractions(reveal);
        // Форсаж: если что-то пойдёт не так — смонтировать через 2s
        const timeoutId = setTimeout(reveal, 2000);

        return () => {
            cancelled = true;
            task.cancel();
            clearTimeout(timeoutId);
        };
    }, [eager, hasInitialDescription, htmlContent, isHeavyHtml]);

    const styles = useMemo(() => StyleSheet.create({
        // ✅ РЕДИЗАЙН: Улучшенный контейнер с современными стилями
        wrapper: {
            alignSelf: "center",
            width: "100%",
            maxWidth: 760,
            paddingHorizontal: Platform.select({
                web: 0,
                default: 16
            }),
            paddingTop: Platform.select({
                web: 24,
                default: 20
            }),
            paddingBottom: Platform.select({
                web: 40,
                default: 28
            }),
            backgroundColor: 'transparent',
        },

        wrapperNoBox: {
            alignSelf: "stretch",
            maxWidth: undefined,
            paddingHorizontal: 0,
            paddingTop: 0,
            paddingBottom: 0,
        },

        inner: {
            position: "relative",
            paddingTop: 8,
        },

        placeholder: {
            textAlign: "center",
            color: colors.textMuted,
            fontSize: DESIGN_TOKENS.typography.sizes.md,
            paddingVertical: DESIGN_TOKENS.spacing.xxs,
            
        },

        fixedHeightBlock: {
            borderWidth: 1,
            borderColor: colors.borderLight,
            borderRadius: DESIGN_TOKENS.radii.md,
            backgroundColor: colors.surface,
            overflow: "hidden",
        },

        scrollArea: {},

        scrollContent: {
            paddingBottom: DESIGN_TOKENS.spacing.lg,
        },

        webLazyContentFallback: {
            width: '100%',
            minHeight: 320,
            justifyContent: 'center',
            paddingBottom: DESIGN_TOKENS.spacing.lg,
        },

        stamp: {
            position: "absolute",
            top: 8,
            right: 8,
            width: Platform.select({ web: 80, default: 60 }),
            height: Platform.select({ web: 80, default: 60 }),
            opacity: 0.15,
            zIndex: 1,
        },
    }), [colors]);

    const contentFallback = (
      <View
        testID="travel-description-fallback"
        style={
          Platform.OS === "web"
            ? [styles.webLazyContentFallback, { minHeight: estimatedHeight }]
            : undefined
        }
      >
        <Text style={styles.placeholder}>{i18nT('travel:components.travel.TravelDescription.zagruzhaem_opisanie_4a65d6c3')}</Text>
      </View>
    );
    const initialContent = initialDescriptionHtml === null ? null : (
        <TravelDescriptionHtml html={initialDescriptionHtml} sourceKey={islandKey ?? undefined} fullWidth={noBox} lang={contentLang} />
    );

    const inner = (
      <View
        style={[
          styles.inner,
          { pointerEvents: 'box-none' } as any,
        ]}
      >
          {/* P1-6: Декоративный штамп удалён — добавлял визуальный шум и лишний запрос */}

          {/* Контент */}
          {isEmptyHtml ? (
            <Text style={styles.placeholder}>{i18nT('travel:components.travel.TravelDescription.avtor_esche_ne_dobavil_opisanie_ce4c5ca8')}</Text>
          ) : canParseHtml ? (
            <DeferredStableContent
              html={htmlContent}
              lang={contentLang}
              contentWidth={contentWidth}
              fullWidth={noBox}
              serverSanitized={serverSanitized}
              articleBodyMedia={articleBodyMedia}
              fallback={initialContent ?? contentFallback}
            />
          ) : initialContent ?? contentFallback}
      </View>
    );

    return (
      <View
        ref={descriptionRef}
        collapsable={false}
        style={[
          styles.wrapper,
          noBox && styles.wrapperNoBox,
        ]}
        testID="travel-description"
      >
        {readingToolsReady === null && readingRevision && !isEmptyHtml && readingTarget && noBox ? <ArticleReadingToolsPlaceholder /> : null}
        {readingToolsReady && readingRevision && !isEmptyHtml && readingTarget && isActualPublicArticleReadingPath(readingTarget.path) && noBox ? (
          <Suspense fallback={<ArticleReadingToolsPlaceholder />}>
            <ArticleReadingTools container={descriptionRef} articleId={readingTarget.articleId} publicPath={readingTarget.path} contentLocale={contentLang} revision={readingRevision} />
          </Suspense>
        ) : null}
        {noBox ? (
          // Travel details already owns the vertical ScrollView. A second,
          // unconstrained native ScrollView here competes for every gesture and
          // makes a long article feel viscous even though it has no independent
          // scroll range. Keep the content in the parent's single scroll chain.
          <View style={[styles.scrollArea, styles.scrollContent]}>{inner}</View>
        ) : (
          <View style={[styles.fixedHeightBlock, { height: pageHeight }]}>
            <ScrollView
              style={styles.scrollArea}
              contentContainerStyle={styles.scrollContent}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
              {...(Platform.OS === "web" ? ({ overScrollMode: "never" } as any) : {})}
            >
              {inner}
            </ScrollView>
          </View>
        )}
      </View>
    );
};

function LoaderTravelDescription(props: TravelDescriptionProps) {
    const dimensions = useResponsive();
    return <TravelDescriptionContent {...props} dimensions={dimensions} hasLoaderTravel />;
}

function WindowTravelDescription(props: TravelDescriptionProps) {
    const dimensions = useWindowDimensions();
    return <TravelDescriptionContent {...props} dimensions={dimensions} hasLoaderTravel={false} />;
}

function TravelDescription(props: TravelDescriptionProps) {
    const hasLoaderTravel = Boolean(useTravelLoaderPayload()?.travel);
    return Platform.OS === 'web' && hasLoaderTravel
        ? <LoaderTravelDescription {...props} />
        : <WindowTravelDescription {...props} />;
}

export default memo(TravelDescription);
