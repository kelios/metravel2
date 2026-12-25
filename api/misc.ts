import { isTransportCancellation as isAbortError } from '@/utils/transportErrors';
import type { FilterCountryOption, FilterDictionaries, TravelFormData } from '@/types/types';
import { devError } from '@/utils/logger';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { sanitizeInput } from '@/utils/security';
import { stripBase64Images } from '@/utils/htmlUtils';
import { losesFaqMarkup } from '@/utils/faqDisclosureMarkup';
import { validateAIMessage, validateImageFile } from '@/utils/aiValidation';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { getSecureItem } from '@/utils/secureStorage';
import { apiClient } from '@/api/client';
import { captureCatalogMatchScope } from '@/utils/catalogMatchScope';
import { authTransitionAbort } from '@/utils/authTransition';
import { ApiError } from '@/api/client';
import { getApiOriginConfig } from '@/api/apiOriginConfig';
import { validateReadyForModeration } from '@/utils/travelWizardValidation';
import {
  ACCESS_TOKEN_STORAGE_KEY,
  hasUsableAuthCredential,
  shouldUseStoredAuthToken,
} from '@/utils/authPlatform';
import { getActiveLocale, resolveSupportedLocale, translate as i18nT } from '@/i18n';
import { normalizeFilterCountries, normalizeFilterDictionaries } from '@/api/filterDictionaries';
import { localizeBackendFieldError } from '@/utils/errorHelpers';
import { isBlankTravelContent } from '@/utils/travelFormNormalization';
import { buildTravelPublicationWrite, requireTravelPublicationStatus, type TravelPublicationCommand } from '@/utils/travelPublicationStatus';
import type { TravelContentSaveField } from '@/utils/travelContentSaveDelta';

const { baseUrl: URLAPI } = getApiOriginConfig();

const DEFAULT_TIMEOUT = 10000;
const LONG_TIMEOUT = 30000;

// Сохранение статьи ждёт дольше остальных запросов, и это осознанно. Полное
// сохранение тяжёлой статьи на проде идёт 11–12 с, а верхнюю границу задаёт не
// клиент, а сам сервер: у `location ~ ^/api/travels/` в прод-конфиге nginx
// `proxy_read_timeout 60s`, то есть на 60-й секунде клиент получит 504.
// Клиентский таймаут короче серверного — худший из вариантов: мы бросаем ждать,
// пока запрос ещё выполняется, судьба записи остаётся неизвестной, а повтор
// добавляет вторую тяжёлую транзакцию по той же статье (инцидент 19.08.2026,
// travel/619). Поэтому ждём чуть дольше серверного потолка и всегда узнаём
// исход от сервера, а не гадаем по своему таймеру.
const SAVE_TRAVEL_TIMEOUT = 65000;

// Загрузка фото — тот же потолок nginx, что у `/api/` (`proxy_read_timeout 60s`):
// `set_image` режет кадр, пишет webp и кладёт в S3 синхронно. Клиентские 30 с
// короче сервера: запрос ещё жив, UI уже показывает «Превышено время ожидания
// (30000ms)». Ждём чуть дольше 60 с, чтобы исход пришёл от nginx/бэка.
// В XHR-ветке (передан `onProgress`) это потолок ожидания ОТВЕТА после отправки
// тела, а пока тело уходит, загрузку держит сторож простоя `UPLOAD_IDLE_TIMEOUT_MS`
// (#2150): медленная живая загрузка не рвётся, мёртвая не висит минутами.
const UPLOAD_TIMEOUT = 65000;

const GET_FILTERS = `${URLAPI}/getFiltersTravel/`;
const GET_FILTERS_COUNTRY = `${URLAPI}/countriesforsearch/`;
const GET_ALL_COUNTRY = `${URLAPI}/countries/`;
const SEND_FEEDBACK = `${URLAPI}/feedback/`;
const SUBSCRIBE_EMAIL = `${URLAPI}/subscribe/`;
const SEND_AI_QUESTION = `${URLAPI}/chat`;

const EMPTY_FILTER_DICTIONARIES: FilterDictionaries = {
  categories: [],
  categoryTravelAddress: [],
  companions: [],
  complexity: [],
  month: [],
  over_nights_stay: [],
  sortings: [],
  transports: [],
};

const getErrorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && typeof error.message === 'string' && error.message.trim().length > 0
    ? error.message
    : fallback;

