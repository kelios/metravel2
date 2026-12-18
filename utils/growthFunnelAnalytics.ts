import { queueAnalyticsEvent, sendAnalyticsEvent } from '@/utils/analytics';
import type { RegistrationFailureCode } from '@/utils/authFailure';
import type { AppStorePlatform } from '@/constants/appStore';
import type { TravelPublicationFormat } from '@/types/types';
import type { ReadyBookEntrySource } from '@/services/book/readyBooks/related';
import type { PublishedArtifact } from '@/services/book/readyBooks/publication';

export const GROWTH_FUNNEL_EVENTS = {
  registerCtaClick: 'cta_register_click',
  favoriteIntentGuest: 'favorite_intent_guest',
  registrationView: 'registration_view',
  registrationSubmit: 'registration_submit',
  registrationSuccess: 'registration_complete',
  registrationError: 'registration_error',
  contentCreateCtaClick: 'content_create_cta_click',
  contentCreateCtaImpression: 'content_create_cta_impression',
  contentCreateAuthGateView: 'content_create_auth_gate_view',
  routeCreateStarted: 'route_create_started',
  routeCreateDraftSaved: 'route_create_draft_saved',
  routeCreateDraftError: 'route_create_draft_error',
  routeCreatePublishAttempt: 'route_create_publish_attempt',
  routeCreatePublishBlocked: 'route_create_publish_blocked',
  routeCreatePublishSuccess: 'travel_publish',
  routeCreatePublishError: 'route_create_publish_error',
  articleEditorView: 'article_editor_view',
  articleEditorAutosaveSuccess: 'article_editor_autosave_success',
  articleEditorAutosaveError: 'article_editor_autosave_error',
  articleEditorPreviewClick: 'article_editor_preview_click',
  registerCtaImpression: 'register_cta_impression',
  contextualNextStepImpression: 'contextual_next_step_impression',
  contextualNextStepClick: 'contextual_next_step_click',
  contentScrollDepth: 'content_scroll_depth',
  articleAnswerImpression: 'article_answer_impression',
  questCardImpression: 'quest_card_impression',
  questCardClick: 'quest_card_click',
  appDownloadClick: 'app_download_click',
  peerBadgePromptImpression: 'peer_badge_prompt_impression',
  peerBadgePromptClick: 'peer_badge_prompt_click',
  relatedLinksImpression: 'related_links_impression',
  relatedLinksClick: 'related_links_click',
} as const;

/**
 * Блок смыслового подбора «Похожие статьи» (#3292, #3505). Имя клика `AiPick_Click`
 * историческое — его читают отчёты с #3292, поэтому не переименовываем.
 */
export const AI_PICK_EVENTS = {
  impression: 'AiPick_Impression',
  click: 'AiPick_Click',
} as const;

export type GrowthContentType = 'route' | 'article';
export type GrowthAuthState = 'guest' | 'authenticated';
export type GrowthRegistrationMethod = 'email' | 'google' | 'facebook' | 'apple';
export type GrowthRegistrationErrorReason = 'api' | 'exception' | 'provider';
export type AppDownloadSource = 'home_promo' | 'install_bar' | 'app_page' | 'about_page' | 'quest_intro' | 'quest_finale';

type EventParams = Record<string, unknown>;

export type ReadyBookEvent = 'ReadyBookViewed' | 'ReadyBookPreviewOpened' | 'ReadyBookProfileSelected' | 'ReadyBookDownloadRequested' | 'ReadyBookCoverDownloaded' | 'ReadyBookInstructionsViewed' | 'ReadyBookProviderOpened';
/** DownloadRequested is the click on a published file link (the browser then fetches it itself), never an order. */
export function trackReadyBookEvent(event:ReadyBookEvent,book:{id:string,revision:string,country:'BY'|'PL',slug?:string},uiLocale:string,extra:{profileId?:string,artifactPurpose?:string,artifactComponent?:PublishedArtifact['component'],providerId?:string,profileSource?:'default'|'selected',entrySource?:ReadyBookEntrySource}={}){
  queueAnalyticsEvent(event,{
    book_id:book.id,revision:book.revision,country:book.country,ui_locale:uiLocale,content_locale:'ru',
    ...(extra.profileId?{profile_id:extra.profileId}:{}),...(extra.artifactPurpose?{artifact_purpose:extra.artifactPurpose}:{}),...(extra.providerId?{provider_id:extra.providerId}:{}),
    ...(extra.profileSource?{profile_source:extra.profileSource}:{}),...(extra.artifactComponent?{artifact_component:extra.artifactComponent}:{}),
    ...(book.slug?{book_slug:book.slug}:{}),...(extra.entrySource?{entry_source:extra.entrySource}:{})
  });
}
/** The related index carries no book id/revision, so a contextual entry is identified by slug and its source (#2951). */
export function trackReadyBookRelatedOpened(book:{slug:string,country:'BY'|'PL'},entrySource:ReadyBookEntrySource,uiLocale:string){
  queueAnalyticsEvent('ReadyBookRelatedOpened',{book_slug:book.slug,country:book.country,entry_source:entrySource,ui_locale:uiLocale});
}

