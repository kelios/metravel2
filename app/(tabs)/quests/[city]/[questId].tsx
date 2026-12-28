import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useIsFocused } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { ReadyBookRelatedLink } from '@/components/books/ReadyBookRelatedLink';

import { QuestWizard as QuestWizardDirect } from '@/components/quests/QuestWizard';
import QuestConsentGate from '@/components/quests/QuestConsentGate';
import TravelsForQuestSection from '@/components/quests/TravelsForQuestSection';
import AiSimilarSection from '@/components/aiPicks/AiSimilarSection';
import QuestCompletionBadge from '@/components/quests/QuestCompletionBadge';
import QuestProgressPendingNotice, { useQuestProgressPending } from '@/components/quests/QuestProgressPendingNotice';
import QuestContentLocaleNotice, { useQuestForeignContentLocale } from '@/components/quests/QuestContentLocaleNotice';
import QuestReviewsModal from '@/components/quests/QuestReviewsModal';
import {
  QuestReviewDraftReopen,
  QuestReviewInviteButton,
  QuestReviewInviteModal,
  QuestReviewPhotoStatus,
  useQuestReviewInvite,
} from '@/components/quests/QuestReviewInvite';
import EmailSubscriptionForm from '@/components/common/EmailSubscriptionForm';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { useAuth } from '@/context/AuthContext';
import { useQuestBundle, useQuestExistence, useQuestProgressSync } from '@/hooks/useQuestsApi';
import {
  QUEST_PRINT_PARAM,
  isQuestPrintRequested,
  useQuestPrintLanding,
} from '@/components/quests/hooks/useQuestPrintLanding';
import { useQuestRatingMeta } from '@/hooks/useQuestRatingMeta';
import { useQuestServing } from '@/hooks/useQuestServing';
import { usePublishQuestVersionNavigation } from '@/hooks/useQuestVersionNavigation';
import QuestLocaleUnavailable from '@/components/quests/QuestLocaleUnavailable';
import { buildPrintableQuestPublicUrl } from '@/utils/questPrintRequest';
import { parseQuestPrintFormat, QUEST_PRINT_AUDIENCE_PARAM, QUEST_PRINT_NAVIGATION_PARAM, QUEST_PRINT_TEXT_PARAM } from '@/utils/questPrintOptions';
import { buildQuestLocalePath, questServingAlternates, type QuestLocaleRoute, type QuestServingProjection } from '@/utils/questLocaleRouting';
import { useQuestCompletionMeta } from '@/hooks/useQuestCompletionMeta';
import { useThemedColors } from '@/hooks/useTheme';
import { useActionConsent } from '@/hooks/useActionConsent';
import { useGuestQuestFlow } from '@/components/quests/useGuestQuestFlow';
import { CONSENT_TYPES } from '@/utils/actionConsent';
import { createQuestDetailStructuredData } from '@/utils/discoverySeo';
import type { QuestPublicStructuredData } from '@/components/quests/runtime/questPublicStructuredData';
import { normalizeQuestProgressSnapshot, snapshotFromServerProgress } from '@/utils/questProgressMerge';
import { buildQuestProgressStorageKey } from '@/utils/questProgressStorage';
import { hasQuestAccountPresentation, recordQuestAccountPresentation } from '@/utils/questAccountPresentation';
import { stringifyJsonLd } from '@/utils/jsonLd';
import { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH, normalizeOgImageUrl } from '@/utils/seo';
import { resolveQuestAddressState } from '@/utils/questAddressState';
import { trackQuestView } from '@/utils/questFunnelAnalytics';

import type { QuestWizardProps } from '@/components/quests/QuestWizard';
import type { QuestScreenMeta } from '@/components/quests/questScreenHeaderModel';
import { translate as i18nT } from '@/i18n'
import { formatRatingValue } from '@/utils/ratingHelpers';
import { hasPublicQuestRating } from '@/api/questRating';
import { startImport } from '@/utils/syncImport';
import { shellRouteMetadata } from '@/utils/seoRoutes/routeMetadata';
import { buildActiveQuestHref } from '@/utils/activeQuestResume';
import { useUnfinishedQuestProgress } from '@/hooks/useUnfinishedQuestProgress';
import { useRememberActiveQuestRoute } from '@/hooks/useRememberActiveQuestRoute';
import {
  createStyles,
  ErrorState,
  getQuestSeo,
  LoadingState,
  resolveBundleCountModel,
  upsertMetaContent,
  useQuestHeadSync,
  useWebLayoutEffect,
} from '@/components/quests/questByIdChrome';