const requireAuthCredential = async (): Promise<void> => {
  const token = shouldUseStoredAuthToken() ? await getSecureItem(ACCESS_TOKEN_STORAGE_KEY) : null;
  if (!hasUsableAuthCredential(token)) {
    throw new Error(i18nT('errorsStatic:api.misc.authRequired'));
  }
};

/**
 * Init для публичных (AllowAny) POST — подписка, обратная связь, AI-чат.
 * React Native отправляет cookie по умолчанию, даже когда RequestInit не содержит
 * `credentials`. Явный `omit` не даёт публичному запросу случайно попасть в
 * CookieTokenAuthentication/CSRF-ветку. Authorization здесь также не нужен:
 * stale SecureStore token превращал AllowAny endpoint в 401.
 */
const publicPostInit = (): RequestInit => ({
  method: 'POST',
  credentials: 'omit',
  headers: {
    'Content-Type': 'application/json',
  },
});

const slugifySafe = (value?: string): string => {
  if (!value) return '';
  const out = value
    .normalize('NFKD')
    .replace(/[^\w\s-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    // Avoid edge cases like "-" when the original string is mostly non-\w chars (e.g., Cyrillic + " - ").
    .replace(/^-+/, '')
    .replace(/-+$/, '')
    .toLowerCase();
  return out;
};

const makeUniqueSlug = (value?: string): string => {
  const base = slugifySafe(value);
  const suffix = Math.random().toString(36).slice(2, 6);
  return base ? `${base}-${suffix}` : `travel-${suffix}`;
};

/**
 * Тело статьи, готовое к записи — или ошибка, если санитайзер снял с него
 * FAQ-разметку (#1764).
 *
 * `sanitizeRichText` — render-time allowlist, но стоит он на пути ЗАПИСИ (оба
 * контракта ниже), поэтому всё, чего в allowlist нет, он вычёркивает не из
 * кадра, а из ХРАНИМОГО тела — необратимо и молча. До ad2fdc9eb (26.07.2026)
 * `details`/`summary` в allowlist не было: `disallowedTagsMode: 'discard'`
 * оставлял текст вопросов и выбрасывал сами теги, и блок «Частые вопросы»
 * превращался в плоские `<strong>`. Так статьи 554 и 134 потеряли FAQPage между
 * 05.07 и 25.07.2026 — сохранённое тело в `scripts/.seo-backups/554-2026-07-25*`
 * совпадает с выходом тогдашнего санитайзера по этому же исходнику.
 *
 * Бэкенд строит canonical safe_html отдельно; до записи frontend обязан
 * нормализовать транспортную разметку редактора. Поэтому инвариант обратный —
 * запись, которая теряет структуру FAQ, не уходит на сервер вообще. Что считать
 * структурой, знает `utils/faqDisclosureMarkup.ts` — тот же счёт, которым
 * рендер (`utils/serverSafeHtml.ts`) выбирает неиспорченный источник.
 */
const sanitizeTravelBodyForWrite = async (html: string, maxLength?: number): Promise<string> => {
  const { sanitizeRichText } = await import('@/utils/sanitizeRichText');
  const source = stripBase64Images(html);
  const sanitized = sanitizeRichText(source).slice(0, maxLength);
  if (losesFaqMarkup(source, sanitized)) {
    throw new Error(i18nT('errorsStatic:api.misc.faqMarkupWouldBeLost'));
  }
  return sanitized;
};

export type SaveFormDataIntent = 'autosave' | TravelPublicationCommand;
export type SaveFormDataOptions = {
  autosave?: boolean;
  intent?: SaveFormDataIntent;
  moderationDecisionReason?: string;
};

export const saveFormData = async (
  data: TravelFormData,
  signal?: AbortSignal,
  options?: SaveFormDataOptions
): Promise<TravelFormData> => {
  try {
    await requireAuthCredential();

    const intent: SaveFormDataIntent =
      options?.intent ?? (options?.autosave === true ? 'autosave' : 'save');
    const command = intent === 'autosave' ? 'save' : intent;
    const publicationWrite = buildTravelPublicationWrite(data, command, options?.moderationDecisionReason);
    const isDraft = requireTravelPublicationStatus(data) === 'draft';
    const isAutosaveDraft = intent === 'autosave' && isDraft;

    // ✅ FIX: Валидация критичных полей перед отправкой
    const trimmedName = typeof data.name === 'string' ? data.name.trim() : '';
    if (!isAutosaveDraft && trimmedName.length === 0) {
      throw new Error(i18nT('errorsStatic:api.misc.titleRequired'));
    }
    if (!isAutosaveDraft && trimmedName.length < 3) {
      throw new Error(i18nT('errorsStatic:api.misc.titleTooShort'));
    }
    if (trimmedName.length > 200) {
      throw new Error(i18nT('errorsStatic:api.misc.titleTooLong'));
    }

    // 🛡 Анти-обнуление: `PUT /travels/upsert/` — full-replace, поэтому пустой payload
    // у СУЩЕСТВУЮЩЕЙ записи стирает текст, точки и все m2m (инцидент 2026-07-21,
    // travel 641: автосейв ушёл с непрогидратированной формой, у которой уже был id).
    // Такой запрос не несёт данных ни в одном сценарии — блокируем до отправки.
    // Создание нового travel (id отсутствует) продолжает автосейвиться пустым черновиком.
    if (data?.id != null && String(data.id).trim() !== '' && isBlankTravelContent(data)) {
      const blankPayloadError = new Error(i18nT('errorsStatic:api.misc.blankPayloadBlocked'));
      console.error('[saveFormData] Blank payload blocked for existing travel', {
        travelId: String(data.id),
        intent,
      });
      throw blankPayloadError;
    }

    // ✅ FIX: Валидация массивов (предотвращение отправки невалидных данных)
    const dataRecord = data as unknown as Record<string, unknown>;
    const arrayFields = ['countries', 'categories', 'transports', 'companions',
                         'complexity', 'month', 'over_nights_stay'];
    arrayFields.forEach(field => {
      const value = dataRecord[field];
      if (value && !Array.isArray(value)) {
        throw new Error(i18nT('errorsStatic:api.misc.fieldMustBeArray', { field }));
      }
    });

    // Модерационная валидация обязательных полей выполняется только при ЯВНОЙ
    // публикации/отправке на модерацию (intent === 'submit'). Фоновые сейвы
    // (autosave, инкрементальное сохранение точки маршрута) лишь персистят
    // текущее состояние уже опубликованной/сохранённой поездки и не должны
    // блокироваться требованием полноты (тикет #505). Статус publish/moderation
    // при этом не меняется — сохраняем как есть.
    if (intent === 'submit') {
      const moderationValidation = validateReadyForModeration(data);
      if (!moderationValidation.isValid) {
        throw new Error(
          i18nT('errorsStatic:api.misc.moderationFieldsRequired', { fields: moderationValidation.missingFields.join(', ') })
        );
      }
    }

    const sanitizeStringField = (value: unknown, maxLen: number) => {
      if (typeof value !== 'string') return value;
      const sanitized = sanitizeInput(value);
      return typeof sanitized === 'string' ? sanitized.substring(0, maxLen) : value;
    };

    // ✅ FIX: Санитизация данных перед отправкой
    const sanitizedData = {
      ...data,
      name: sanitizeStringField(data.name, 200),
      // #2885: SEO-описание — короткая строка, бэкенд хранит до 255 знаков.
      meta_description: sanitizeStringField(data.meta_description, 255),
    };
    for (const field of ['description', 'plus', 'minus', 'recommendation'] as const) {
      const value = data[field];
      if (typeof value !== 'string') continue;
      sanitizedData[field] = await sanitizeTravelBodyForWrite(value, field === 'description' ? undefined : 5000);
    }

    // Генерируем уникальный slug для новых путешествий, чтобы избежать конфликтов unique constraint
    const payload: TravelFormData = sanitizeForJson({ ...sanitizedData }) as TravelFormData;
    // API responses contain the last decision; only an explicit save option may request a new one.
    delete (payload as TravelFormData & { moderation_decision_reason?: unknown }).moderation_decision_reason;
    if (!payload.id) {
      const existing = (payload.slug || '').trim();
      payload.slug = existing || makeUniqueSlug(payload.name || 'travel');
    }

    const body = buildTravelPublicationWrite(payload, command, publicationWrite.moderation_decision_reason);

    return await apiClient.request<TravelFormData>(
      '/travels/upsert/',
      {
        method: 'PUT',
        body: JSON.stringify(body),
        signal,
      },
      SAVE_TRAVEL_TIMEOUT
    );
  } catch (error) {
    if (__DEV__) {
      console.error('Ошибка при создании формы:', error);
    }
    throw error;
  }
};

/**
 * Ответ узкого сохранения контента: подтверждённые значения текстовых полей.
 * Точки маршрута, галерея, обложка, справочники и статус публикации в него не
 * входят — узкий путь их не трогает.
 */
export type TravelContentSaveResponse = {
  id: number;
  slug: string;
  name: string | null;
  description: string | null;
  plus: string | null;
  minus: string | null;
  recommendation: string | null;
  changed_fields: string[];
  updated_at: string | null;
};

/**
 * Узкое сохранение текстовых полей статьи — `PATCH /travels/{id}/content/` (#1513).
 *
 * Отправляет ТОЛЬКО переданные поля, поэтому структура статьи остаётся нетронутой
 * и правка одного абзаца не стоит полной пересборки графа (#1516). Санитизация
 * здесь ровно та же, что у полного `saveFormData`: узкий путь не имеет права
 * терять форматы или быть слабее полного.
 */
export const saveTravelContent = async (
  travelId: number,
  fields: Partial<Record<TravelContentSaveField, string>>,
  signal?: AbortSignal
): Promise<TravelContentSaveResponse> => {
  try {
    await requireAuthCredential();

    if (!Number.isFinite(travelId)) {
      throw new Error(i18nT('errorsStatic:api.misc.blankPayloadBlocked'));
    }

    const payload: Record<string, string> = {};

    if (typeof fields.name === 'string') {
      if (fields.name.trim().length > 200) {
        throw new Error(i18nT('errorsStatic:api.misc.titleTooLong'));
      }
      payload.name = String(sanitizeInput(fields.name)).substring(0, 200);
    }

    for (const field of ['description', 'plus', 'minus', 'recommendation'] as const) {
      const value = fields[field];
      if (typeof value !== 'string') continue;
      payload[field] = await sanitizeTravelBodyForWrite(value, field === 'description' ? undefined : 5000);
    }

    // Пустой payload узкий эндпоинт отклоняет (`At least one content field is
    // required`), и отправлять его незачем: сохранять нечего.
    if (Object.keys(payload).length === 0) {
      throw new Error(i18nT('errorsStatic:api.misc.blankPayloadBlocked'));
    }

    return await apiClient.request<TravelContentSaveResponse>(
      `/travels/${travelId}/content/`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
        signal,
      },
      SAVE_TRAVEL_TIMEOUT
    );
  } catch (error) {
    if (__DEV__) {
      console.error('Ошибка при сохранении текста статьи:', error);
    }
    throw error;
  }
};

/**
 * Удаляет из объекта несериализуемые сущности (DOM-узлы, функции, React элементы)
 * и разрывает возможные циклические ссылки перед JSON.stringify.
 */
type SanitizeState = {
  memo: WeakMap<object, unknown>;
  visiting: WeakSet<object>;
};

function sanitizeForJson(value: unknown, state?: SanitizeState): unknown {
  const currentState: SanitizeState = state ?? {
    memo: new WeakMap<object, unknown>(),
    visiting: new WeakSet<object>(),
  };

  if (value === null || typeof value !== 'object') {
    return value;
  }

  // Reuse sanitized result for repeated references instead of dropping fields.
  if (currentState.memo.has(value)) {
    return currentState.memo.get(value as object);
  }

  // Break real cycles only for currently traversed branch.
  if (currentState.visiting.has(value)) {
    return undefined;
  }
  currentState.visiting.add(value);

  // Фильтруем DOM-узлы и React-элементы
  if (typeof HTMLElement !== 'undefined' && value instanceof HTMLElement) {
    currentState.visiting.delete(value);
    return undefined;
  }
  if (typeof Node !== 'undefined' && value instanceof Node) {
    currentState.visiting.delete(value);
    return undefined;
  }

  // Фильтруем события/функции/символы/бигинты.
  // `Event` — web-only глобал: на React Native он не определён, поэтому без
  // typeof-гварда `value instanceof Event` бросает ReferenceError и роняет
  // сохранение формы путешествия (см. HTMLElement/Node выше).
  if (
    typeof value === 'function' ||
    (typeof Event !== 'undefined' && value instanceof Event)
  ) {
    currentState.visiting.delete(value);
    return undefined;
  }

  // Даты сериализуем в строку
  if (value instanceof Date) {
    currentState.visiting.delete(value);
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    const result: unknown[] = [];
    currentState.memo.set(value, result);

    value.forEach(item => {
      const sanitized = sanitizeForJson(item, currentState);
      if (sanitized !== undefined) {
        result.push(sanitized);
      }
    });

    currentState.visiting.delete(value);
    return result;
  }

  const result: Record<string, unknown> = {};
  currentState.memo.set(value, result);

  Object.entries(value as Record<string, unknown>).forEach(([key, val]) => {
    const sanitized = sanitizeForJson(val, currentState);
    if (sanitized !== undefined) {
      result[key] = sanitized;
    }
  });

  currentState.visiting.delete(value);
  return result;
}

export const deleteTravelMainImage = async (travelId: string | number) => {
  await requireAuthCredential();

  const normalizedId = String(travelId);
  if (!normalizedId || normalizedId === 'null' || normalizedId === 'undefined') {
    throw new Error(i18nT('errorsStatic:api.misc.invalidTravelId'));
  }

  // Preserve previous behavior: return the raw Response so callers can inspect status (e.g. 204).
  // apiClient already includes Authorization and handles refresh on 401.
  return await apiClient.request<Response>(
    `/travels/${encodeURIComponent(normalizedId)}/main-image/`,
    { method: 'DELETE' },
    DEFAULT_TIMEOUT,
  );
};

/** Captured owner/view lifetime. onDispatch is a notification, not a guard. */
export type ImageUploadScope = { isCurrent: () => boolean; onDispatch?: () => void };
export const uploadImage = async (
  data: FormData,
  /** Доля отправленного тела 0–1 (не проценты); на web включает XHR-ветку со сторожем простоя. */
  onProgress?: (fraction: number) => void,
  scope?: ImageUploadScope,
  responseMode?: 'strict',
): Promise<{
  data?: { url?: string };
  url?: string;
  [key: string]: unknown;
}> => {
  // Capture before the first asynchronous credential read. No guest or
  // unresolved owner is eligible for a scoped upload.
  const ownerScope = scope ? (() => {
    if (!scope.isCurrent()) throw authTransitionAbort();
    const captured = captureCatalogMatchScope();
    if (!captured.owner) throw authTransitionAbort();
    return captured;
  })() : null;
  const requireCurrentScope = () => {
    if (scope && !scope.isCurrent()) throw authTransitionAbort();
    ownerScope?.assertCurrent();
  };
  requireCurrentScope();
  await requireAuthCredential();
  requireCurrentScope();

  if (typeof File !== 'undefined' && data instanceof FormData) {
    const file = data.get('file');
    if (file instanceof File) {
      const validation = validateImageFile(file);
      if (!validation.valid) {
        throw new Error(validation.error || i18nT('errorsStatic:api.misc.fileValidationFailed'));
      }
    }
  }

  // Use apiClient upload helper so 401 triggers refresh+retry.
  // AND-15: Pass onProgress for XHR-based progress tracking.
  const result = scope && ownerScope?.owner
    ? await apiClient.uploadFormDataWithProgress<unknown>('/upload', data, onProgress, 'POST', UPLOAD_TIMEOUT, {
        retryTransient: false, retryAuth: false, expectedOwner: ownerScope.owner,
        assertCurrent: requireCurrentScope, beforeDispatch: scope.onDispatch,
      })
    : await apiClient.uploadFormDataWithProgress<unknown>('/upload', data, onProgress, 'POST', UPLOAD_TIMEOUT);
  requireCurrentScope();
  const strict = scope && responseMode === 'strict';
  if (typeof result === 'string') {
    const rawText = result.trim();
    if (!rawText) return { ok: true };
    try {
      const parsed = JSON.parse(rawText) as unknown;
      if (strict && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) return { ok: false };
      return parsed && typeof parsed === 'object'
        ? { ok: true, ...(parsed as Record<string, unknown>) }
        : { ok: true };
    } catch {
      // A malformed JSON envelope is not a legacy plain path response.
      if (strict && /^[{["]/.test(rawText)) return { ok: false };
      return { ok: true, url: rawText };
    }
  }
  if (strict && (!result || typeof result !== 'object' || Array.isArray(result))) return { ok: false };
  return result && typeof result === 'object'
    ? { ok: true, ...(result as Record<string, unknown>) }
    : { ok: true };
};

export interface GalleryReorderImage {
  id: number;
  url: string;
  order: number;
  caption?: string;
}

export interface GalleryCaptionResponse {
  id: number;
  caption: string;
  url?: string;
  order?: number;
}

export const updateGalleryCaption = async (
  imageId: string | number,
  caption: string,
  signal?: AbortSignal,
): Promise<GalleryCaptionResponse> => {
  await requireAuthCredential();

  const numericImageId = Number(imageId);
  if (!Number.isInteger(numericImageId) || numericImageId <= 0) {
    throw new Error(i18nT('errorsStatic:api.misc.invalidImageId'));
  }

  const normalizedCaption = String(caption ?? '').trim();
  if (normalizedCaption.length > 500) {
    throw new Error(i18nT('errorsStatic:api.misc.captionTooLong'));
  }

  return await apiClient.request<GalleryCaptionResponse>(
    `/gallery/${numericImageId}/`,
    {
      method: 'PATCH',
      body: JSON.stringify({ caption: normalizedCaption }),
      signal,
    },
    DEFAULT_TIMEOUT,
  );
};

export const reorderGallery = async (
  travelId: string | number,
  imageIds: Array<string | number>,
  signal?: AbortSignal,
): Promise<{ gallery: GalleryReorderImage[] }> => {
  await requireAuthCredential();

  const numericTravelId = Number(travelId);
  if (!Number.isInteger(numericTravelId) || numericTravelId <= 0) {
    throw new Error(i18nT('errorsStatic:api.misc.invalidTravelId'));
  }

  const numericImageIds = Array.from(
    new Set(
      imageIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  );
  if (numericImageIds.length === 0) {
    return { gallery: [] };
  }

  return await apiClient.request<{ gallery: GalleryReorderImage[] }>(
    '/gallery/reorder/',
    {
      method: 'PATCH',
      body: JSON.stringify({ travel_id: numericTravelId, image_ids: numericImageIds }),
      signal,
    },
    DEFAULT_TIMEOUT,
  );
};

export const deleteImage = async (imageId: string) => {
  await requireAuthCredential();

  try {
    return await apiClient.delete<unknown>(`/gallery/${encodeURIComponent(imageId)}/`, DEFAULT_TIMEOUT);
  } catch (error) {
    // Preserve previous behavior: non-204 is treated as "Ошибка удаления изображения"
    if (typeof ApiError === 'function' && error instanceof ApiError) {
      throw error;
    }
    throw new Error(i18nT('errorsStatic:api.misc.imageDeleteFailed'));
  }
};

export interface CreatedPointCategory {
  id: number;
  name: string;
}

/**
 * Создание пользовательской категории точки маршрута (TravelCategoryAddress).
 *
 * Используется только под фиче-флагом EXPO_PUBLIC_POINT_CATEGORY_CREATE
 * (см. config/featureFlags.ts) — бэкенд-эндпоинт заведён тикетом #633 и пока
 * может отсутствовать. Контракт: POST { name } -> { id, name }. Числовой id
 * обязателен — точка сохраняется через categories.set([id]) на апсерте travel.
 */
export const createPointCategory = async (
  rawName: string,
  signal?: AbortSignal,
): Promise<CreatedPointCategory> => {
  await requireAuthCredential();

  const sanitized = sanitizeInput(String(rawName ?? ''));
  const name = (typeof sanitized === 'string' ? sanitized : String(rawName ?? '')).trim().slice(0, 255);
  if (name.length < 2) {
    throw new Error(i18nT('errorsStatic:api.misc.categoryNameTooShort'));
  }

  let result: { id?: number | string; name?: string } | null;
  try {
    result = await apiClient.request<{ id?: number | string; name?: string }>(
      '/categoryTravelAddress/',
      { method: 'POST', body: JSON.stringify({ name }), signal },
      DEFAULT_TIMEOUT,
    );
  } catch (error) {
    // #4232: категория глобальная — создаёт её только персонал, остальным 403.
    // Вместо сырого «Forbidden» — объяснение и путь: выбрать из списка.
    if (typeof ApiError === 'function' && error instanceof ApiError && error.status === 403) {
      throw new Error(i18nT('errorsStatic:api.misc.categoryCreateForbidden'));
    }
    throw error;
  }

  const id = Number(result?.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(i18nT('errorsStatic:api.misc.invalidCategoryResponse'));
  }

  return { id, name: typeof result?.name === 'string' && result.name.trim() ? result.name : name };
};

// Native HTTP caches ignore reload; _fresh bypasses proxy/application caches
// while the explicit lang parameter keeps each locale in its own cache key.
const withCacheBuster = (url: string): string =>
  `${url}${url.includes('?') ? '&' : '?'}_fresh=${Date.now()}`;

export const fetchFilters = async (
  options?: { signal?: AbortSignal; throwOnError?: boolean; forceRefresh?: boolean; lang?: string },
): Promise<FilterDictionaries> => {
  const locale = resolveSupportedLocale([options?.lang ?? getActiveLocale()]);
  const url = `${GET_FILTERS}?lang=${locale}`;
  try {
    const res = await fetchWithTimeout(
      options?.forceRefresh ? withCacheBuster(url) : url,
      {
        signal: options?.signal,
        credentials: 'omit', // Public taxonomy is identical for every owner.
        // Web reload and the shared _fresh parameter preserve forced refresh.
        ...(options?.forceRefresh ? { cache: 'reload' as RequestCache } : null),
      },
      DEFAULT_TIMEOUT,
    );
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: ${res.statusText}`);
      if (options?.throwOnError) throw err;
      return EMPTY_FILTER_DICTIONARIES;
    }
    const parsed = await safeJsonParse<unknown>(res);
    return normalizeFilterDictionaries(parsed);
  } catch (e: unknown) {
    devError('Error fetching filters:', e);
    if (isAbortError(e)) {
      throw e;
    }
    if (options?.throwOnError) throw e;
    return EMPTY_FILTER_DICTIONARIES;
  }
};

export const fetchFiltersCountry = async (
  options?: { signal?: AbortSignal; throwOnError?: boolean }
): Promise<FilterCountryOption[]> => {
  try {
    const res = await fetchWithTimeout(GET_FILTERS_COUNTRY, { signal: options?.signal, credentials: 'omit' }, DEFAULT_TIMEOUT);
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: ${res.statusText}`);
      if (options?.throwOnError) throw err;
      return [];
    }
    const parsed = await safeJsonParse<unknown>(res);
    return normalizeFilterCountries(parsed);
  } catch (e: unknown) {
    devError('Error fetching filters country:', e);
    if (isAbortError(e)) {
      throw e;
    }
    if (options?.throwOnError) throw e;
    return [];
  }
};

export const fetchAllCountries = async (
  options?: { signal?: AbortSignal; throwOnError?: boolean }
): Promise<FilterCountryOption[]> => {
  try {
    const res = await fetchWithTimeout(GET_ALL_COUNTRY, { signal: options?.signal, credentials: 'omit' }, DEFAULT_TIMEOUT);
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: ${res.statusText}`);
      if (options?.throwOnError) throw err;
      return [];
    }
    const parsed = await safeJsonParse<unknown>(res);
    return normalizeFilterCountries(parsed);
  } catch (e: unknown) {
    devError('Error fetching all countries:', e);
    if (isAbortError(e)) {
      throw e;
    }
    if (options?.throwOnError) throw e;
    return [];
  }
};

export const sendFeedback = async (
  name: string,
  email: string,
  message: string,
  // Экран, с которого человек перешёл в контакты (#3284). Бэкенд покажет его в
  // письме после #3283; до выката неизвестное поле сериализатор игнорирует.
  pageUrl?: string | null
): Promise<string> => {
  const sanitizedName = sanitizeInput(name.trim());
  const sanitizedEmail = sanitizeInput(email.trim());
  const sanitizedMessage = sanitizeInput(message.trim());

  if (!sanitizedName || !sanitizedEmail || !sanitizedMessage) {
    throw new Error(i18nT('errorsStatic:api.misc.allFieldsRequired'));
  }

  try {
    const res = await fetchWithTimeout(SEND_FEEDBACK, {
      ...publicPostInit(),
      body: JSON.stringify({
        name: sanitizedName,
        email: sanitizedEmail,
        message: sanitizedMessage,
        ...(pageUrl ? { page_url: pageUrl } : {}),
      }),
    }, DEFAULT_TIMEOUT);

    const json = await safeJsonParse<
      | string
      | {
          email?: string[];
          name?: string[];
          message?: string[] | string;
          detail?: string;
        }
    >(res, {});

    if (!res.ok) {
      const payload = typeof json === 'string' ? null : json;
      const firstError = res.status === 451
        ? i18nT('errorsStatic:api.misc.feedbackUnavailable')
        : localizeBackendFieldError(payload?.email) ||
          localizeBackendFieldError(payload?.name) ||
          localizeBackendFieldError(payload?.message) ||
          localizeBackendFieldError(payload?.detail) ||
          localizeBackendFieldError(json) ||
          i18nT('errorsStatic:api.misc.sendFailed');
      throw new Error(firstError);
    }

    const responseMessage = typeof json === 'string'
      ? json
      : (typeof json?.message === 'string' ? json.message : undefined);
    return responseMessage === undefined || responseMessage === 'Сообщение успешно отправлено'
      ? i18nT('errorsStatic:api.misc.messageSent')
      : responseMessage;
  } catch (e: unknown) {
    if (__DEV__) {
      console.error('Ошибка при отправке обратной связи:', e);
    }
    throw new Error(getErrorMessage(e, i18nT('errorsStatic:api.misc.messageSendFailed')));
  }
};

export type SubscribeSource = 'home' | 'article' | 'footer' | 'quest' | 'scenario' | string;

export interface SubscribeResult {
  ok: boolean;
  /**
   * `sent` (#2317): адрес уже подписан и подтверждён, а квест со страницы формы
   * бэк отправил на почту сразу, без нового подтверждения.
   * `pending` (#2395): адрес уже ждёт подтверждения по ссылке из письма.
   */
  status: 'created' | 'exists' | 'sent' | 'pending';
  /**
   * Только для `pending`: `true` — этот запрос поставил новое письмо
   * подтверждения, `false` — действует пауза и письмо ушло раньше.
   */
  confirmation_resent?: boolean;
}

export interface SubscribeEmailConsent {
  granted: true;
  version: string;
}

// Public email lead subscription (growth forms on home/articles). Backend BE-3:
// POST /api/subscribe/ -> 201 {ok,status:"created"} | 200 {ok,status:"exists"|"sent"}
// | 200 {ok,status:"pending",confirmation_resent:boolean} | 400 {email:[...]}
// | 429 (scoped throttle). No auth required. Unknown status -> "created".
export const subscribeEmail = async (
  email: string,
  source: SubscribeSource,
  pageUrl?: string,
  consent?: SubscribeEmailConsent,
): Promise<SubscribeResult> => {
  const sanitizedEmail = sanitizeInput(email.trim());
  const consentVersion = typeof consent?.version === 'string' ? consent.version.trim() : '';
  const hasExplicitConsent = consent?.granted === true && consentVersion.length > 0;

  if (!sanitizedEmail) {
    throw new Error(i18nT('errorsStatic:api.misc.emailRequired'));
  }

  try {
    const res = await fetchWithTimeout(
      SUBSCRIBE_EMAIL,
      {
        ...publicPostInit(),
        body: JSON.stringify({
          email: sanitizedEmail,
          source,
          ...(pageUrl ? { page_url: pageUrl } : {}),
          ...(hasExplicitConsent
            ? { consent: true, consent_version: consentVersion }
            : {}),
        }),
      },
      DEFAULT_TIMEOUT
    );

    const json = await safeJsonParse<{
      ok?: boolean;
      status?: string;
      confirmation_resent?: unknown;
      email?: string[];
      source?: string[];
      detail?: string;
    }>(res, {});

    if (!res.ok) {
      const firstError =
        localizeBackendFieldError(json?.email) ||
        localizeBackendFieldError(json?.source) ||
        localizeBackendFieldError(json?.detail) ||
        (res.status === 429
          ? i18nT('errorsStatic:api.misc.tooManyAttempts')
          : i18nT('errorsStatic:api.misc.subscriptionFailed'));
      throw new Error(firstError);
    }

    const status: SubscribeResult['status'] =
      json?.status === 'exists' || json?.status === 'sent' || json?.status === 'pending'
        ? json.status
        : 'created';
    return {
      ok: Boolean(json?.ok ?? true),
      status,
      ...(status === 'pending' && typeof json?.confirmation_resent === 'boolean'
        ? { confirmation_resent: json.confirmation_resent }
        : {}),
    };
  } catch (e: unknown) {
    if (__DEV__) {
      console.error('Ошибка при оформлении подписки:', e);
    }
    throw new Error(getErrorMessage(e, i18nT('errorsStatic:api.misc.subscriptionFailedShort')));
  }
};

export const sendAIMessage = async (inputText: string) => {
  const validation = validateAIMessage(inputText);
  if (!validation.valid) {
    throw new Error(validation.error || i18nT('errorsStatic:api.misc.invalidMessage'));
  }

  try {
    const response = await fetchWithTimeout(SEND_AI_QUESTION, {
      ...publicPostInit(),
      body: JSON.stringify({ message: inputText.trim() }),
    }, LONG_TIMEOUT);
    
    if (!response.ok) {
      throw new Error(`AI request failed: ${response.statusText}`);
    }
    
    const responseData = await safeJsonParse<unknown>(response);
    return responseData;
  } catch (error) {
    if (__DEV__) {
      console.error('Ошибка:', error);
    }
    throw error;
  }
};