type RegistrationParams = {
  source?: unknown;
  intent?: unknown;
  redirect?: unknown;
  method?: GrowthRegistrationMethod;
};

type RegistrationErrorParams = RegistrationParams & {
  reason: GrowthRegistrationErrorReason;
  code?: RegistrationFailureCode;
};

type ContentCreateParams = {
  contentType: GrowthContentType;
  source?: unknown;
  authState?: GrowthAuthState;
  intent?: unknown;
  action?: unknown;
  sourceTravelId?: unknown;
  variant?: unknown;
  /** #2829: в какой режим мастера ведёт вход создания; у входов вне мастера — нет. */
  mode?: TravelPublicationFormat;
};

type RouteCreateParams = {
  // #2666: короткая заметка или полная статья; без явного значения — полный мастер.
  mode?: 'note' | 'full';
  source?: unknown;
  travelId?: unknown;
  sourceTravelId?: unknown;
  step?: unknown;
  isNew?: boolean;
  fieldsCompletedCount?: number;
  hasName?: boolean;
  hasDescription?: boolean;
  hasCountries?: boolean;
  hasRoute?: boolean;
  hasPhotos?: boolean;
  missingFieldsCount?: number;
  firstMissingField?: unknown;
  checklistCompletedCount?: number;
  checklistTotalCount?: number;
  errorType?: unknown;
};

type ArticleEditorParams = {
  source?: unknown;
  travelId?: unknown;
  variant?: unknown;
  contentLength?: number;
};

const EVENT_VALUE_MAX_LENGTH = 120;

const firstValue = (value: unknown) => {
  if (Array.isArray(value)) return value[0];
  return value;
};

const safeString = (value: unknown, maxLength = EVENT_VALUE_MAX_LENGTH) => {
  const next = firstValue(value);
  if (typeof next !== 'string' && typeof next !== 'number' && typeof next !== 'boolean') {
    return undefined;
  }

  const trimmed = String(next).trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
};

const safePath = (value: unknown) => {
  const next = safeString(value, 240);
  if (!next || !next.startsWith('/')) return undefined;
  return next.split(/[?#]/)[0]?.slice(0, EVENT_VALUE_MAX_LENGTH) || undefined;
};

const safeNumber = (value: unknown) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value;
};

const compactParams = (params: EventParams) =>
  Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  );

const emitGrowthFunnelEvent = (
  eventName: (typeof GROWTH_FUNNEL_EVENTS)[keyof typeof GROWTH_FUNNEL_EVENTS],
  params: EventParams = {},
) => {
  if (typeof queueAnalyticsEvent !== 'function') return;
  queueAnalyticsEvent(eventName, compactParams(params));
};

type RegisterCtaParams = {
  source?: unknown;
  intent?: unknown;
  authState?: GrowthAuthState;
};

type FavoriteIntentParams = {
  itemType: 'travel' | 'article';
  itemId?: unknown;
  source?: unknown;
  url?: unknown;
};

type ContentActivationParams = {
  source?: unknown;
  contentType: 'article' | 'travel';
  contentId?: unknown;
  action?: 'map' | 'quests' | 'save';
  depth?: 25 | 50 | 75;
};

type QuestCardParams = {
  source?: unknown;
  questId?: unknown;
  cityId?: unknown;
  contextId?: unknown;
};

/**
 * Вход и цель auth-гейта (#2908) — два события с разным смыслом, не дубли:
 * - `login_success{method, intent}` — любой успешный вход (регистрация считается
 *   отдельно `registration_complete`);
 * - `AuthSuccess{source=intent, intent, flow, method}` — цель гейта: вход или
 *   регистрация, начатые с намерением (`intent`), пара к `AuthViewed{source=intent}`.
 *   Без намерения не отправляется. До #2908 `source` был то намерением, то
 *   провайдером, то константой `home` — теперь всегда намерение, провайдер — `method`.
 */
export const trackAuthGateViewed = ({ intent }: { intent?: unknown }) => {
  const resolvedIntent = safeString(intent);
  if (!resolvedIntent) return;
  void sendAnalyticsEvent('AuthViewed', { source: resolvedIntent, intent: resolvedIntent });
};