// #2484: same handover as the quest screen in `app/[...missing].web.tsx` (#2465).
// Requested on first render, the wizard chunk suspended its boundary, and React
// held the reveal 300 ms after that fallback even when the quest data had long
// arrived. Started with this module, the chunk loads alongside the quest
// requests, and a wizard mounted after it is in renders without suspending.
type QuestWizardComponentType = React.ComponentType<QuestWizardProps>;
let loadedQuestWizard: QuestWizardComponentType | null = null;
const pickQuestWizard = (module: any): QuestWizardComponentType => module.QuestWizard || module.default;
const loadQuestWizard = () => {
  const [ready, pending] = startImport(import('@/components/quests/QuestWizard'));
  if (ready) loadedQuestWizard = pickQuestWizard(ready);
  return pending.then((module) => {
    loadedQuestWizard = pickQuestWizard(module);
    return { default: loadedQuestWizard };
  });
};
const QuestWizard = React.lazy<QuestWizardComponentType>(loadQuestWizard);
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  loadQuestWizard().catch(() => undefined);
}
// One component type for the life of a mount: switching lazy → loaded after a
// commit would remount the wizard and drop its state.
function QuestWizardWeb(props: QuestWizardProps) {
  const [Wizard] = useState<QuestWizardComponentType>(() => loadedQuestWizard ?? QuestWizard);
  return <Wizard {...props} />;
}
// #3227: общий экран «не найдено»; чанк грузится только на несуществующем адресе.
const QuestAddressNotFound = React.lazy(() => import('@/components/quests/QuestAddressNotFound'));
const QuestWizardComponent = Platform.OS === 'web' ? QuestWizardWeb : QuestWizardDirect;

const QUEST_STRUCTURED_DATA_ID = 'quest-structured-data';

const getRouteParam = (value: string | string[] | undefined): string => {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
};

// #1803: «серверной записи нет» — это НЕ «чтение ещё идёт». Ссылки стабильны,
// потому что уезжают в зависимости эффекта визарда.
// Чтение упало: сервер ничего не подтвердил. Пустой снапшот без поколения —
// визард доливает свою копию, когда сеть вернётся, но не стирает её.
const UNREAD_SERVER_PROGRESS = normalizeQuestProgressSnapshot(null);
// Сервер подтвердил, что строки нет. `serverId: null` разрешает визарду стереть
// копию прохождения, сброшенного на другом устройстве (#2033).
const NO_SERVER_PROGRESS = { ...UNREAD_SERVER_PROGRESS, serverId: null };


type QuestByIdScreenProps = {
  route?: QuestLocaleRoute;
  publicProjection?: QuestServingProjection;
  /** Graph of the published SSR document (#3321): the screen keeps it, so one TouristTrip spans hydration. */
  publicStructuredData?: QuestPublicStructuredData;
};

