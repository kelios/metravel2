import QuestPreparationChecklist from './QuestPreparationChecklist';
// components/quests/QuestWizard.tsx
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    type ScrollViewInstance,
    type TextInstance,
    View, Text,
    ScrollView, Platform,
    KeyboardAvoidingView, Keyboard
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { generatePrintableQuest } from './QuestPrintable';
import QuestPrintOptionsSheet from './QuestPrintOptionsSheet';
import type { QuestPrintFormat } from '@/utils/questPrintOptions';
import QuestTrustBar from './QuestTrustBar';
import { isLoopQuest, isTicketRequiredQuest } from '@/utils/questAudience';
import {
    HEL_DRIVING_QUEST_ID,
    questMapRouteMode,
    questRouteGeometryRequest,
    resolveQuestMapPresentation,
} from './questMapPresentation';
import { GUEST_QUEST_FREE_STEPS } from '@/utils/guestQuestLimits';
import { useQuestFinaleMedia } from './useQuestFinaleMedia';
import QuestAppOffer from './QuestAppOffer';
import { QuestCompactSidebar, QuestHeaderPanel } from './questWizardShell';
import { QuestManualLinkSheet } from './QuestManualLinkSheet';
import QuestFontScaleSheet from './QuestFontScaleSheet';
import type { QuestScreenMeta } from './questScreenHeaderModel';
import { useQuestScreenHeader } from './useQuestScreenHeader';
import { isQuestIntroActive } from './questRouteModel';
import { isPrintAvailable } from '@/utils/printHtml';
import {
    QuestDesktopMapPanel,
    QuestExcursionsInline,
    QuestExcursionsColumns,
    QuestFinalePanel,
} from './questWizardSections';
import { QuestStepCard, clearQuestCooldowns } from './questWizardStepCard';
import { clearQuestUpgradeDrafts } from '@/utils/questUpgradeDraft';
import QuestIntroRelatedLink from './QuestIntroRelatedLink';
import QuestGuestGate from './QuestGuestGate';
import { takeQuestPointReport } from './questPointReportNavigation';
import { useQuestWizardProgress } from './useQuestWizardProgress';
import { useQuestReminder } from './useQuestReminder';
import {
    confirmQuestAsync,
    copyQuestCoords,
    notifyQuest,
    openQuestMap,
    type QuestMapApp,
} from './questWizardHelpers';
import { exportQuestOfflineMap, getQuestOfflineMapPoints, openQuestOfflineMapInApp } from './questOfflineMapExport';
import { buildQuestFarStepModel, questMedianLegMeters } from './questStepDistance';
import QuestIntroSummary, { QuestIntroAge } from './QuestIntroSummary';
import QuestGamesSlot from './QuestGamesSlot';
import { questSlotPlacement } from '@/components/games/slot/slotPlacement';
import QuestIntroCover from './QuestIntroCover';
import { QUEST_INTRO_COVER_HEIGHT } from './questCoverMedia';
import { useQuestRouteGeometry } from './useQuestRouteGeometry';
import { getQuestRoutePoints } from './questRouteGeometry';

import { fetchQuestByQuestId } from '@/api/quests';
import { saveQuestOffline } from '@/services/offline/questOfflineAdapter';
import { useOfflineCatalog } from '@/hooks/useOfflineCatalog';
import { queueAnalyticsEvent } from '@/utils/analytics';
import { recoverWebFocus } from '@/utils/webFocusRecovery';
import { addPageHideListener, addVisibilityChangeListener } from '@/utils/beforeunloadGuard';
import { flushQuestAnswerAttempts } from '@/utils/questAnswerTelemetry';
import { useThemedColors } from '@/hooks/useTheme';
import { useQuestFontScaleStore } from '@/stores/questFontScaleStore';
import { useQuestHeaderPlacement, useQuestWizardResponsiveModel } from './hooks/useQuestWizardResponsiveModel';
import { useQuestKeyboardReveal } from './hooks/useQuestKeyboardReveal';
import { asBottomDimension, useBottomChromeReservePx, useScrollBottomPadding } from '@/components/layout/bottomChromeInset';
import { trackAuthenticatedQuestServerAnswer, useQuestWizardAnalytics } from './hooks/useQuestWizardAnalytics';
import { createQuestWizardStyles } from './questWizardStyles';
import { useTranslation } from '@/i18n/LocaleProvider';
import { buildQuestCountModel, type QuestCountModel } from '@/utils/questCountModel';

// ===================== ТИПЫ =====================
export type { QuestStep, QuestCity, QuestFinale } from './types';
import type { QuestStep, QuestCity, QuestFinale } from './types';
import { QuestContentLanguageProvider, questContentLocale } from './QuestContentText';
import { translate as i18nT } from '@/i18n'

export type QuestWizardProps = {
    title: string; steps: QuestStep[]; finale: QuestFinale; intro?: QuestStep;
    countModel?: QuestCountModel;
    durationMin?: number;
    difficulty?: 'easy' | 'medium' | 'hard';
    summaryMetaLoading?: boolean;
    storageKey?: string; city?: QuestCity;
    coverUrl?: string;
    /** Теги квеста (meta.tags): `bike` выбирает веломаршрут, `loop` замыкает его к старту. */
    tags?: string[];
    /** Callback для синхронизации прогресса с бэкендом */
    onProgressChange?: (data: {
        currentIndex: number; unlockedIndex: number;
        answers: Record<string, string>; attempts: Record<string, number>;
        hints: Record<string, boolean>; showMap: boolean; completed?: boolean;
        skipped?: Record<string, boolean>; earlyFinish?: boolean;
        /** Клиентские времена для слияния между устройствами (на сервер не уходят) */
        updatedAt?: number; answeredAt?: Record<string, number>;
        /** Поколение: `id` строки, с которой снапшот согласован (#2033) */
        serverId?: number;
    }) => void;
    /** Сброс прогресса: `serverId` — поколение стёртой копии; `true` — удаление на сервере ждёт сети (#2043) */
    onProgressReset?: (serverId: number) => Promise<boolean> | void;
    /** Начальный прогресс с бэкенда/гостевого хранилища — сливается с локальным */
    initialProgress?: {
        currentIndex: number; unlockedIndex: number;
        answers: Record<string, string>; attempts: Record<string, number>;
        hints: Record<string, boolean>; showMap: boolean; completed?: boolean;
        skipped?: Record<string, boolean>; earlyFinish?: boolean;
        updatedAt?: number; answeredAt?: Record<string, number>;
        completionRejected?: boolean;
        /** `id` строки на сервере; `null` — сервер подтвердил, что строки нет (#2033) */
        serverId?: number | null;
    };
    /** Web: обновить бандл (и signed video URL) перед повторной попыткой проигрывания */
    onFinaleVideoRetry?: () => void;
    /** Доп. блок под экскурсиями (напр. «Путешествия по этому городу») */
    relatedTravelsSlot?: React.ReactNode;
    /** Public web intro only; the existing print handler remains shared. */
    showIntroPrint?: boolean;
    /** Email-захват под контентом квеста (INV2-06): «пришлём этот квест на почту» */
    subscribeSlot?: React.ReactNode;
    /** Readonly-рейтинг квеста под заголовком в шапке */
    ratingSlot?: React.ReactNode;
    /** Бейдж «Пройден» + «Пройдено N раз» под заголовком в шапке */
    completionSlot?: React.ReactNode;
    /**
     * #2148: те же сведения данными — на телефоне они уходят в лист (i) и «⋯»
     * строки экрана; desktop рисует `ratingSlot`/`completionSlot`.
     */
    screenMeta?: QuestScreenMeta;
    /**
     * #2148: статусы, требующие внимания («прохождение ждёт отправки», фото
     * отзыва) — на телефоне видимы в закреплённой части. `null`, когда их нет.
     */
    statusSlot?: React.ReactNode;
    /** Пассивная пометка языка: на телефоне рядом с действием маршрута. */
    contentLocaleSlot?: React.ReactNode;
    /** Native: id города/квеста для deep-link локального напоминания о незавершённом квесте */
    questId?: string;
    isQuestScreenFocused?: boolean;
    cityId?: string;
    publicQuestUrl?: string;
    printQuestUrl?: string;
    reportResumeEnabled?: boolean;
    /** Числовой PK квеста (для отзыва после прохождения) */
    questNumericId?: number;
    /** Гостевой режим: первые N точек доступны без логина, дальше — мягкий гейт */
    guestMode?: boolean;
    /** Сколько «настоящих» точек (без intro) гость проходит до гейта */
    guestFreeSteps?: number;
    /** Гость дошёл до гейта (для аналитики quest_guest_gate_view) */
    onGuestGate?: (passedCount: number) => void;
    /** Гость нажал «Войти» в гейте */
    onGuestLogin?: () => void;
    /** Гость нажал «Зарегистрироваться» в гейте */
    onGuestRegister?: () => void;
};