export const trackLoginSucceeded = ({ method, intent }: { method: GrowthRegistrationMethod; intent?: unknown }) => {
  void sendAnalyticsEvent('login_success', { method, intent: safeString(intent) ?? '' });
};

export const trackAuthGateSucceeded = ({
  flow,
  method,
  intent,
}: {
  flow: 'login' | 'registration';
  method: GrowthRegistrationMethod;
  intent?: unknown;
}) => {
  const resolvedIntent = safeString(intent);
  if (!resolvedIntent) return;
  void sendAnalyticsEvent('AuthSuccess', { source: resolvedIntent, intent: resolvedIntent, flow, method });
};

/**
 * Единая активационная цель `cta_register_click` (тикет #768): любой клик по
 * CTA «Зарегистрироваться» в любом месте UI. Точечные события конкретных
 * поверхностей (quest_guest_gate_register_click и т.п.) остаются как детализация.
 */
export const trackRegisterCtaClicked = ({ source, intent, authState }: RegisterCtaParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.registerCtaClick, {
    source: safeString(source) ?? 'unknown',
    intent: safeString(intent),
    auth_state: authState,
  });
};

export const trackRegisterCtaImpression = ({ source, intent, authState }: RegisterCtaParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.registerCtaImpression, {
    source: safeString(source) ?? 'unknown',
    intent: safeString(intent),
    auth_state: authState,
  });
};

/**
 * Единая цель «скачали приложение» `app_download_click`: любой клик по кнопке
 * установки в любом месте web-UI (промо на главной, нижний бар на iPhone и
 * Android, лендинги `/app` и `/about`), витрина — параметр `platform`.
 * Поверхностные события (`HomeClick_InstallApp`, `AppInstallBar_Click`)
 * остаются как детализация — тем же приёмом, что и у `cta_register_click`.
 *
 * Отправляется через `sendAnalyticsEvent`, а не через отложенную очередь
 * `queueAnalyticsEvent`: клик уводит пользователя в App Store или Google Play
 * (новая вкладка или приложение витрины поверх браузера), вкладка-источник уходит в фон,
 * и `requestIdleCallback` там тормозится до возврата пользователя. Для
 * конверсионной цели это потеря, поэтому событие уходит синхронно с кликом.
 *
 * Установку как таковую web-счётчик Метрики не видит: реальные установки живут
 * только в App Store Connect и Google Play Console. Здесь считается намерение — клик по установке.
 */
export const trackAppDownloadClicked = ({
  source,
  platform,
}: {
  source: AppDownloadSource;
  platform: AppStorePlatform;
}) => {
  // Одна цель на обе витрины: стор различается параметром, а не вторым событием.
  void sendAnalyticsEvent(GROWTH_FUNNEL_EVENTS.appDownloadClick, {
    source,
    platform,
  });
};

export const trackPeerBadgePromptImpression = ({ travelId }: { travelId: unknown }) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.peerBadgePromptImpression, {
    travel_id: safeString(travelId),
  });
};

export const trackPeerBadgePromptClicked = ({ travelId }: { travelId: unknown }) => {
  void sendAnalyticsEvent(GROWTH_FUNNEL_EVENTS.peerBadgePromptClick, compactParams({
    travel_id: safeString(travelId),
  }));
};

const contentActivationParams = ({ source, contentType, contentId }: ContentActivationParams) => ({
  source: safeString(source) ?? 'unknown',
  content_type: contentType,
  content_id: safeString(contentId),
});

export const trackContextualNextStepImpression = (params: ContentActivationParams) => {
  emitGrowthFunnelEvent(
    GROWTH_FUNNEL_EVENTS.contextualNextStepImpression,
    contentActivationParams(params),
  );
};

export const trackContextualNextStepClicked = (params: ContentActivationParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.contextualNextStepClick, {
    ...contentActivationParams(params),
    action: safeString(params.action),
  });
};

export const trackContentScrollDepth = (params: ContentActivationParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.contentScrollDepth, {
    ...contentActivationParams(params),
    depth_pct: safeNumber(params.depth),
  });
};

/**
 * Блок «Коротко» статьи виден по правилу показа (#4223). `landing` — статья
 * открыла визит. Расчёт входа — отдельным чанком по первому показу: этот модуль
 * в графе всех маршрутов. Чанк не загрузился — событие уходит без `landing`.
 */
export const trackArticleAnswerImpression = ({ travelId }: { travelId: number }) =>
  Promise.resolve(import('@/utils/analyticsSessionLanding'))
    .then(({ isAnalyticsSessionLanding }) => isAnalyticsSessionLanding(), () => undefined)
    .then((landing) => {
      emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.articleAnswerImpression, {
        travel_id: safeNumber(travelId),
        landing,
      });
    });