export default function QuestByIdScreen({ route, publicProjection, publicStructuredData }: QuestByIdScreenProps = {}) {
  const params = useLocalSearchParams<{
    city?: string | string[];
    questId?: string | string[];
    [QUEST_PRINT_PARAM]?: string | string[];
    [QUEST_PRINT_AUDIENCE_PARAM]?: string | string[];
    [QUEST_PRINT_NAVIGATION_PARAM]?: string | string[];
    [QUEST_PRINT_TEXT_PARAM]?: string | string[];
  }>();
  const cityId = route ? String(route.cityId) : getRouteParam(params.city);
  const questId = route?.questSlug ?? getRouteParam(params.questId);
  const isFocused = useIsFocused();
  const colors = useThemedColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { authReady, isAuthenticated, userId } = useAuth();
  // A prefix is a content identity: a gameplay fallback or an offline copy cannot
  // prove that this URL is a released translation. Resolve E before its query.
  const livePrefixServing = useQuestServing({
    cityId: route?.cityId,
    questSlug: questId,
    locale: route?.locale ?? 'ru',
    enabled: Platform.OS === 'web' && isFocused && Boolean(route && questId) && !publicProjection,
  });
  const prefixServing = publicProjection ? { projection: publicProjection, pending: false, offline: false, refetch: () => {} } : livePrefixServing;
  const prefixAvailable = !route || prefixServing.projection?.state === 'available';
  const offlinePrefix = Boolean(route && prefixServing.offline);
  const shouldLoadQuest = isFocused && Boolean(questId) && (prefixAvailable || offlinePrefix);
  const { bundle, loading: isQuestLoading, failure: bundleFailure, refetch, upgradeDraftStorageBase, authoritativeDenial } = useQuestBundle(
    shouldLoadQuest ? questId : undefined,
    route?.locale,
  );
  // Префикс без опубликованной версии: публикация не различает «перевода нет» и
  // «квеста нет» — это решает то же адресное чтение `by-quest-id` (#3227).
  const prefixExistence = useQuestExistence(
    isFocused && route && !offlinePrefix && !prefixServing.pending && !prefixAvailable ? questId : undefined,
    route?.locale,
  );
  const ruServing = useQuestServing({
    cityId: bundle?.city?.id,
    questSlug: questId,
    locale: 'ru',
    enabled: Platform.OS === 'web' && isFocused && Boolean(!route && bundle && questId) && !publicProjection,
    requireBootstrap: true,
  });
  const serving = publicProjection ? prefixServing : route ? prefixServing : ruServing;
  const prefixContentMismatch = Boolean(route && !offlinePrefix && bundle && bundle.contentLocale !== route.locale);
  const prefixIdentityMismatch = Boolean(route && !offlinePrefix && bundle
    && (bundle.questId !== questId || bundle.city?.id !== route.cityId));
  const prefixBundleUnavailable = Boolean(route && prefixAvailable && !isQuestLoading && !bundle);
  const prefixUnavailable = Boolean(route && (
    (!offlinePrefix && ((!serving.pending && !prefixAvailable) || prefixContentMismatch || prefixIdentityMismatch || prefixBundleUnavailable)) ||
    (offlinePrefix && !isQuestLoading && !bundle)
  ));
  const usableBundle = (prefixAvailable && !prefixContentMismatch && !prefixIdentityMismatch) || offlinePrefix ? bundle : null;
  usePublishQuestVersionNavigation(prefixUnavailable || offlinePrefix ? null : serving.projection, Platform.OS === 'web' && isFocused && Boolean(questId), route?.locale ?? 'ru');
  // Фокус экрана не равен сессии: `isFocused && isAuthenticated` на блюре
  // выглядело как логаут, и ответ за <2 с уходил в очередь вместо POST (#1973).
  const {
    progress: backendProgress,
    progressLoading,
    progressMissing,
    progressUpgradeRequired,
    saveProgress,
    resetProgress,
  } = useQuestProgressSync(
    shouldLoadQuest ? questId : undefined,
    isAuthenticated,
  );
  const guestFlow = useGuestQuestFlow({
    questId,
    cityId,
    isAuthenticated,
    enabled: shouldLoadQuest && !progressUpgradeRequired,
  });
  const { onProgressChange, onProgressReset } = useUnfinishedQuestProgress({
    bundle: usableBundle, questId, focused: isFocused, isAuthenticated, userId,
    onProgressChange: isAuthenticated ? saveProgress : guestFlow.persistGuestProgress,
    onProgressReset: isAuthenticated ? resetProgress : guestFlow.resetGuestProgress,
  });
  const [reviewsVisible, setReviewsVisible] = useState(false);
  const ratingMeta = useQuestRatingMeta(shouldLoadQuest ? questId : undefined, bundle?.id);
  const ratingSlot = useMemo(() => {
    if (ratingMeta.ratingCount === 0) return null;
    const avg = formatRatingValue(ratingMeta.ratingAvg ?? 0);
    const countLabel = i18nT('quests:app.tabs.quests.city.questId.reviewCount', { count: ratingMeta.ratingCount });
    // Ниже порога выборки (#1486) чип остаётся входом в читалку, но показывает
    // количество отзывов вместо усреднённой оценки: прятать чип целиком нельзя —
    // на детали это единственный вход к чужим отзывам.
    const showAggregate = hasPublicQuestRating(ratingMeta.ratingCount);
    return (
      <Pressable
        onPress={() => setReviewsVisible(true)}
        style={styles.metaChip}
        accessibilityRole="button"
        accessibilityLabel={
          showAggregate
            ? i18nT('quests:app.tabs.quests.city.questId.otzyvy_reyting_value1_iz_5_value2_9269c56a', { value1: avg, value2: countLabel })
            : countLabel
        }
        testID="quest-detail-rating"
      >
        <Feather
          name={showAggregate ? 'star' : 'message-circle'}
          size={14}
          color={showAggregate ? colors.warning : colors.textMuted}
        />
        <Text style={styles.metaChipText}>{showAggregate ? avg : ratingMeta.ratingCount}</Text>
      </Pressable>
    );
  }, [ratingMeta.ratingAvg, ratingMeta.ratingCount, styles.metaChip, styles.metaChipText, colors.warning, colors.textMuted]);

  // Шаг 1 воронки прохождения: карточка квеста открыта. Ждём загруженный бандл —
  // до него экран показывает скелетон, и засчитывать просмотр нечему. Реф держит
  // id уже засчитанного квеста: `useQuestBundle` перевыдаёт объект при рефетче и
  // на каждом возврате фокуса, и без этой отсечки один открытый экран давал бы
  // пачку входов в воронку. Переход на другой квест и возврат на этот — вход
  // новый, и он засчитывается.
  const viewTrackedRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!isFocused || !questId || !usableBundle) return;
    if (viewTrackedRef.current === questId) return;
    viewTrackedRef.current = questId;
    trackQuestView({ questId, cityId: cityId || undefined, source: 'quest_detail' });
  }, [usableBundle, cityId, isFocused, questId]);

  // Native: ОС выгружает приложение, пока человек идёт по внешней карте, — холодный
  // старт вернёт на этот квест, а не на главную (useResumeActiveQuest).
  useRememberActiveQuestRoute(
    route ? null : buildActiveQuestHref(cityId, questId),
    isFocused && Boolean(usableBundle),
  );

  const completionMeta = useQuestCompletionMeta(shouldLoadQuest ? questId : undefined, bundle?.id);
  // #1922 — прохождение, сделанное без сети, ждёт отправки: пометка живёт рядом
  // с бейджем «Пройден», иначе «ещё едет» неотличимо от «не засчитано».
  const progressPending = useQuestProgressPending(shouldLoadQuest ? questId : undefined);
  // #1795/#2148: вход в отзыв — один экземпляр на страницу. Его рисуют кнопка
  // рядом с бейджем (desktop) и пункт «⋯» строки экрана (телефон), окно — одно.
  const reviewInvite = useQuestReviewInvite({
    questId,
    questNumericId: bundle?.id,
    cityId: cityId || undefined,
    enabled: completionMeta.isCompletedByMe && Boolean(questId),
  });
  // #2198 — квест или его офлайн-копия на другом языке, чем интерфейс.
  const foreignContentLocale = useQuestForeignContentLocale(bundle?.contentLocale);
  const completionSlot = useMemo(() => {
    const showCompletion = completionMeta.isCompletedByMe || completionMeta.completionsCount > 0;
    if (!showCompletion && !progressPending && !foreignContentLocale) return null;
    return (
      <View style={styles.completionRow}>
        {showCompletion ? (
          <QuestCompletionBadge
            isCompleted={completionMeta.isCompletedByMe}
            completionsCount={completionMeta.completionsCount}
            variant="detail"
          />
        ) : null}
        <QuestProgressPendingNotice questId={questId} />
        <QuestContentLocaleNotice contentLocale={foreignContentLocale ?? undefined} />
        {/* #1795 — второй вход в отзыв: форма на финале ловила игрока ровно в
            тот момент, когда он уже уходит с телефона, поэтому отзывов не было
            вовсе. Кнопка живёт рядом с бейджем «Пройден» и открывает ту же форму. */}
        <QuestReviewInviteButton invite={reviewInvite} />
        <QuestReviewDraftReopen invite={reviewInvite} />
        <QuestReviewPhotoStatus invite={reviewInvite} />
      </View>
    );
  }, [
    completionMeta.isCompletedByMe,
    completionMeta.completionsCount,
    foreignContentLocale,
    progressPending,
    questId,
    reviewInvite,
    styles.completionRow,
  ]);

  // #2148: на телефоне сведения уходят в лист (i) и «⋯» строки экрана, а над
  // навигацией остаются только статусы, требующие внимания игрока.
  const openReviews = useCallback(() => setReviewsVisible(true), []);
  const screenMeta = useMemo<QuestScreenMeta>(
    () => ({
      isCompletedByMe: completionMeta.isCompletedByMe,
      completionsCount: completionMeta.completionsCount,
      rating: { count: ratingMeta.ratingCount, average: ratingMeta.ratingAvg ?? null },
      onOpenReviews: ratingMeta.ratingCount > 0 ? openReviews : undefined,
      onLeaveReview: reviewInvite.canInvite ? reviewInvite.open : undefined,
    }),
    [
      completionMeta.isCompletedByMe,
      completionMeta.completionsCount,
      openReviews,
      ratingMeta.ratingAvg,
      ratingMeta.ratingCount,
      reviewInvite.canInvite,
      reviewInvite.open,
    ],
  );
  const contentLocaleSlot = useMemo(() => foreignContentLocale
    ? <QuestContentLocaleNotice contentLocale={foreignContentLocale} compact />
    : null, [foreignContentLocale]);
  const statusSlot = useMemo(() => {
    if (!progressPending && !reviewInvite.photoStatus && !reviewInvite.canReopenDraft) return null;
    return (
      <>
        <QuestProgressPendingNotice questId={questId} compact />
        <QuestReviewDraftReopen invite={reviewInvite} />
        <QuestReviewPhotoStatus invite={reviewInvite} />
      </>
    );
  }, [progressPending, questId, reviewInvite]);

  // A reload of the account route already presented in this tab must not
  // paint a guest intro while identity is being restored (#2270). A *fresh*
  // quest must still allow guest Start during a slow proof (#1484). Remember
  // only the public route, never an owner, storage key or private progress.
  const presentationPath = route?.path ?? buildActiveQuestHref(cityId, questId);
  const verifiedPresentation = React.useRef<string | null>(null);
  const pendingAccountPresentation = Platform.OS === 'web' && !authReady &&
    Boolean(presentationPath && (verifiedPresentation.current === presentationPath ||
      hasQuestAccountPresentation(presentationPath)));
  useEffect(() => {
    if (Platform.OS !== 'web' || !isFocused || !authReady) return;
    if (!isAuthenticated) {
      verifiedPresentation.current = null;
      recordQuestAccountPresentation(null);
    } else if (userId && usableBundle && presentationPath && !progressLoading &&
               !guestFlow.migrationPending && !progressUpgradeRequired && !authoritativeDenial && !prefixUnavailable) {
      verifiedPresentation.current = presentationPath;
      recordQuestAccountPresentation(presentationPath);
    }
  }, [authReady, authoritativeDenial, guestFlow.migrationPending, isAuthenticated, isFocused,
    prefixUnavailable, presentationPath, progressLoading, progressUpgradeRequired, usableBundle, userId]);
  const isLoading =
    pendingAccountPresentation ||
    Boolean(route && serving.pending && !serving.projection) ||
    isQuestLoading ||
    (isAuthenticated ? progressLoading || guestFlow.migrationPending : Boolean(questId) && !guestFlow.guestReady);
  // #1938: canonical принадлежит квесту, а не сегменту из адресной строки.
  // Один квест открывается по числовому city_id и по alias'ам города, а
  // серверный рендер отдаёт во все варианты один адрес `/quests/<city_id>/<quest_id>`
  // (`canonical_path` проекции, `scripts/lib/questWebProjection.js`). Сегмент берём из города бандла и
  // падаем на сырой параметр только до загрузки данных — как городская
  // посадочная (`app/(tabs)/quests/[city]/index.tsx`).
  const canonicalCityId = bundle?.city?.id != null ? String(bundle.city.id) : cityId;
  const defaultQuestPath = `/quests/${canonicalCityId}/${questId}`;
  const canonical = useMemo(
    () => buildCanonicalUrl(route ? (serving.projection?.canonical_path ?? route.path) : defaultQuestPath),
    [defaultQuestPath, route, serving.projection?.canonical_path],
  );
  const fallbackQuestUrl = offlinePrefix ? buildCanonicalUrl(defaultQuestPath) : canonical;
  // Share the content the player actually sees, not the document's SEO canonical.
  // Gameplay can load translations before (or without) proof of publication.
  const shareProjection = serving.projection;
  const shareVersion = !offlinePrefix && shareProjection?.state === 'available' && shareProjection.release_id
    && usableBundle?.questId === questId && shareProjection.quest_slug === questId
    && usableBundle.city?.id === shareProjection.city_id
    ? shareProjection.versions.find((version) => version.locale === usableBundle.contentLocale
      && version.path === buildQuestLocalePath(shareProjection.city_id, questId, version.locale))
    : undefined;
  const publicQuestUrl = shareVersion ? buildCanonicalUrl(shareVersion.path) : fallbackQuestUrl;
  const printQuestUrl = buildPrintableQuestPublicUrl(canonicalCityId, questId, usableBundle?.contentLocale) ?? fallbackQuestUrl;
  useQuestPrintLanding({
    enabled: isFocused && Boolean(usableBundle) && isQuestPrintRequested(params[QUEST_PRINT_PARAM]),
    bundle: usableBundle,
    questUrl: printQuestUrl,
    format: parseQuestPrintFormat(params[QUEST_PRINT_AUDIENCE_PARAM], params[QUEST_PRINT_NAVIGATION_PARAM], params[QUEST_PRINT_TEXT_PARAM]),
  });
  const showQuestSeo = isFocused && !offlinePrefix && !isQuestPrintRequested(params[QUEST_PRINT_PARAM]);
  const seo = useMemo(() => getQuestSeo(bundle, questId, isLoading), [bundle, isLoading, questId]);
  const countModel = bundle ? resolveBundleCountModel(bundle) : null;
  // SSG/Expo Head and the delayed head patches must agree on the derivative URL.
  const seoImage = useMemo(
    () => normalizeOgImageUrl(bundle?.coverUrl) ?? buildOgImageUrl(DEFAULT_OG_IMAGE_PATH),
    [bundle?.coverUrl],
  );
  const initialProgress = useMemo(() => {
    if (!isAuthenticated) {
      const guest = guestFlow.guestInitial;
      if (!guest) return undefined;
      return {
        currentIndex: guest.currentIndex,
        unlockedIndex: guest.unlockedIndex,
        answers: guest.answers,
        attempts: guest.attempts,
        hints: guest.hints,
        showMap: guest.showMap,
        completed: guest.completed,
        skipped: guest.skipped,
        earlyFinish: guest.earlyFinish,
        updatedAt: guest.updatedAt,
        answeredAt: guest.answeredAt,
      };
    }
    if (!backendProgress) {
      // #1803: пока чтение идёт, визарду сеять нечего. Но когда оно закончилось
      // и записи нет, ему нужен именно ПУСТОЙ серверный снапшот, а не
      // `undefined`: на `undefined` он засевает локальную копию как уже
      // согласованную с сервером (`markSeeded=true`) и глушит save-эффект —
      // прохождение, пройденное без сети, после этого не долилось бы на сервер
      // никогда. С пустым снапшотом слияние честно скажет `serverNeedsPush`.
      if (progressLoading) return undefined;
      return progressMissing ? NO_SERVER_PROGRESS : UNREAD_SERVER_PROGRESS;
    }
    // Полный снапшот (включая updated_at) — визард сливает его с локальным, а не
    // перезаписывает: прогресс мог идти параллельно на другом устройстве.
    return snapshotFromServerProgress(backendProgress);
  }, [backendProgress, guestFlow.guestInitial, isAuthenticated, progressLoading, progressMissing]);
  const alternates = useMemo(() => questServingAlternates(serving.projection), [serving.projection]);
  const structuredDataTags = useMemo(() => {
    if (!usableBundle || offlinePrefix || !questId) return null;

    const structuredData = publicStructuredData ?? createQuestDetailStructuredData({
      canonical,
      title: seo.title,
      crumbName: usableBundle.title,
      description: seo.description,
      cityName: usableBundle.city?.name,
      coverUrl: seoImage,
      inLanguage: route?.locale ?? usableBundle.contentLocale ?? 'ru',
    });

    // Expo Head's Helmet processor reads inline scripts from string children.
    return [
      <script key={QUEST_STRUCTURED_DATA_ID} id={QUEST_STRUCTURED_DATA_ID} type="application/ld+json">
        {stringifyJsonLd(structuredData)}
      </script>,
      ...alternates.map(({ locale, href }) => <link key={`quest-alternate-${locale}`} rel="alternate" hrefLang={locale} href={href} />),
    ];
  }, [alternates, usableBundle, canonical, offlinePrefix, publicStructuredData, questId, route?.locale, seo.description, seo.title, seoImage]);

  const relatedTravelsSlot = useMemo(() => {
    if (!bundle) return null;
    const useNearQuestStart = Platform.OS === 'web' && !offlinePrefix;
    const firstStop = bundle.steps[0];
    const coords = useNearQuestStart
      ? firstStop ? [{ lat: firstStop.lat, lng: firstStop.lng }] : []
      : bundle.steps.map((step) => ({ lat: step.lat, lng: step.lng }))
        .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));
    if (!useNearQuestStart && bundle.city && Number.isFinite(bundle.city.lat) && Number.isFinite(bundle.city.lng)) {
      coords.push({ lat: bundle.city.lat, lng: bundle.city.lng });
    }
    return (
      <>
        <TravelsForQuestSection
          cityName={bundle.city?.name}
          countryCode={bundle.city?.countryCode}
          coords={coords}
          nearQuestStart={useNearQuestStart}
        />
        <ReadyBookRelatedLink questId={bundle.id} />
        {!useNearQuestStart && <AiSimilarSection type="quest" id={Number(bundle.id)} limit={3} />}
      </>
    );
  }, [bundle, offlinePrefix]);

  // Email-захват (INV2-06) всем; адрес — canonical квеста, не адресная строка (#2124).
  const subscribeSlot = useMemo(
    () => (
      <EmailSubscriptionForm
        source="quest"
        pageUrl={canonical}
        title={i18nT('sharedStatic:subscription.questTitle')}
        subtitle={i18nT('sharedStatic:subscription.questSubtitle')}
        clientOnly
        accountDelivery
      />
    ),
    [canonical],
  );

  const questConsent = useActionConsent(CONSENT_TYPES.QUEST_START);

  // Императивный патч head — только для успешной страницы квеста. На gate/loading/error
  // ветках свой InstantSEO (со своим robots/canonical), и отложенный патч его перетирал.
  // Keep image ownership during SSG/Expo reconciliation, using the same normalized
  // image as InstantSEO and JSON-LD so delayed writes cannot restore the master.
  useQuestHeadSync(showQuestSeo && !isLoading && Boolean(usableBundle), seo, canonical, seoImage, alternates);

  useWebLayoutEffect(() => {
    if (!isFocused || Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (prefixUnavailable || offlinePrefix) {
      document.head.querySelectorAll('link[rel="canonical"], meta[property="og:url"], link[rel="alternate"][hreflang], script#quest-structured-data').forEach((node) => node.remove());
      upsertMetaContent('meta[name="robots"]', 'noindex, nofollow');
    }
  }, [isFocused, offlinePrefix, prefixUnavailable]);

  // Generated quest HTML owns the no-JS H1 until the real bundle is ready.
  // Its section lives outside #root and therefore survives hydration unless the
  // route removes it explicitly, leaving two H1 nodes in the hydrated document.
  useWebLayoutEffect(() => {
    if (!isFocused || (isLoading && !prefixUnavailable) || (!usableBundle && !prefixUnavailable) || Platform.OS !== 'web' || typeof document === 'undefined') return;
    document
      .querySelectorAll('section[data-ssg-quest-intro="true"], h1[data-ssg-travel-h1="true"]')
      .forEach((node) => node.remove());
    document
      .querySelectorAll('style[data-ssg-quest-intro-style="true"]')
      .forEach((node) => node.remove());
  }, [usableBundle, prefixUnavailable, isFocused, isLoading]);

  const reviewsModal = (
    <>
      <QuestReviewsModal questId={questId} visible={reviewsVisible} onClose={() => setReviewsVisible(false)} />
      <QuestReviewInviteModal invite={reviewInvite} />
    </>
  );
  // #3227: один экран «не найдено» для всех форм адреса квеста.
  const inertLoading = <LoadingState canonical={canonical} colors={colors} isFocused={false} styles={styles} />;
  const notFoundScreen = (
    <Suspense fallback={inertLoading}>
      <QuestAddressNotFound segment={questId} />
    </Suspense>
  );

  if (bundleFailure === 'upgrade_required' || prefixExistence.failure === 'upgrade_required' || (isAuthenticated && progressUpgradeRequired)) {
    if (!isFocused) return inertLoading;
    const draftBase = upgradeDraftStorageBase ?? bundle?.storageKey;
    return <ErrorState colors={colors} isFocused={showQuestSeo} onRetry={refetch} styles={styles} upgradeRequired upgradeQuestId={questId} upgradeDraftScope={draftBase ? buildQuestProgressStorageKey(draftBase, { isAuthenticated, userId }) : undefined} />;
  }

  if (authoritativeDenial) {
    if (!isFocused) return inertLoading;
    if (bundleFailure === 'not_found') return notFoundScreen;
    return <ErrorState colors={colors} isFocused={showQuestSeo} onRetry={refetch} styles={styles} />;
  }

  if (route && prefixUnavailable) {
    // Квеста нет вовсе — «не найдено»; квест есть, а версии нет — экран языковой версии.
    if ((bundleFailure ?? prefixExistence.failure) === 'not_found') return notFoundScreen;
    if (prefixExistence.pending) return inertLoading;
    return <QuestLocaleUnavailable projection={serving.projection} locale={route.locale} temporary={offlinePrefix || serving.projection?.state === 'temporary_failure' || prefixContentMismatch || prefixIdentityMismatch || Boolean(bundleFailure)} onRetry={() => { serving.refetch(); if (shouldLoadQuest) refetch(); if (prefixExistence.failure) void prefixExistence.refetch(); }} />;
  }

  if (isLoading || (route && !prefixAvailable && !offlinePrefix)) {
    return <LoadingState canonical={canonical} colors={colors} isFocused={showQuestSeo && !route} styles={styles} />;
  }

  if (!bundle) {
    // Вне фокуса запрос бандла выключен: карточка в стеке об адресе ничего не решает.
    if (!isFocused) return inertLoading;
    const addressState = resolveQuestAddressState({ resolved: false, loading: false, failure: bundleFailure });
    return addressState === 'error'
      ? <ErrorState colors={colors} isFocused={showQuestSeo} onRetry={refetch} styles={styles} />
      : notFoundScreen;
  }

  if (!isAuthenticated) {
    const guestStorageKey = buildQuestProgressStorageKey(bundle.storageKey ?? questId, { isAuthenticated: false });
    return (
      <View style={styles.page}>
        {showQuestSeo ? (
          <InstantSEO
            headKey={seo.headKey}
            title={seo.title}
            description={seo.description}
            canonical={canonical}
            ogType={seo.ogType}
            image={seoImage}
            additionalTags={structuredDataTags}
          />
        ) : null}
        {Platform.OS === 'web' ? (
          <Suspense fallback={<View style={styles.wizardFallback}><ActivityIndicator color={colors.primaryDark} /></View>}>
            <QuestWizardComponent
              isQuestScreenFocused={isFocused}
              title={bundle.title}
              steps={bundle.steps}
              tags={bundle.tags}
              finale={bundle.finale}
              intro={bundle.intro}
              countModel={countModel ?? undefined}
              durationMin={bundle.durationMin}
              difficulty={bundle.difficulty}
              summaryMetaLoading={bundle.summaryMetaLoading}
              storageKey={guestStorageKey}
              city={bundle.city}
              coverUrl={bundle.coverUrl}
              onProgressChange={onProgressChange}
              onProgressReset={onProgressReset}
              initialProgress={initialProgress}
              relatedTravelsSlot={relatedTravelsSlot}
              subscribeSlot={subscribeSlot}
              ratingSlot={ratingSlot}
              completionSlot={completionSlot}
              screenMeta={screenMeta}
              contentLocaleSlot={contentLocaleSlot}
              statusSlot={statusSlot}
              questId={questId}
              cityId={cityId}
              publicQuestUrl={publicQuestUrl}
              printQuestUrl={printQuestUrl}
              reportResumeEnabled={isFocused}
              showIntroPrint={!offlinePrefix}
              questNumericId={bundle.id}
              guestMode
              guestFreeSteps={guestFlow.guestFreeSteps}
              onGuestLogin={guestFlow.goToLogin}
              onGuestRegister={guestFlow.goToRegister}
            />
          </Suspense>
        ) : (
          <QuestWizardComponent
            title={bundle.title}
            steps={bundle.steps}
            tags={bundle.tags}
            finale={bundle.finale}
            intro={bundle.intro}
            countModel={countModel ?? undefined}
              durationMin={bundle.durationMin}
              difficulty={bundle.difficulty}
              summaryMetaLoading={bundle.summaryMetaLoading}
            storageKey={guestStorageKey}
            city={bundle.city}
            coverUrl={bundle.coverUrl}
            onProgressChange={onProgressChange}
            onProgressReset={onProgressReset}
            initialProgress={initialProgress}
            relatedTravelsSlot={relatedTravelsSlot}
              subscribeSlot={subscribeSlot}
            ratingSlot={ratingSlot}
            completionSlot={completionSlot}
            screenMeta={screenMeta}
            contentLocaleSlot={contentLocaleSlot}
            statusSlot={statusSlot}
            questId={questId}
            cityId={cityId}
            publicQuestUrl={publicQuestUrl}
            printQuestUrl={printQuestUrl}
            reportResumeEnabled={isFocused}
            questNumericId={bundle.id}
            guestMode
            guestFreeSteps={guestFlow.guestFreeSteps}
            onGuestLogin={guestFlow.goToLogin}
            onGuestRegister={guestFlow.goToRegister}
          />
        )}
        {reviewsModal}
      </View>
    );
  }

  if (questConsent.hydrated && !questConsent.granted) {
    return (
      <View style={styles.page}>
        {showQuestSeo ? (
          <InstantSEO
            headKey={seo.headKey}
            title={seo.title}
            description={seo.description}
            canonical={canonical}
            ogType={seo.ogType}
            image={seoImage}
            additionalTags={structuredDataTags}
          />
        ) : null}
        <QuestConsentGate
          title={bundle.title}
          coverUrl={bundle.coverUrl}
          onAccept={questConsent.grant}
          resuming={Boolean(initialProgress && initialProgress.currentIndex > 0)}
          ratingSlot={ratingSlot}
          completionSlot={completionSlot}
        />
        {reviewsModal}
      </View>
    );
  }

  // Локальная копия прогресса — под ключом с id аккаунта (#1456): на общем
  // устройстве запись предыдущего пользователя не должна находиться и сливаться
  // с прогрессом следующего вошедшего.
  const progressStorageKey = buildQuestProgressStorageKey(bundle.storageKey ?? questId, { isAuthenticated: true, userId });

  return (
    <View style={styles.page}>
      {showQuestSeo ? (
        <InstantSEO
          headKey={seo.headKey}
          title={seo.title}
          description={seo.description}
          canonical={canonical}
          ogType={seo.ogType}
          image={seoImage}
          additionalTags={structuredDataTags}
        />
      ) : null}
      {Platform.OS === 'web' ? (
        <Suspense fallback={<View style={styles.wizardFallback}><ActivityIndicator color={colors.primaryDark} /></View>}>
          <QuestWizardComponent
            isQuestScreenFocused={isFocused}
            title={bundle.title}
            steps={bundle.steps}
            tags={bundle.tags}
            finale={bundle.finale}
            intro={bundle.intro}
            countModel={countModel ?? undefined}
              durationMin={bundle.durationMin}
              difficulty={bundle.difficulty}
              summaryMetaLoading={bundle.summaryMetaLoading}
            storageKey={progressStorageKey}
            city={bundle.city}
            coverUrl={bundle.coverUrl}
            onProgressChange={onProgressChange}
            onProgressReset={onProgressReset}
            initialProgress={initialProgress}
            onFinaleVideoRetry={refetch}
            showIntroPrint={!offlinePrefix}
            relatedTravelsSlot={relatedTravelsSlot}
              subscribeSlot={subscribeSlot}
            ratingSlot={ratingSlot}
            completionSlot={completionSlot}
            screenMeta={screenMeta}
            contentLocaleSlot={contentLocaleSlot}
            statusSlot={statusSlot}
            questId={questId}
            cityId={cityId}
            publicQuestUrl={publicQuestUrl}
            printQuestUrl={printQuestUrl}
            reportResumeEnabled={isFocused}
            questNumericId={bundle.id}
          />
        </Suspense>
      ) : (
        <QuestWizardComponent
          title={bundle.title}
          steps={bundle.steps}
          tags={bundle.tags}
          finale={bundle.finale}
          intro={bundle.intro}
          countModel={countModel ?? undefined}
              durationMin={bundle.durationMin}
              difficulty={bundle.difficulty}
              summaryMetaLoading={bundle.summaryMetaLoading}
          storageKey={progressStorageKey}
          city={bundle.city}
          coverUrl={bundle.coverUrl}
          onProgressChange={onProgressChange}
          onProgressReset={onProgressReset}
          initialProgress={initialProgress}
          onFinaleVideoRetry={refetch}
          relatedTravelsSlot={relatedTravelsSlot}
              subscribeSlot={subscribeSlot}
          ratingSlot={ratingSlot}
          completionSlot={completionSlot}
          screenMeta={screenMeta}
          contentLocaleSlot={contentLocaleSlot}
          statusSlot={statusSlot}
          questId={questId}
          cityId={cityId}
          publicQuestUrl={publicQuestUrl}
          printQuestUrl={printQuestUrl}
          reportResumeEnabled={isFocused}
          questNumericId={bundle.id}
        />
      )}
      {reviewsModal}
    </View>
  );
}

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана
export function generateMetadata() {
  return shellRouteMetadata();
}