// ===================== ТЕМА =====================
const SPACING = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

// Стабильная пустая ссылка: карточка шага мемоизирована, и новый `[]` на каждом
// рендере сбрасывал бы мемоизацию на всех шагах, кроме последнего.
const EMPTY_PENDING: { id: string; title: string; index: number }[] = [];
const EMPTY_POSTPONED: ReadonlySet<string> = new Set<string>();
const EMPTY_ROUTE_TRACK: [number, number][] = [];

const useQuestWizardTheme = (isMobile: boolean, screenW: number) => {
    const colors = useThemedColors();
    const fontScale = useQuestFontScaleStore((s) => s.fontScale);
    const styles = useMemo(() => createQuestWizardStyles(colors, isMobile, screenW, fontScale), [colors, isMobile, screenW, fontScale]);
    return { colors, styles };
};
// ===================== ОСНОВНОЙ КОМПОНЕНТ =====================
export function QuestWizard({ title, steps, finale, intro, countModel, durationMin, difficulty, summaryMetaLoading, storageKey = 'quest_progress', city, coverUrl, tags, onProgressChange, onProgressReset, initialProgress, onFinaleVideoRetry, relatedTravelsSlot, showIntroPrint, subscribeSlot, ratingSlot, completionSlot, screenMeta, statusSlot, contentLocaleSlot, questId, isQuestScreenFocused = true, cityId, publicQuestUrl, printQuestUrl, reportResumeEnabled = false, questNumericId, guestMode = false, guestFreeSteps = GUEST_QUEST_FREE_STEPS, onGuestGate, onGuestLogin, onGuestRegister }: QuestWizardProps) {
    const { t } = useTranslation();
    const allSteps = useMemo(() => intro ? [intro, ...steps] : steps, [intro, steps]);
    const resolvedCountModel = useMemo(
        () => countModel ?? buildQuestCountModel(steps, intro),
        [countModel, intro, steps],
    );
    // Detail API does not include tags; the list metadata enriches them shortly
    // afterwards. Keep routing paused until that classification is known so a
    // bike quest never flashes a pedestrian route, and a driving quest never
    // requests a walking line before its mode is known.
    const mapPresentation = useMemo(
        () => (tags || questId === HEL_DRIVING_QUEST_ID
            ? resolveQuestMapPresentation({
                tags,
                questId,
                points: steps.map((step) => ({
                    id: step.id,
                    lat: step.lat,
                    lng: step.lng,
                    transportMode: step.transportMode,
                })),
            })
            : null),
        [questId, steps, tags],
    );
    const routeMode = questMapRouteMode(mapPresentation);
    const geometryRequest = questRouteGeometryRequest(mapPresentation);
    const walkTailPoints = useMemo(
        () => (mapPresentation?.kind === 'split' ? steps.slice(mapPresentation.walkTail.fromIndex) : []),
        [mapPresentation, steps],
    );
    const walkedRoute = useQuestRouteGeometry(walkTailPoints, {
        enabled: walkTailPoints.length >= 2,
        requireVerifiedShape: true,
    });
    const hasRoutedWalk = walkedRoute.status === 'ready' && walkedRoute.source === 'routed'
        && walkedRoute.track.length >= 2 && walkedRoute.distanceM > 0 && walkedRoute.distanceM <= 5_000;
    const walkTailTrack = hasRoutedWalk ? walkedRoute.track : EMPTY_ROUTE_TRACK;
    const walkTailMeters = hasRoutedWalk ? walkedRoute.distanceM : null;
    // Кольцевой квест (тег `loop`): карта и все экспорты замыкают маршрут к старту.
    const closeLoopRoute = isLoopQuest(tags);
    const completeRoute = steps.length >= 2 && getQuestRoutePoints(steps).length === steps.length;
    const sharedRoute = useQuestRouteGeometry(steps, {
        closeLoop: closeLoopRoute,
        routeMode: geometryRequest.routeMode,
        enabled: Platform.OS === 'web' && geometryRequest.enabled && completeRoute,
    });

    const wizardModel = useQuestWizardResponsiveModel();
    const {
        screenW, screenH, isMobile,
        compactDesktopLayout,
        useWideInlineLayout,
    } = wizardModel;

    const { colors, styles } = useQuestWizardTheme(isMobile, screenW);

    const {
        currentIndex,
        setCurrentIndex,
        unlockedIndex,
        setUnlockedIndex,
        progressResetEpoch,
        answers,
        setAnswers,
        attempts,
        setAttempts,
        hints,
        setHints,
        showMap,
        setShowMap,
        completedSteps,
        requiredSteps,
        pendingSteps,
        requiredCount,
        displayTotal,
        displayCompleted,
        progress,
        questFinished,
        completionEligible,
        completionRejected,
        retryCompletion,
        questCompleted,
        partiallyCompleted,
        stepsMissingForCompletion,
        finishedEarly,
        completionFinishedAt,
        finishEarly,
        markStepSkipped,
        resetProgress,
    } = useQuestWizardProgress({
        allSteps,
        steps,
        countModel: resolvedCountModel,
        storageKey,
        initialProgress,
        onProgressChange,
        onProgressReset,
    });
    useQuestReminder({
        questId,
        cityId,
        title,
        completedCount: completedSteps.length,
        totalCount: requiredCount,
        // Напоминания и геозоны выключает сам факт финала: игроку, который
        // закончил маршрут частично, напоминать «вернитесь к точке» не нужно.
        questFinished,
    });
    const [showFinaleOnly, setShowFinaleOnly] = useState(false);
    const [resumedReportPoint, setResumedReportPoint] = useState<number>();
    const [desktopNavExpanded, setDesktopNavExpanded] = useState(false);
    const currentStep = allSteps[currentIndex];
    const onRealStep = !!currentStep && currentStep.id !== intro?.id;

    // Гость прошёл лимит бесплатных точек. Гейт показываем каждый раз, когда игрок
    // упирается в очередную ещё не отвеченную точку сверх лимита: пройденные точки
    // и старт остаются доступны (мягкий гейт, не форсит выход), но новые ответы —
    // только после логина. Одноразовый флаг `guestGateDismissed` снимал гейт до
    // конца сессии, и гость проходил весь квест целиком без регистрации —
    // отсюда завершения квестов в аналитике без пользователя и прогресса.
    // The guest handoff counts every answered non-intro point, including optional and final.
    const guestAnsweredCount = guestMode ? steps.filter(step => answers[step.id]).length : completedSteps.length;
    const guestReachedLimit = guestMode && guestAnsweredCount >= guestFreeSteps;
    const guestGateActive = guestReachedLimit && !showFinaleOnly && onRealStep && !answers[currentStep.id];

    // Индекс точки среди настоящих: intro в `steps` нет, поэтому на нём -1.
    const currentRealIndex = intro ? currentIndex - 1 : currentIndex;
    // Карточка шага реально на экране: гостевой гейт и режим «только финал»
    // подменяют её собой. Выражение одно и для рендера, и для `quest_step_view`,
    // иначе аналитика считает просмотры того, чего игрок не видел (#1498).
    const stepCardVisible = !showFinaleOnly && !guestGateActive && !!currentStep;

    const { trackAnswerSubmitted, trackHintOpened, resetFunnelSession } = useQuestWizardAnalytics({
        questId,
        cityId,
        onRealStep,
        stepIndex: currentRealIndex,
        stepVisible: stepCardVisible,
        questFinished,
        questCompleted,
        partiallyCompleted,
        finishedEarly,
        passedCount: completedSteps.length,
        stepsCount: requiredCount,
        guestGateActive,
        guestMode,
        guestAnsweredCount,
        onGuestGate,
    });

    // Каждый шаг (и финал) открываем сверху — иначе на Android контент-ScrollView
    // сохраняет прошлый offset и новый шаг открывается прокрученным вниз.
    const contentScrollRef = useRef<ScrollViewInstance>(null);

    // Клавиатура не ужимает окно (edge-to-edge Android / visual viewport на mobile
    // web), поэтому поле ответа надо и подпереть отступом, и домотать до него.
    // Нижняя панель навигации лежит поверх области прокрутки — её полоса тоже не видна.
    const bottomChromeReservePx = useBottomChromeReservePx();
    const {
        keyboardInset,
        handleContentScroll,
        handleInputFocus,
        handleInputBlur,
        handleAnswerFeedback,
    } = useQuestKeyboardReveal(contentScrollRef, bottomChromeReservePx, stepCardVisible ? currentStep?.id : null);
    const webReadingBottomPadding = useScrollBottomPadding(SPACING.xl + keyboardInset);
    const headerPlacement = useQuestHeaderPlacement(wizardModel, contentScrollRef, keyboardInset, stepCardVisible ? currentStep?.id : null);
    const {
        onAnswerFocusChange,
        onContentScroll: onPlacementContentScroll,
        onScrollBegin: onPlacementScrollBegin,
    } = headerPlacement;
    const handleAnswerFocus = useCallback((node: Parameters<typeof handleInputFocus>[0]) => {
        onAnswerFocusChange(true);
        handleInputFocus(node);
    }, [handleInputFocus, onAnswerFocusChange]);
    const handleAnswerBlur = useCallback(() => {
        onAnswerFocusChange(false);
        handleInputBlur();
    }, [handleInputBlur, onAnswerFocusChange]);
    const handleReadingScroll = useCallback((event: Parameters<typeof handleContentScroll>[0]) => {
        onPlacementContentScroll(event);
        handleContentScroll(event);
    }, [handleContentScroll, onPlacementContentScroll]);
    const beginReadingScroll = useCallback(() => {
        onPlacementScrollBegin();
        Keyboard.dismiss();
    }, [onPlacementScrollBegin]);


    useEffect(() => {
        setDesktopNavExpanded(false);
        // Переход на следующий шаг — штатный момент доставки накопленных попыток
        // (#1276): игрок уже дошёл до сети хотя бы на секунду.
        void flushQuestAnswerAttempts();
        const id = requestAnimationFrame(() => {
            contentScrollRef.current?.scrollTo({ y: 0, animated: false });
        });
        return () => cancelAnimationFrame(id);
    }, [currentStep?.id, showFinaleOnly]);

    // Уход с экрана квеста: дожимаем очередь state-free запросом. Если он не
    // дойдёт (офлайн), события остаются в AsyncStorage до следующего открытия.
    useEffect(() => {
        return () => {
            void flushQuestAnswerAttempts();
        };
    }, []);

    // #1719: на web закрытие вкладки cleanup-эффект НЕ выполняет, и очередь
    // оставалась в хранилище до следующего открытия квеста — а игрок,
    // прошедший квест и закрывший вкладку, второй раз его не открывает.
    // `visibilitychange → hidden` приходит раньше `pagehide` и раньше выгрузки,
    // поэтому у запроса ещё есть шанс уйти; `pagehide` оставлен как второй
    // рубеж для браузеров, которые скрытие не отдают (bfcache на iOS Safari).
    useEffect(() => {
        const flush = () => {
            void flushQuestAnswerAttempts();
        };
        // Хелперы из utils/beforeunloadGuard.ts уже несут guard по платформе,
        // фильтр `visibilityState === 'hidden'` и безопасное снятие — своя копия
        // означала бы, что будущая правка детекта ухода (freeze, bfcache) до
        // квеста не доедет.
        const detachVisibility = addVisibilityChangeListener(flush);
        const detachPageHide = addPageHideListener(flush);
        return () => {
            detachVisibility?.();
            detachPageHide?.();
        };
    }, []);

    const openCurrentStepInMap = useCallback((app: QuestMapApp) => {
        if (!currentStep) return;
        void openQuestMap(currentStep, app);
    }, [currentStep]);

    const copyCurrentStepCoords = useCallback(() => {
        if (!currentStep) return;
        void copyQuestCoords(currentStep);
    }, [currentStep]);

    // #3701: непроверенный ввод по точкам живёт только в этом экземпляре
    // визарда — вне прогресса, попыток и аналитики; сброс квеста его чистит.
    // The wizard survives account changes. Isolate both drafts and late results
    // even when the new owner resumes the very same step.
    const draftSession = useRef({ storageKey, drafts: new Map<string, string>() });
    if (draftSession.current.storageKey !== storageKey) {
        draftSession.current = { storageKey, drafts: new Map<string, string>() };
    }
    const answerDrafts = draftSession.current.drafts;
    // The marker is claimed before React batches the progress render. The
    // account-scoped storage key and reset epoch invalidate old callbacks.
    const serverAnswerScope = useRef({ storageKey, progressResetEpoch, steps: new Set<string>() });
    if (serverAnswerScope.current.storageKey !== storageKey || serverAnswerScope.current.progressResetEpoch !== progressResetEpoch) {
        serverAnswerScope.current = { storageKey, progressResetEpoch, steps: new Set<string>() };
    }
    const serverAnswerRun = serverAnswerScope.current;

    // #3720: переход между точками на одном экземпляре карточки уносит из DOM
    // нажатый контрол, и фокус падает в body. Возвращаем его на заголовок новой
    // точки, но только после перехода игрока: восстановление сессии, гидратация
    // и смена языка тоже меняют шаг, а фокус там трогать нельзя.
    const stepTitleRef = useRef<TextInstance>(null);
    const focusStepIdAfterNavRef = useRef<string | null>(null);
    // Точки, которые игрок покинул ссылкой «Пропустить шаг». Прыжок сюда не
    // пишет: неоткрытая точка остаётся доступной (#4170). Смена владельца того
    // же квеста прохождение продолжает; сброс — только когда хук заменяет снимок.
    const [postponedBySkipIds, setPostponedBySkipIds] = useState<ReadonlySet<string>>(EMPTY_POSTPONED);
    const [postponedEpoch, setPostponedEpoch] = useState(progressResetEpoch);
    if (postponedEpoch !== progressResetEpoch) {
        setPostponedEpoch(progressResetEpoch);
        setPostponedBySkipIds(EMPTY_POSTPONED);
    }
    const currentStepId = currentStep?.id;
    useEffect(() => {
        const requestedStepId = focusStepIdAfterNavRef.current;
        focusStepIdAfterNavRef.current = null;
        if (Platform.OS !== 'web' || !currentStepId || requestedStepId !== currentStepId) return;
        const id = requestAnimationFrame(() => {
            const title = stepTitleRef.current as unknown as HTMLElement | null;
            recoverWebFocus(title ? { focus: () => title.focus({ preventScroll: true }) } : null);
        });
        return () => cancelAnimationFrame(id);
    }, [currentStepId]);

    const goToStep = useCallback((index: number) => {
        if (!allSteps[index]) return;
        setResumedReportPoint(undefined);
        focusStepIdAfterNavRef.current = allSteps[index].id;
        setShowFinaleOnly(false);
        setCurrentIndex(index);
    }, [allSteps, setCurrentIndex]);

    const continueFromCurrentStep = useCallback(() => {
        // Индекс из этого рендера, не из ref: карточка зовёт ответ через 200 мс
        // анимации и за это время игрок может открыть другую точку.
        if (currentIndex >= allSteps.length - 1) {
            setShowFinaleOnly(true);
            return;
        }
        const index = currentIndex + 1;
        goToStep(index);
        // Ответ и «Пропустить шаг» идут на одну точку вперёд. Граница сдвигается
        // только если эта точка — следующая неоткрытая, поэтому пропуск после
        // прыжка не помечает промежуток отложенным (#4170).
        setUnlockedIndex((prev) => (index <= prev + 1 ? Math.max(prev, index) : prev));
    }, [allSteps.length, currentIndex, goToStep, setUnlockedIndex]);

    const taskFirst = questId === 'krakow-kids-dragon-keeper' && currentStep?.id === '1-lions';
    // The old first-step key may have been set automatically: only this
    // versioned key can restore an explicitly opened hint for the dragon quest.
    const currentHintKey = taskFirst ? '1-lions:explicit-hint-v1' : currentStep?.id;

    const handleCurrentStepAnswer = useCallback((answer: string, confirmedByServer?: true) => {
        if (draftSession.current.drafts !== answerDrafts || !currentStep || !answer.trim() || Array.from(answer).length > 512) return;
        setAnswers(prev => ({ ...prev, [currentStep.id]: answer }));
        setAttempts(prev => ({ ...prev, [currentStep.id]: 0 }));
        if (currentHintKey) setHints(prev => ({ ...prev, [currentHintKey]: false }));
        // Intro не точка маршрута: он уходил со `step_index: -1` и завышал
        // «пройдено точек на старт» ровно на один старт (#1498).
        if (currentRealIndex >= 0) {
            if (confirmedByServer && !guestMode && !answers[currentStep.id]
                && serverAnswerScope.current === serverAnswerRun && !serverAnswerRun.steps.has(currentStep.id)) {
                serverAnswerRun.steps.add(currentStep.id);
                trackAuthenticatedQuestServerAnswer(questId);
            }
            queueAnalyticsEvent('quest_point_done', {
                quest_id: questId,
                step_index: currentRealIndex,
            });
        }
        continueFromCurrentStep();
    }, [answerDrafts, answers, continueFromCurrentStep, currentHintKey, currentRealIndex, currentStep, guestMode, questId, serverAnswerRun, setAnswers, setAttempts, setHints]);

    // Мягкий старт (#2905): первая обязательная точка — вход в игру. 55 % стартовавших
    // уходили, не ответив ни разу: строгий отказ на первой же загадке читался как
    // «не для меня». Здесь подсказка открыта сразу, а отказ ведёт к «Открыть ответ и
    // идти дальше» — прогресс засчитывается с пометкой `revealed` в телеметрии.
    // Действует только там, где есть что открыть: у свободного ответа, шага-паузы
    // и шага без `answerDisplay` ни авто-подсказки, ни событий `quest_point_1_*`,
    // иначе воронка мягкого старта считала бы точки, где его не было.
    const softStartStepId = requiredSteps[0]?.id ?? null;
    const softStartActive = stepCardVisible && !!currentStep && currentStep.id === softStartStepId && !!currentStep.answerDisplay && !answers[currentStep.id];
    const softStartHintUntouched = !taskFirst && softStartActive && !!currentStep?.hint && hints[currentStep.id] === undefined;
    useEffect(() => {
        if (!softStartHintUntouched || !currentStep) return;
        const stepId = currentStep.id;
        // Апдейтер остаётся чистым (StrictMode зовёт его дважды) — событие снаружи.
        setHints(prev => (prev[stepId] === undefined ? { ...prev, [stepId]: true } : prev));
        queueAnalyticsEvent('quest_point_1_hint_open', { quest_id: questId, step_index: currentRealIndex, auto: true });
    }, [currentRealIndex, currentStep, questId, setHints, softStartHintUntouched]);

    const handleCurrentStepWrongAttempt = useCallback(() => {
        if (!currentStep) return;
        setAttempts(prev => ({ ...prev, [currentStep.id]: (prev[currentStep.id] || 0) + 1 }));
    }, [currentStep, setAttempts]);

    const toggleCurrentStepHint = useCallback(() => {
        if (!currentStep) return;
        if (!currentHintKey) return;
        // Событие шлём только на раскрытие и снаружи апдейтера: он обязан
        // остаться чистым (StrictMode вызывает его дважды).
        if (!hints[currentHintKey]) {
            trackHintOpened({ attemptNo: attempts[currentStep.id] || 0 });
            if (softStartActive) queueAnalyticsEvent('quest_point_1_hint_open', { quest_id: questId, step_index: currentRealIndex, auto: false });
        }
        setHints(prev => ({ ...prev, [currentHintKey]: !prev[currentHintKey] }));
    }, [attempts, currentHintKey, currentRealIndex, currentStep, hints, questId, setHints, softStartActive, trackHintOpened]);

    // «Открыть ответ и идти дальше» (#2905): ответ показывается тостом, точка
    // засчитывается как пройденная (`quest_point_done` уходит из обработчика
    // ответа), а в воронке остаётся пометка `quest_point_1_revealed`.
    const revealCurrentStepAnswer = useCallback(() => {
        if (!currentStep?.answerDisplay) return;
        queueAnalyticsEvent('quest_point_1_revealed', {
            quest_id: questId,
            step_index: currentRealIndex,
            attempt_no: attempts[currentStep.id] || 0,
        });
        notifyQuest(i18nT('quests:components.quests.QuestWizard.answerRevealed', { value1: currentStep.answerDisplay }));
        handleCurrentStepAnswer(currentStep.answerDisplay);
    }, [attempts, currentRealIndex, currentStep, handleCurrentStepAnswer, questId]);

    const toggleMap = useCallback(() => {
        setShowMap(prev => !prev);
    }, [setShowMap]);

    // Координаты точек уже в бандле: расстояние до следующей игрок видит до выхода.
    const routePoints = useMemo(
        () => steps.map((step) => ({ id: step.id, lat: step.lat, lng: step.lng })),
        [steps],
    );
    const medianLegMeters = useMemo(() => questMedianLegMeters(routePoints), [routePoints]);
    const farStepModel = useMemo(
        () => (geometryRequest.enabled
            ? buildQuestFarStepModel({
                points: routePoints,
                answers,
                currentIndex: currentRealIndex,
                medianMeters: medianLegMeters,
                mode: geometryRequest.routeMode,
            })
            : { approach: null, currentIsFar: false, canFinishHere: false, nextLeg: null }),
        [answers, currentRealIndex, geometryRequest.enabled, geometryRequest.routeMode, medianLegMeters, routePoints],
    );

    const finishQuestHere = useCallback(() => {
        queueAnalyticsEvent('quest_finish_early', {
            quest_id: questId,
            step_index: currentRealIndex,
            passed_count: completedSteps.length,
            steps_count: requiredCount,
        });
        finishEarly();
        setShowFinaleOnly(true);
    }, [completedSteps.length, currentRealIndex, finishEarly, questId, requiredCount]);

    const skipStep = useCallback(() => {
        const hasNext = currentIndex < allSteps.length - 1;
        const leavingId = currentStep?.id;
        if (leavingId && leavingId !== 'intro') {
            setPostponedBySkipIds((prev) => {
                if (prev.has(leavingId)) return prev;
                const next = new Set(prev);
                next.add(leavingId);
                return next;
            });
        }
        continueFromCurrentStep();
        // Отличаем от официального пропуска (#1633): эта ссылка точку с гейта
        // финала НЕ снимает, и обещание «пропущен» вводило игрока в заблуждение
        // — он проходил маршрут и не получал финала, не понимая почему.
        if (hasNext) notifyQuest(i18nT('quests:components.quests.QuestWizard.stepPostponed'));
    }, [allSteps.length, continueFromCurrentStep, currentIndex, currentStep?.id]);

    // Пропуск далёкой точки — не то же самое, что «пропустить шаг» ссылкой:
    // точка снимается с гейта финала, иначе далёкая точка в середине маршрута
    // закрывала бы финал навсегда вопреки обещанию на карточке.
    const skipFarStep = useCallback(() => {
        if (!currentStep) return;
        markStepSkipped(currentStep.id);
        skipStep();
    }, [currentStep, markStepSkipped, skipStep]);

    // Игрок принял приглашение уйти со сломанного шага (#1430). Обещание
    // «идти дальше» должно быть честным: шаг снимается с гейта финала тем же
    // механизмом, что и далёкая точка, иначе застрявший игрок дошёл бы маршрут
    // до конца и всё равно не получил бы прохождение.
    const skipStuckStep = useCallback(() => {
        if (!currentStep) return;
        // Шаг снимается с гейта всегда — приглашение обещает «идти дальше», и
        // на первом шаге маршрута это обещание должно работать так же, как в
        // середине. От дешёвого «прохождения» защищает не это место, а политика
        // зачёта (#1443): пропуск больше трети маршрута оставляет игрока с
        // частичным финалом, без значка и «первопроходца».
        queueAnalyticsEvent('quest_skip_stuck_step', {
            quest_id: questId,
            step_index: currentRealIndex,
            attempts: attempts[currentStep.id] ?? 0,
        });
        markStepSkipped(currentStep.id);
        skipStep();
    }, [attempts, currentRealIndex, currentStep, markStepSkipped, questId, skipStep]);

    // Отложенные точки: явный «Пропустить шаг» или непрерывный проход мимо.
    // Прыжок frontier не двигает, поэтому неоткрытая точка долгом не становится (#4170).
    const postponedStepIds = useMemo(() => {
        if (!pendingSteps.length) return EMPTY_POSTPONED;
        const pendingIds = new Set(pendingSteps.map((step) => step.id));
        const postponed = new Set<string>();
        allSteps.forEach((step, index) => {
            if (!pendingIds.has(step.id)) return;
            if (postponedBySkipIds.has(step.id) || index < unlockedIndex) postponed.add(step.id);
        });
        return postponed;
    }, [allSteps, pendingSteps, postponedBySkipIds, unlockedIndex]);

    // Долг на последней точке — только реально отложенные, не все неоткрытые.
    // Текущую точку не зовём «вернитесь»: она перед глазами.
    const pendingBehind = useMemo(() => {
        if (!postponedStepIds.size) return EMPTY_PENDING;
        return allSteps
            .map((step, index) => ({ id: step.id, title: step.title || step.location || '', index }))
            .filter(({ id, index }) => index !== currentIndex && postponedStepIds.has(id));
    }, [allSteps, currentIndex, postponedStepIds]);

    // Тупик, ради которого блок и существует: игрок стоит на последней точке
    // маршрута, впереди ничего нет, а гейт держат точки за спиной. До #1633 у
    // него в этом месте не было ни объяснения, ни выхода на финал.
    const isLastStep = currentIndex >= allSteps.length - 1;

    const showFinale = useCallback(() => {
        setShowFinaleOnly(true);
    }, []);

    const resetQuest = useCallback(async () => {
        const ok = await confirmQuestAsync(i18nT('quests:components.quests.QuestWizard.sbrosit_progress_ffa455c0'), i18nT('quests:components.quests.QuestWizard.vse_vashi_otvety_budut_udaleny_103ee6ff'));
        if (!ok) return;
        try {
            await clearQuestUpgradeDrafts(storageKey);
            const { serverDeletionPending } = await resetProgress();
            // Паузы между попытками (#1428) живут вне снапшота прогресса,
            // поэтому сбрасываются отдельно — иначе переигровка в той же вкладке
            // начиналась бы с унаследованной ступени лестницы.
            clearQuestCooldowns(questNumericId);
            answerDrafts.clear();
            setPostponedBySkipIds(EMPTY_POSTPONED);
            // Переигровка — новое прохождение и новая воронка: почему именно
            // так, объяснено в `useQuestWizardAnalytics` (#1498).
            resetFunnelSession();
            setShowFinaleOnly(false);
            // Без сети строка на сервере удалится позже — тост об этом говорит (#2043).
            const deletionPending = await serverDeletionPending;
            notifyQuest(deletionPending
                ? i18nT('quests:components.quests.QuestWizard.progressClearedServerPending')
                : i18nT('quests:components.quests.QuestWizard.progress_ochischen_54659954'));
        } catch (e) {
            console.error('Error resetting progress:', e);
            notifyQuest(i18nT('quests:questUpgrade.draftSaveFailed'));
        }
    }, [answerDrafts, questNumericId, resetFunnelSession, resetProgress, storageKey]);

    // Индекс последней РЕАЛЬНО отвеченной точки. `unlockedIndex` для этого не
    // годится: он указывает на следующую (ещё не отвеченную) точку, и «вернуться
    // к пройденным» открывало гостю новую точку вместо старых.
    const lastAnsweredIndex = useMemo(() => {
        for (let i = allSteps.length - 1; i >= 0; i -= 1) {
            const step = allSteps[i];
            if (step && answers[step.id]) return i;
        }
        return 0;
    }, [allSteps, answers]);

    const handleGuestGateDismiss = useCallback(() => {
        // Возвращаем игрока к последней пройденной точке — пройденное доступно.
        setCurrentIndex(lastAnsweredIndex);
    }, [lastAnsweredIndex, setCurrentIndex]);

    useEffect(() => {
        if (questFinished) { setShowFinaleOnly(true); setUnlockedIndex(allSteps.length - 1); }
    }, [questFinished, allSteps.length, setUnlockedIndex]);

    // Report restoration is only a navigation intent; it never submits a report.
    useEffect(() => {
        if (!reportResumeEnabled || Platform.OS !== 'web' || typeof window === 'undefined') return;
        const point = takeQuestPointReport(window, !guestMode);
        if (point) setResumedReportPoint(point);
    }, [reportResumeEnabled, guestMode, questId]);

    useEffect(() => {
        if (!reportResumeEnabled || !resumedReportPoint) return;
        const index = allSteps.findIndex((step) => step.id !== 'intro' && step.numericId === resumedReportPoint);
        if (index < 0) return;
        if (currentIndex !== index) {
            // The confirmation focuses its own Send button on successful login.
            if (guestMode) focusStepIdAfterNavRef.current = allSteps[index].id;
            setCurrentIndex(index);
        }
        setShowFinaleOnly(false);
    }, [allSteps, currentIndex, guestMode, reportResumeEnabled, resumedReportPoint, setCurrentIndex]);

    const {
        frameW,
        videoOk,
        setVideoOk,
        videoUri,
        posterUri,
        youtubeEmbedUri,
        handleVideoError,
        handleVideoRetry,
    } = useQuestFinaleMedia({
        finaleVideo: finale.video,
        finalePoster: finale.poster,
        coverUrl,
        screenW,
        screenH,
        onFinaleVideoRetry,
    });

    const [printOptionsOpen, setPrintOptionsOpen] = useState(false);
    const handlePrintDownload = useCallback(() => setPrintOptionsOpen(true), []);
    const printSelectedFormat = useCallback((format: QuestPrintFormat) => {
        setPrintOptionsOpen(false);
        const questUrl = printQuestUrl ?? publicQuestUrl;
        generatePrintableQuest({ title, steps, intro, coverUrl, questUrl, finaleText: finale?.text, closeLoop: closeLoopRoute, countryCode: city?.countryCode, format })
            .then((result) => {
                if (result === 'unavailable') notifyQuest(i18nT('common:print.unavailable'));
            })
            .catch(() => notifyQuest(i18nT('common:print.unavailable')));
    }, [coverUrl, intro, steps, title, finale?.text, closeLoopRoute, city?.countryCode, printQuestUrl, publicQuestUrl]);

    const offlineMapPointsCount = useMemo(() => getQuestOfflineMapPoints(steps).length, [steps]);

    const handleOfflineMapDownload = useCallback(() => {
        if (!routeMode) {
            notifyQuest(i18nT('quests:components.quests.QuestFullMap.zagruzka_karty_a7d37b43'));
            return;
        }
        if (routeMode === 'points') {
            void (async () => {
                try {
                    const exported = await exportQuestOfflineMap({
                        title,
                        steps,
                        pointsOnly: true,
                        routeTrack: walkTailTrack.length >= 2 ? walkTailTrack : undefined,
                        routeSource: walkTailTrack.length >= 2 ? 'routed' : undefined,
                    });
                    notifyQuest(
                        exported
                            ? i18nT('quests:components.quests.QuestWizard.pointsGpxReady')
                            : i18nT('quests:components.quests.QuestWizard.v_kveste_net_tochek_dlya_karty_e2d9a5ea'),
                    );
                } catch {
                    notifyQuest(i18nT('quests:components.quests.QuestWizard.ne_udalos_podgotovit_realnyy_marshrut_dlya_o_76e048c3'));
                }
            })();
            return;
        }
        void (async () => {
            try {
                const exported = await exportQuestOfflineMap({ title, steps, closeLoop: closeLoopRoute, routeMode });
                notifyQuest(
                    exported
                        ? routeMode === 'bike'
                          ? i18nT('quests:components.quests.QuestWizard.bikeGpxReady')
                          : i18nT('quests:components.quests.QuestWizard.gpx_s_peshim_marshrutom_kvesta_gotov_dd0919a1')
                        : offlineMapPointsCount >= 2
                          ? routeMode === 'bike'
                            ? i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeBuildFailed')
                            : i18nT('quests:components.quests.QuestWizard.ne_udalos_postroit_realnyy_peshiy_marshrut_d_a06b2056')
                          : i18nT('quests:components.quests.QuestWizard.v_kveste_net_tochek_dlya_karty_e2d9a5ea'),
                );
            } catch {
                notifyQuest(i18nT('quests:components.quests.QuestWizard.ne_udalos_podgotovit_realnyy_marshrut_dlya_o_76e048c3'));
            }
        })();
    }, [offlineMapPointsCount, steps, title, closeLoopRoute, routeMode, walkTailTrack]);

    const handleOfflineMapOpenInApp = useCallback(() => {
        if (!routeMode) {
            notifyQuest(i18nT('quests:components.quests.QuestFullMap.zagruzka_karty_a7d37b43'));
            return;
        }
        if (routeMode === 'points') {
            void (async () => {
                try {
                    const opened = await openQuestOfflineMapInApp({
                        title,
                        steps,
                        pointsOnly: true,
                        routeTrack: walkTailTrack.length >= 2 ? walkTailTrack : undefined,
                        routeSource: walkTailTrack.length >= 2 ? 'routed' : undefined,
                    });
                    if (!opened) {
                        notifyQuest(i18nT('quests:components.quests.QuestWizard.v_kveste_net_tochek_dlya_karty_e2d9a5ea'));
                    }
                } catch {
                    notifyQuest(i18nT('quests:components.quests.QuestWizard.ne_udalos_otkryt_realnyy_marshrut_v_prilozhe_20204379'));
                }
            })();
            return;
        }
        void (async () => {
            try {
                const opened = await openQuestOfflineMapInApp({ title, steps, closeLoop: closeLoopRoute, routeMode });
                if (!opened) {
                    notifyQuest(
                        offlineMapPointsCount >= 2
                            ? routeMode === 'bike'
                              ? i18nT('quests:components.quests.QuestFullMap.routeStatus.bikeBuildFailed')
                              : i18nT('quests:components.quests.QuestWizard.ne_udalos_postroit_realnyy_peshiy_marshrut_d_1a2770b9')
                            : i18nT('quests:components.quests.QuestWizard.v_kveste_net_tochek_dlya_karty_e2d9a5ea'),
                    );
                }
            } catch {
                notifyQuest(i18nT('quests:components.quests.QuestWizard.ne_udalos_otkryt_realnyy_marshrut_v_prilozhe_20204379'));
            }
        })();
    }, [offlineMapPointsCount, steps, title, closeLoopRoute, routeMode, walkTailTrack]);

    // Скачать весь квест для офлайна: персистим сырой бандл в кэш и прогреваем
    // дисковый кэш фото (шаги + обложка + постер финала), чтобы квест открывался
    // без сети. Частичные фейлы фото не считаем провалом.
    const [offlineQuestState, setOfflineQuestState] = useState<'idle' | 'downloading' | 'done'>('idle');
    const { items: offlineItems } = useOfflineCatalog();
    const questSavedOffline = offlineItems.some(
        (item) => item.type === 'quest' && item.sourceId === String(questId ?? '') && item.pinned,
    );

    useEffect(() => {
        if (questSavedOffline) setOfflineQuestState('done');
    }, [questSavedOffline]);

    const offlineConfirmation = useRef<AbortController | null>(null);
    useEffect(() => {
        if (!isQuestScreenFocused) offlineConfirmation.current?.abort();
        return () => offlineConfirmation.current?.abort();
    }, [isQuestScreenFocused, questId]);

    const handleOfflineQuestDownload = useCallback(() => {
        if (offlineQuestState === 'downloading' || offlineConfirmation.current || !isQuestScreenFocused) return;
        void (async () => {
            setOfflineQuestState('downloading');
            try {
                if (Platform.OS === 'web') {
                    const controller = new AbortController();
                    offlineConfirmation.current = controller;
                    const confirmed = await confirmQuestAsync(
                        i18nT('quests:components.quests.QuestWizard.webOfflineTitle'),
                        i18nT('quests:components.quests.QuestWizard.webOfflineBeforeSave'),
                        controller.signal,
                    ).finally(() => {
                        if (offlineConfirmation.current === controller) offlineConfirmation.current = null;
                    });
                    if (!confirmed || controller.signal.aborted) {
                        setOfflineQuestState(questSavedOffline ? 'done' : 'idle');
                        return;
                    }
                }
                if (!questId) throw new Error('OFFLINE_QUEST_ID_MISSING');
                const bundle = await fetchQuestByQuestId(questId);
                const manifest = await saveQuestOffline(bundle, {
                    pinned: true,
                    includePhotos: true,
                    cityId,
                });
                if (!manifest) throw new Error('OFFLINE_QUEST_SAVE_FAILED');
                setOfflineQuestState('done');
                notifyQuest(
                    Platform.OS === 'web'
                        ? i18nT('quests:components.quests.QuestWizard.webOfflineSaved')
                        : manifest.assetCount > 0
                        ? i18nT('quests:components.quests.QuestWizard.kvest_sohranen_dlya_oflayna_foto_value1_valu_b0544e7a', { value1: manifest.assetCount, value2: manifest.assetCount })
                        : i18nT('quests:components.quests.QuestWizard.kvest_sohranen_dlya_oflayna_da201f00'),
                );
            } catch {
                setOfflineQuestState('idle');
                notifyQuest(i18nT('quests:components.quests.QuestWizard.ne_udalos_sohranit_kvest_dlya_oflayna_21108b88'));
            }
        })();
    }, [cityId, isQuestScreenFocused, offlineQuestState, questId, questSavedOffline]);

    // #2148: шапка экрана объявляется один раз; на телефоне её рисует строка
    // экрана, на desktop — панель визарда (декларация там не показывается).
    const introActive = isQuestIntroActive(allSteps, currentIndex, showFinaleOnly);
    const titleInContent = Platform.OS === 'web' && wizardModel.headerInScreenRow && stepCardVisible && introActive;
    const { fontScaleSheetOpen, closeFontScaleSheet, introSharing } = useQuestScreenHeader({
        title,
        titleInContent,
        publicQuestUrl: introActive ? publicQuestUrl : undefined,
        countModel: resolvedCountModel,
        meta: screenMeta,
        offlineQuestState,
        canPrint: isPrintAvailable(),
        offlineMapPointsCount,
        onOfflineQuestDownload: handleOfflineQuestDownload,
        onPrint: handlePrintDownload,
        onOfflineMapDownload: handleOfflineMapDownload,
        onOfflineMapOpenInApp: handleOfflineMapOpenInApp,
        onReset: resetQuest,
    });

    // Раскрытие об ИИ и метаданные маршрута — в футере стартовой карточки (#1480).
    // Гостевой гейт и финал стартовую карточку не показывают.
    const introTrustBar = useMemo(() => (
        <>
            <QuestPreparationChecklist key={questId ?? storageKey} tags={tags} />
            <QuestTrustBar
                countModel={resolvedCountModel}
                questTitle={title}
                questId={questId}
                cityId={cityId}
                questNumericId={questNumericId}
            />
            <QuestAppOffer placement="quest_intro" />
        </>
    ), [cityId, questId, questNumericId, resolvedCountModel, title, storageKey, tags]);
    const webOfflineTabHint = Platform.OS === 'web' && introActive && offlineQuestState !== 'done' ? (
        <Text style={[styles.section, styles.legNote]} testID="quest-offline-web-tab-hint">
            {t('quests:components.quests.QuestWizard.webOfflineTabHint')}
        </Text>
    ) : null;
    // The reopen advice belongs to the intro card on every width: on desktop a
    // separate row above the columns read as a stray caption over the whole page.
    // Outside the intro card (guest gate) it keeps the standalone row.
    const showHintInIntroCard = stepCardVisible && currentStep?.id === 'intro';
    const mainContent = (
        <View key="quest-main-content" ref={headerPlacement.mainContentRef} collapsable={false} testID="quest-main-content-anchor">
          <QuestExcursionsColumns
            colors={colors}
            styles={styles}
            city={city}
            title={title}
            enabled={!showFinaleOnly && Boolean(currentStep)}
            introActive={stepCardVisible && introActive}
          >
            {/* Левая колонка: шаги + карта + финал */}
            <View>
                {!showHintInIntroCard && webOfflineTabHint}
                {Platform.OS === 'web' && offlineQuestState === 'done' && (
                    <Text style={[styles.section, styles.legNote]} testID="quest-offline-web-saved-details">
                        {t('quests:components.quests.QuestWizard.webOfflineBeforeSave')}
                    </Text>
                )}
                {/* Гостевой мягкий гейт после лимита бесплатных точек */}
                {guestGateActive && (
                    <QuestGuestGate
                        passedCount={guestAnsweredCount}
                        onLogin={() => onGuestLogin?.()}
                        onRegister={() => onGuestRegister?.()}
                        onDismiss={handleGuestGateDismiss}
                        testID="quest-guest-gate"
                    />
                )}

                {/* Шаги/карты — скрываем, если показываем только финал или активен гостевой гейт */}
                {stepCardVisible && currentStep && (
                    <View style={useWideInlineLayout ? styles.desktopRow : undefined}>
                        <View style={useWideInlineLayout ? styles.desktopMain : undefined}>
                            <QuestStepCard
                                key={storageKey}
                                colors={colors}
                                styles={styles}
                                step={currentStep}
                                index={currentIndex}
                                attempts={attempts[currentStep.id] || 0}
                                hintVisible={!!currentHintKey && hints[currentHintKey] === true}
                                taskFirst={taskFirst}
                                savedAnswer={completionRejected ? undefined : answers[currentStep.id]}
                                continueLabel={currentIndex >= allSteps.length - 1
                                    ? t('quests:components.quests.questWizardStepCard.continueToFinale')
                                    : t('quests:components.quests.questWizardStepCard.continueToNextStep')}
                                onContinue={continueFromCurrentStep}
                                onSubmit={handleCurrentStepAnswer}
                                onWrongAttempt={handleCurrentStepWrongAttempt}
                                onToggleHint={toggleCurrentStepHint}
                                onSkip={skipStep}
                                onSkipFarStep={skipFarStep}
                                onSkipStuckStep={skipStuckStep}
                                softStart={softStartActive}
                                showNotThereYet={currentStep.id === softStartStepId && !steps.some((step) => answers[step.id])}
                                onRevealAnswer={softStartActive ? revealCurrentStepAnswer : undefined}
                                approachLeg={farStepModel.approach}
                                nextLeg={farStepModel.nextLeg}
                                isFarStep={farStepModel.currentIsFar}
                                canFinishHere={farStepModel.canFinishHere}
                                onFinishHere={finishQuestHere}
                                pendingBehind={isLastStep ? pendingBehind : EMPTY_PENDING}
                                onGoToStep={goToStep}
                                resumePointReport={!guestMode && resumedReportPoint === currentStep.numericId && resumedReportPoint != null}
                                onCancelPointReport={() => setResumedReportPoint(undefined)}
                                showMap={showMap}
                                onToggleMap={toggleMap}
                                showLocationControls={!useWideInlineLayout}
                                questNumericId={questNumericId}
                                onAnswerAttempt={trackAnswerSubmitted}
                                onAnswerFocus={handleAnswerFocus}
                                onAnswerBlur={handleAnswerBlur}
                                onAnswerFeedback={handleAnswerFeedback}
                                answerDrafts={answerDrafts}
                                upgradeDraftScope={storageKey}
                                upgradeQuestId={questId}
                                titleFocusRef={stepTitleRef}
                                introTitle={titleInContent ? title : undefined}
                                introCoverSlot={coverUrl ? (
                                    <QuestIntroCover key={coverUrl} src={coverUrl} style={styles.introCover}
                                        height={isMobile ? QUEST_INTRO_COVER_HEIGHT.mobile : undefined} />
                                ) : undefined}
                                introSummarySlot={Platform.OS === 'web' ? (
                                    <QuestIntroSummary durationMin={durationMin} difficulty={difficulty} metaLoading={summaryMetaLoading} routeLoading={!routeMode} routeComplete={completeRoute} route={sharedRoute} pointsCount={resolvedCountModel.total} tags={tags} ticketRequired={isTicketRequiredQuest(tags)} distanceMode={routeMode === 'points' ? (hasRoutedWalk ? 'split' : 'points') : 'routed'} walkMeters={walkTailMeters} />
                                ) : <QuestIntroAge tags={tags} />}
                                introOfflineHintSlot={showHintInIntroCard ? webOfflineTabHint : undefined}
                                onPrintIntro={showIntroPrint && Platform.OS === 'web' && isPrintAvailable() ? handlePrintDownload : undefined}
                                guestFreeSteps={Platform.OS === 'web' && guestMode ? guestFreeSteps : undefined}
                                introSlot={introTrustBar}
                                introGamesSlot={questSlotPlacement({ stepId: currentStep.id, finaleShown: showFinaleOnly, questCompleted }) === 'quest_page' ? (
                                    <QuestGamesSlot questId={questId} placement="quest_page" />
                                ) : undefined}
                                introStoryLinkSlot={Platform.OS === 'web' && currentStep.id === 'intro' && (questId === 'brest-lantern' || questId === 'hel-fishermen') ? (
                                    <QuestIntroRelatedLink questId={questId} />
                                ) : undefined}
                            />
                        </View>

                        {!!steps.length && (
                            <QuestDesktopMapPanel
                                colors={colors}
                                styles={styles}
                                currentStep={currentStep}
                                steps={steps}
                                compactDesktopLayout={compactDesktopLayout}
                                useWideInlineLayout={useWideInlineLayout}
                                deferMapUntilVisible={Platform.OS === 'web' && isMobile && currentStep.id === 'intro'}
                                desktopNavExpanded={desktopNavExpanded}
                                setDesktopNavExpanded={setDesktopNavExpanded}
                                showMap={showMap}
                                toggleMap={toggleMap}
                                openCurrentStepInMap={openCurrentStepInMap}
                                copyCurrentStepCoords={copyCurrentStepCoords}
                                activeStepIndex={currentIndex > 0 ? currentIndex - 1 : undefined}
                                closeLoopRoute={closeLoopRoute}
                                routeMode={routeMode}
                                walkTailTrack={walkTailTrack}
                                walkTailMeters={walkTailMeters}
                                sharedRoute={Platform.OS === 'web' && completeRoute && routeMode !== 'points' ? sharedRoute : undefined}
                            />
                        )}
                    </View>
                )}

                {/* Native retains its existing inline provider; web uses the shared columns. */}
                {Platform.OS !== 'web' && !showFinaleOnly && currentStep && city && (
                    <QuestExcursionsInline
                        colors={colors}
                        styles={styles}
                        city={city}
                        title={title}
                    />
                )}

                {/* Путешествия по этому городу — обратная перелинковка квест → travel */}
                {!showFinaleOnly && relatedTravelsSlot}

                {/* Email-захват под контентом квеста (INV2-06) */}
                {!showFinaleOnly && subscribeSlot}

                {/* Финал — доступен всегда; видео — когда всё пройдено */}
                {showFinaleOnly && (
                    <QuestFinalePanel
                        colors={colors}
                        styles={styles}
                        finale={finale}
                        questFinished={questFinished}
                        questCompleted={questCompleted}
                        completionState={completionEligible && !questCompleted ? (completionRejected ? 'rejected' : 'pending') : undefined}
                        onRetryCompletion={guestMode ? undefined : retryCompletion}
                        stepsMissingForCompletion={stepsMissingForCompletion}
                        finishedEarly={finishedEarly}
                        completionFinishedAt={completionFinishedAt}
                        completedCount={completedSteps.length}
                        stepsCount={requiredCount}
                        frameW={frameW}
                        youtubeEmbedUri={youtubeEmbedUri}
                        videoOk={videoOk}
                        videoUri={videoUri}
                        posterUri={posterUri}
                        handleVideoError={handleVideoError}
                        handleVideoRetry={handleVideoRetry}
                        setVideoOk={setVideoOk}
                        onContinue={() => setShowFinaleOnly(false)}
                        guestGate={(guestReachedLimit && !questFinished) || (guestMode && completionEligible) ? (
                            <QuestGuestGate
                                passedCount={guestAnsweredCount}
                                onLogin={() => onGuestLogin?.()}
                                onRegister={() => onGuestRegister?.()}
                                onDismiss={() => { setShowFinaleOnly(false); handleGuestGateDismiss(); }}
                                embedded
                                testID="quest-finale-guest-gate"
                            />
                        ) : undefined}
                        questId={questId}
                        questNumericId={questNumericId}
                        questTitle={title}
                        cityId={cityId}
                        cityName={city?.name}
                        cityLat={city?.lat}
                        cityLng={city?.lng}
                        headerInContentFlow={headerPlacement.headerInContentFlow}
                    />
                )}
                {showFinaleOnly && <QuestAppOffer placement="quest_finale" />}
            </View>

          </QuestExcursionsColumns>
        </View>
    );

    const questHeader = (
        <QuestHeaderPanel
            colors={colors}
            styles={styles}
            title={title}
            progress={progress}
            completedCount={displayCompleted}
            stepsCount={displayTotal}
            countModel={resolvedCountModel}
            allSteps={allSteps}
            answers={answers}
            postponedStepIds={postponedStepIds}
            currentIndex={currentIndex}
            showFinaleOnly={showFinaleOnly}
            goToStep={goToStep}
            onShowFinale={showFinale}
            headerInScreenRow={wizardModel.headerInScreenRow}
            headerInContentFlow={headerPlacement.headerInContentFlow}
            onRouteSheetChange={headerPlacement.onRouteSheetChange}
            routeTriggerRef={headerPlacement.routeTriggerRef}
            screenW={screenW}
            compactNav={headerPlacement.compactNav}
            onReset={resetQuest}
            onPrintDownload={handlePrintDownload}
            onOfflineMapDownload={handleOfflineMapDownload}
            onOfflineMapOpenInApp={handleOfflineMapOpenInApp}
            offlineMapPointsCount={offlineMapPointsCount}
            onOfflineQuestDownload={handleOfflineQuestDownload}
            offlineQuestState={offlineQuestState}
            introShareAction={introSharing.action}
            ratingSlot={ratingSlot}
            completionSlot={completionSlot}
            contentLocaleSlot={contentLocaleSlot}
            statusSlot={statusSlot}
        />
    );

    // Keep an open route panel until the placement guard can hand it to the
    // sidebar. In the reverse direction compact web must immediately fit the
    // viewport and let the live screen row own identity/actions; the reading
    // host below remains mounted in either composition.
    const showDesktopSidebar = compactDesktopLayout && headerPlacement.compactDesktopLayout;

    // #2473: язык текста квеста для разметки цитат-вывесок — тот же, что у печатной версии.
    const contentLanguageLocale = questContentLocale(intro, steps);

    return (
        <QuestContentLanguageProvider contentLocale={contentLanguageLocale} countryCode={city?.countryCode}>
            <GestureHandlerRootView style={{ flex: 1 }}>
                <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                        <View style={showDesktopSidebar ? styles.compactShell : styles.container}>
                            {showDesktopSidebar ? (
                                <QuestCompactSidebar
                                    colors={colors}
                                    styles={styles}
                                    title={title}
                                    progress={progress}
                                    completedCount={displayCompleted}
                                    stepsCount={displayTotal}
                                    countModel={resolvedCountModel}
                                    allSteps={allSteps}
                                    answers={answers}
                                    postponedStepIds={postponedStepIds}
                                    currentIndex={currentIndex}
                                    showFinaleOnly={showFinaleOnly}
                                    goToStep={goToStep}
                                    onShowFinale={showFinale}
                                    city={city}
                                    onReset={resetQuest}
                                    onPrintDownload={handlePrintDownload}
                                    onOfflineMapDownload={handleOfflineMapDownload}
                                    onOfflineMapOpenInApp={handleOfflineMapOpenInApp}
                                    offlineMapPointsCount={offlineMapPointsCount}
                                    onOfflineQuestDownload={handleOfflineQuestDownload}
                                    offlineQuestState={offlineQuestState}
                                    introShareAction={introSharing.action}
                                    ratingSlot={ratingSlot}
                                    completionSlot={completionSlot}
                                    showExcursions={false}
                                    routeTriggerRef={headerPlacement.routeTriggerRef}
                                />
                            ) : !headerPlacement.headerInContentFlow ? questHeader : null}

                            <ScrollView
                                key="quest-reading-scroll"
                                ref={contentScrollRef}
                                style={[
                                    styles.content,
                                    showDesktopSidebar ? styles.compactMainContent : headerPlacement.headerInContentFlow && styles.contentWithFlowHeader,
                                ]}
                                showsVerticalScrollIndicator={false}
                                keyboardShouldPersistTaps="handled"
                                onTouchStart={headerPlacement.onTouchBegin}
                                onTouchEnd={headerPlacement.onTouchEnd}
                                onTouchCancel={headerPlacement.onTouchEnd}
                                onScrollBeginDrag={beginReadingScroll}
                                onScrollEndDrag={headerPlacement.onScrollEnd}
                                onMomentumScrollBegin={headerPlacement.onScrollBegin}
                                onMomentumScrollEnd={headerPlacement.onScrollEnd}
                                onScroll={handleReadingScroll}
                                scrollEventThrottle={16}
                                contentContainerStyle={{ paddingBottom: Platform.OS === 'web' ? asBottomDimension(webReadingBottomPadding) : SPACING.xl + 96 + keyboardInset }}
                            >
                                {!showDesktopSidebar && headerPlacement.headerInContentFlow ? questHeader : null}
                                {mainContent}
                                <View style={{ height: SPACING.xl }} />
                            </ScrollView>
                        </View>
                    </KeyboardAvoidingView>
                </SafeAreaView>
                {printOptionsOpen && <QuestPrintOptionsSheet onClose={() => setPrintOptionsOpen(false)} onPrint={printSelectedFormat} />}
                <QuestFontScaleSheet visible={fontScaleSheetOpen} onClose={closeFontScaleSheet} />
                {introSharing.manualUrl && (
                    <QuestManualLinkSheet url={introSharing.manualUrl} onClose={introSharing.closeManualLink} />
                )}
            </GestureHandlerRootView>
        </QuestContentLanguageProvider>
    );
}


export default QuestWizard;