const questCardParams = ({ source, questId, cityId, contextId }: QuestCardParams) => ({
  source: safeString(source) ?? 'quest_card',
  quest_id: safeString(questId),
  city_id: safeString(cityId),
  context_id: safeString(contextId),
});

export const trackQuestCardImpression = (params: QuestCardParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.questCardImpression, questCardParams(params));
};

export const trackQuestCardClicked = (params: QuestCardParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.questCardClick, questCardParams(params));
};

export const trackFavoriteIntentGuest = ({ itemType, itemId, source, url }: FavoriteIntentParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.favoriteIntentGuest, {
    item_type: itemType,
    item_id: safeString(itemId),
    source: safeString(source) ?? 'unknown',
    url: safePath(url),
    auth_state: 'guest',
  });
};

// Route parameters can contain literal or URL-encoded mailbox addresses. Web analytics
// delivers these dimensions directly, without the native telemetry scrubber.
const registrationDimension = (value?: string) =>
  value && !/@|%(?:25)*40/.test(value) ? value : undefined;

const registrationBaseParams = ({ source, intent, redirect, method }: RegistrationParams) => ({
  source: registrationDimension(safeString(source)) ?? 'registration',
  intent: registrationDimension(safeString(intent)),
  redirect: registrationDimension(safePath(redirect)),
  method,
});

export const trackRegistrationViewed = (params: RegistrationParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.registrationView, registrationBaseParams(params));
};

export const trackRegistrationSubmitted = (params: RegistrationParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.registrationSubmit, registrationBaseParams(params));
};

export const trackRegistrationSucceeded = (params: RegistrationParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.registrationSuccess, registrationBaseParams(params));
};

export const trackRegistrationFailed = (params: RegistrationErrorParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.registrationError, {
    ...registrationBaseParams(params),
    error_type: params.reason,
    // Preserve the existing category. Never pass arbitrary API text as the reason.
    reason: params.method === 'email'
      ? (['email_exists', 'throttled', 'validation', 'network'].includes(params.code ?? '') ? params.code : 'server')
      : undefined,
  });
};

export const trackContentCreateCtaClicked = ({
  contentType,
  source,
  authState,
  intent,
  action,
  sourceTravelId,
  variant,
  mode,
}: ContentCreateParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.contentCreateCtaClick, {
    content_type: contentType,
    source: safeString(source),
    auth_state: authState,
    intent: safeString(intent),
    action: safeString(action),
    source_travel_id: safeString(sourceTravelId),
    variant: safeString(variant),
    mode: mode === 'note' || mode === 'full' ? mode : undefined,
  });
};

export const trackContentCreateCtaImpression = ({
  contentType, source, authState, intent, sourceTravelId,
}: ContentCreateParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.contentCreateCtaImpression, {
    content_type: contentType,
    source: safeString(source),
    auth_state: authState,
    intent: safeString(intent),
    source_travel_id: safeString(sourceTravelId),
  });
};

export const trackContentCreateAuthGateViewed = ({
  contentType,
  source,
  intent,
}: Pick<ContentCreateParams, 'contentType' | 'source' | 'intent'>) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.contentCreateAuthGateView, {
    content_type: contentType,
    source: safeString(source),
    auth_state: 'guest',
    intent: safeString(intent),
  });
};

const routeBaseParams = ({ mode, source, travelId, sourceTravelId, step }: RouteCreateParams) => ({
  content_type: 'route',
  mode: mode === 'note' ? 'note' : 'full',
  source: safeString(source),
  travel_id: safeString(travelId),
  source_travel_id: safeString(sourceTravelId),
  step: safeNumber(step),
});

export const trackRouteCreateStarted = (params: RouteCreateParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.routeCreateStarted, routeBaseParams(params));
};

export const trackRouteCreateDraftSaved = (params: RouteCreateParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.routeCreateDraftSaved, {
    ...routeBaseParams(params),
    fields_completed_count: safeNumber(params.fieldsCompletedCount),
    has_name: params.hasName,
    has_description: params.hasDescription,
    has_countries: params.hasCountries,
    has_route: params.hasRoute,
    has_photos: params.hasPhotos,
  });
};

export const trackRouteCreateDraftFailed = (params: RouteCreateParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.routeCreateDraftError, {
    ...routeBaseParams(params),
    error_type: safeString(params.errorType) ?? 'save_failed',
  });
};

export const trackRouteCreatePublishAttempted = (params: RouteCreateParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.routeCreatePublishAttempt, {
    ...routeBaseParams(params),
    is_new: params.isNew,
    missing_fields_count: safeNumber(params.missingFieldsCount),
  });
};

export const trackRouteCreatePublishBlocked = (params: RouteCreateParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.routeCreatePublishBlocked, {
    ...routeBaseParams(params),
    missing_fields_count: safeNumber(params.missingFieldsCount),
    first_missing_field: safeString(params.firstMissingField),
  });
};

export const trackRouteCreatePublishSucceeded = (params: RouteCreateParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.routeCreatePublishSuccess, {
    ...routeBaseParams(params),
    checklist_completed_count: safeNumber(params.checklistCompletedCount),
    checklist_total_count: safeNumber(params.checklistTotalCount),
  });
};

export const trackRouteCreatePublishFailed = (params: RouteCreateParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.routeCreatePublishError, {
    ...routeBaseParams(params),
    error_type: safeString(params.errorType) ?? 'save_failed',
  });
};

const articleBaseParams = ({ source, travelId, variant, contentLength }: ArticleEditorParams) => ({
  content_type: 'article',
  source: safeString(source),
  travel_id: safeString(travelId),
  variant: safeString(variant),
  content_length: safeNumber(contentLength),
});

export const trackArticleEditorViewed = (params: ArticleEditorParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.articleEditorView, articleBaseParams(params));
};

export const trackArticleEditorAutosaveSucceeded = (params: ArticleEditorParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.articleEditorAutosaveSuccess, articleBaseParams(params));
};

export const trackArticleEditorAutosaveFailed = (params: ArticleEditorParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.articleEditorAutosaveError, articleBaseParams(params));
};

export const trackArticleEditorPreviewClicked = (params: ArticleEditorParams = {}) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.articleEditorPreviewClick, articleBaseParams(params));
};

/**
 * Блоки «что читать дальше» под статьёй (#3505): показ и клик, чтобы отличать
 * «блок не видят» от «блок не интересен». Источник — статья (`travel_id`) или квест
 * (`quest_id`); у ассистента источника нет. Клики уходят сразу (`sendAnalyticsEvent`),
 * как у `AiPick_Click` до #3505: следом идёт переход.
 */
export type RelatedSourceType = 'travel' | 'quest';

type RelatedSourceParams = {
  sourceType?: RelatedSourceType;
  sourceId?: unknown;
};

const relatedSourceParams = ({ sourceType, sourceId }: RelatedSourceParams) => {
  if (sourceType === 'quest') return { quest_id: safeString(sourceId) };
  if (sourceType === 'travel') return { travel_id: safeString(sourceId) };
  return {};
};

type RelatedLinksImpressionParams = { travelId: unknown; items: number };
type RelatedLinksClickParams = { travelId: unknown; position: number; targetPath: unknown };

/** Список «Похожие маршруты» из графа ссылок статьи (`TravelSelectedLinks.web.tsx`). */
export const trackRelatedLinksImpression = ({ travelId, items }: RelatedLinksImpressionParams) => {
  emitGrowthFunnelEvent(GROWTH_FUNNEL_EVENTS.relatedLinksImpression, {
    travel_id: safeString(travelId),
    items: safeNumber(items),
  });
};

export const trackRelatedLinksClicked = ({ travelId, position, targetPath }: RelatedLinksClickParams) => {
  void sendAnalyticsEvent(GROWTH_FUNNEL_EVENTS.relatedLinksClick, compactParams({
    travel_id: safeString(travelId),
    position: safeNumber(position),
    target_path: safePath(targetPath),
  }));
};

type AiPickImpressionParams = RelatedSourceParams & { block: string; items: number };
type AiPickClickParams = RelatedSourceParams & {
  block: string;
  targetType: unknown;
  targetId: unknown;
  position?: number;
};

export const trackAiPickImpression = ({ block, items, ...source }: AiPickImpressionParams) => {
  queueAnalyticsEvent(AI_PICK_EVENTS.impression, compactParams({
    block: safeString(block),
    items: safeNumber(items),
    ...relatedSourceParams(source),
  }));
};

/** Параметры `block`/`type`/`id` — прежний контракт `AiPick_Click`; источник и позиция добавлены в #3505. */
export const trackAiPickClicked = ({ block, targetType, targetId, position, ...source }: AiPickClickParams) => {
  void sendAnalyticsEvent(AI_PICK_EVENTS.click, compactParams({
    block: safeString(block),
    type: safeString(targetType),
    id: safeNumber(targetId) ?? safeString(targetId),
    position: safeNumber(position),
    ...relatedSourceParams(source),
  }));
};
