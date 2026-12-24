import { unwrapWeservImageUrl } from '@/utils/weservImageUrl';
import { hasWebLocation } from '@/utils/hasWebLocation';

export const isPrivateOrLocalHost = (host: string): boolean => {
  const normalized = String(host || '').trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === 'localhost' || normalized === '127.0.0.1') return true;
  if (/^10\./.test(normalized)) return true;
  if (/^192\.168\./.test(normalized)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(normalized)) return true;
  return false;
};

const shouldUpgradeAbsoluteUrlToHttps = (parsed: URL): boolean => {
  const host = String(parsed.hostname || '').trim().toLowerCase();
  if (!host || isPrivateOrLocalHost(host)) return false;
  if (host === 'metravel.by' || host.endsWith('.metravel.by')) return true;

  try {
    if (
      typeof window !== 'undefined' &&
      window.location?.protocol === 'https:' &&
      window.location.hostname &&
      host === String(window.location.hostname).trim().toLowerCase()
    ) {
      return true;
    }
  } catch {
    // noop
  }

  try {
    const apiBase = String(process.env.EXPO_PUBLIC_API_URL || '').trim();
    if (!apiBase) return false;
    const apiUrl = new URL(apiBase);
    return apiUrl.protocol === 'https:' && host === String(apiUrl.hostname || '').trim().toLowerCase();
  } catch {
    return false;
  }
};

export const normalizeAbsoluteMediaUrl = (url: string): string => {
  let result = url.trim();
  const lower = result.toLowerCase();
  let didFixDoubleHost = false;

  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    const secondHttp = lower.indexOf('http://', 1);
    const secondHttps = lower.indexOf('https://', 1);
    const secondProtocolIndex = [secondHttp, secondHttps]
      .filter((index) => index > 0)
      .sort((a, b) => a - b)[0];

    if (typeof secondProtocolIndex === 'number') {
      const protocolEnd = lower.indexOf('://') + 3;
      const firstSlashAfterHost = lower.indexOf('/', protocolEnd);
      if (firstSlashAfterHost === -1 || secondProtocolIndex < firstSlashAfterHost) {
        result = result.slice(secondProtocolIndex);
        didFixDoubleHost = true;
      }
    }
  }

  if (didFixDoubleHost && result.includes('.s3.amazonaws.com/') && result.includes('X-Amz-Signature=')) {
    const urlObj = new URL(result);
    urlObj.searchParams.delete('X-Amz-Algorithm');
    urlObj.searchParams.delete('X-Amz-Credential');
    urlObj.searchParams.delete('X-Amz-Date');
    urlObj.searchParams.delete('X-Amz-Expires');
    urlObj.searchParams.delete('X-Amz-SignedHeaders');
    urlObj.searchParams.delete('X-Amz-Signature');
    result = urlObj.toString();
  }

  if (/^http:\/\//i.test(result)) {
    try {
      const parsed = new URL(result);
      if (shouldUpgradeAbsoluteUrlToHttps(parsed)) {
        parsed.protocol = 'https:';
        result = parsed.toString();
      }
    } catch {
      return result;
    }
  }

  return result;
};

const MEDIA_ROUTE_ROOT = /(?:^|\/)(address-image|travel-image|travel-description-image|gallery|uploads|media)\/?$/i;

/**
 * `true` для значения, которое указывает на корень медиа-роута без ключа
 * (`https://metravel.by/address-image/`).
 *
 * Сериализатор бэка склеивает `base_url + ''`, когда у точки/записи картинки
 * нет вовсе, поэтому клиент получает строку, считает её изображением и
 * гарантированно ловит 404 на каждую отрисовку (#1182: 6 точек маршрута).
 * Пустое значение здесь тоже «невалидно» — вызывающий код в обоих случаях
 * показывает штатный плейсхолдер.
 */
export const isBareMediaEndpointUrl = (value?: string | null): boolean => {
  const candidate = String(value ?? '').trim();
  if (!candidate) return true;

  // Дешёвый отсев: вызывается на каждую медиа-ссылку списка, поэтому реальные
  // файлы уходят одним regex, без построения `URL`.
  const rawPath = candidate.split('?')[0].split('#')[0];
  if (!MEDIA_ROUTE_ROOT.test(rawPath)) return false;

  // Подтверждаем по pathname: так `https://host/x.jpg?src=/gallery/` и хост,
  // совпавший с именем роута, не превращаются в ложное срабатывание.
  try {
    return MEDIA_ROUTE_ROOT.test(new URL(candidate).pathname);
  } catch {
    // Относительный путь или не-URL: строка выше и есть pathname.
    return true;
  }
};

export const normalizeMediaUrl = (url?: string | null): string => {
  if (isBareMediaEndpointUrl(url)) return '';
  const safeUrl = normalizeAbsoluteMediaUrl(String(url).trim());

  // Data/blob stay as-is
  if (/^(data:|blob:)/i.test(safeUrl)) return safeUrl;

  const baseRaw =
    process.env.EXPO_PUBLIC_API_URL ||
    (hasWebLocation() ? window.location.origin : '');

  const hostWithoutApi = baseRaw.replace(/\/+$/, '').replace(/\/api$/i, '');
  const prefix = hostWithoutApi || baseRaw.replace(/\/+$/, '');

  // Backend serializers can accidentally expose their private media origin.
  // Route those paths through the configured public/API origin instead of
  // asking the browser to reach a LAN address directly.
  if (/^https?:\/\//i.test(safeUrl)) {
    try {
      const sourceUrl = new URL(safeUrl);
      if (prefix && isPrivateOrLocalHost(sourceUrl.hostname)) {
        const targetOrigin = new URL(prefix).origin;
        if (targetOrigin && targetOrigin !== sourceUrl.origin) {
          return new URL(
            `${sourceUrl.pathname}${sourceUrl.search}${sourceUrl.hash}`,
            `${targetOrigin}/`,
          ).toString();
        }
      }
    } catch {
      return safeUrl;
    }
    return safeUrl;
  }

  // Relative URLs: prefix with backend host (without /api)

  if (prefix) {
    return `${prefix}${safeUrl.startsWith('/') ? '' : '/'}${safeUrl}`;
  }

  return safeUrl;
};

// Legacy-ключи бакета обслуживает первопартийный `/media-resize/…`: в
// `GET /api/media/proxy-contract` (v4) это `route_behavior.legacy_upload`
// (`/media-resize/uploads/`, класс `uploads/**`) и `legacy_conversion`
// (`/media-resize/legacy/`, класс `**/conversions/**`). Оба объявлены
// `default_mode: transform`, то есть режут по той же лестнице ширин.
//
// Пока в телах статей лежат прямые ссылки на бакет, картинка приезжает мастером
// мимо лестницы (замер 2026-08-02: `uploads/1591620319350_original.jpg` — 141 354 B
// с S3 против 7 820 B на `?w=320`) и держит открытым анонимный `s3:GetObject`
// (#1176, #1172, #1187).
//
// Классы без legacy-роута сюда не попадают намеренно: `**/responsive-images/**`
// удалён целиком в #1157, а плоский корень бакета живёт под family-роутами.
const LEGACY_STORAGE_BUCKET = 'metravelprod';
const S3_VIRTUAL_HOST = /^([a-z0-9.-]+)\.s3(?:[.-][a-z0-9-]+)*\.amazonaws\.com$/i;
const S3_PATH_STYLE_HOST = /^s3(?:[.-][a-z0-9-]+)*\.amazonaws\.com$/i;
const LEGACY_IMAGE_EXTENSIONS = new Set(['gif', 'heic', 'heif', 'jpeg', 'jpg', 'png', 'webp']);
const LEGACY_SIGNATURE_QUERY_PARAM =
  /^(?:x-amz-.+|awsaccesskeyid|signature|expires|policy|key-pair-id)$/i;

/**
 * Первопартийные media-роуты — публичные алиасы того же бакета: путь после имени
 * роута и есть storage key (`/travel-image/682/conversions/x.webp` →
 * `682/conversions/x.webp`).
 *
 * Нужны, чтобы отличить наш family-роут от прямой ссылки в бакет: у первого
 * conversion-ключи адресуются штатно, второй переписывается (#1204).
 */
const FIRST_PARTY_MEDIA_ROUTE =
  /^\/(?:gallery|travel-image|travel-description-image|address-image)\/(.+)$/i;

/**
 * База для разбора корне-относительных путей. Реального запроса по ней не бывает:
 * `toLegacyResizePath` возвращает путь, а origin приклеивает вызывающий код.
 */
const RELATIVE_URL_SENTINEL_HOST = 'relative.first-party.invalid';
const RELATIVE_URL_BASE = `https://${RELATIVE_URL_SENTINEL_HOST}`;

/** Хост, за которым стоит наш backend: прод, настроенный API-origin, страница, dev-LAN. */
const isFirstPartyMediaHost = (hostname: string): boolean => {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return true;
  if (host === RELATIVE_URL_SENTINEL_HOST) return true;
  if (host === 'metravel.by' || host.endsWith('.metravel.by')) return true;
  if (isPrivateOrLocalHost(host)) return true;

  try {
    if (
      typeof window !== 'undefined' &&
      window.location?.hostname &&
      host === String(window.location.hostname).trim().toLowerCase()
    ) {
      return true;
    }
  } catch {
    // noop
  }

  try {
    const apiBase = String(process.env.EXPO_PUBLIC_API_URL || '').trim();
    if (!apiBase) return false;
    return host === String(new URL(apiBase).hostname || '').trim().toLowerCase();
  } catch {
    return false;
  }
};

/**
 * Ключ объекта в бакете и то, каким адресом он пришёл.
 *
 * Различие несущее: прямую ссылку на бакет переписывать обязательно (S3 не
 * понимает `?w=` и отдаёт мастер), а первопартийный family-роут обслуживает
 * ту же производную сам — см. `toLegacyResizePath`.
 */
type LegacyStorageKey = { key: string; viaFirstPartyRoute: boolean };

/** Ключ объекта в нашем бакете, если URL ведёт именно туда. */
const extractLegacyStorageKey = (parsed: URL): LegacyStorageKey | null => {
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.replace(/^\/+/, '');
  if (!path) return null;

  const virtualHost = host.match(S3_VIRTUAL_HOST);
  if (virtualHost && virtualHost[1].toLowerCase() === LEGACY_STORAGE_BUCKET)
    return { key: path, viaFirstPartyRoute: false };

  if (S3_PATH_STYLE_HOST.test(host)) {
    const [bucket, ...rest] = path.split('/');
    if (bucket.toLowerCase() === LEGACY_STORAGE_BUCKET && rest.length)
      return { key: rest.join('/'), viaFirstPartyRoute: false };
  }

  const firstParty = FIRST_PARTY_MEDIA_ROUTE.exec(parsed.pathname);
  if (firstParty && isFirstPartyMediaHost(host))
    return { key: firstParty[1], viaFirstPartyRoute: true };

  return null;
};

const parseSupportedLegacyImageKey = (key: string): string[] | null => {
  let decodedKey: string;
  try {
    decodedKey = decodeURIComponent(key);
  } catch {
    return null;
  }
  if (!decodedKey || decodedKey.includes('\\') || decodedKey.includes('\0')) return null;

  const parts = decodedKey.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return null;

  const extension = parts[parts.length - 1].split('.').pop()?.toLowerCase() ?? '';
  return LEGACY_IMAGE_EXTENSIONS.has(extension) ? parts : null;
};

const isLegacyUploadKey = (parts: string[]): boolean => parts[0] === 'uploads' && parts.length > 1;

const isLegacyConversionKey = (parts: string[]): boolean => {
  const conversionIndex = parts.indexOf('conversions');
  return (
    conversionIndex > 0 &&
    conversionIndex === parts.lastIndexOf('conversions') &&
    conversionIndex < parts.length - 1 &&
    !parts.includes('responsive-images') &&
    !parts[0].includes(':')
  );
};

/**
 * Путь нашего legacy-роута для прямой ссылки на бакет, иначе `null`.
 *
 * Возвращается именно путь, а не абсолютный URL: origin у вызывающих модулей
 * разный (`imageProxy` берёт его из `EXPO_PUBLIC_API_URL`, трансформация тела
 * статьи — из первопартийного хоста), и склеивание origin в одном месте
 * ломало бы одну из двух веток.
 *
 * Conversion-ключи ЗА FAMILY-РОУТОМ больше не переписываются (#1204). Временный
 * rewrite закрывал две дыры, и обе закрыты на бэкенде:
 *   - `source_passthrough`/`no-store` на family-роутах — снят в #1195/#1201/#1168;
 *     проба прода 15.09.2026 на `travel-image`, `gallery`, `address-image`
 *     (`w=320/800/1600`) даёт 200 `stored-derivative`, `immutable` и SHA-256,
 *     совпадающий с `/media-resize/legacy/<тот же ключ>` побайтно;
 *   - мимо кэша nginx (`X-Cache-Status "BYPASS"` литералом) — снят в #1920;
 *     та же проба даёт `MISS → HIT → HIT` на всех трёх семействах.
 *
 * Прямая ссылка на бакет переписывается по-прежнему: S3 не понимает `?w=` и
 * отдаёт мастер целиком. Класс `uploads/**` остаётся на `/media-resize/` — у
 * него durable-производных нет вовсе (см. `isLegacyUploadResizeUrl`).
 */
export const toLegacyResizePath = (url: string): string | null => {
  const value = String(url || '').trim();
  if (!value || /^(data:|blob:)/i.test(value)) return null;

  let parsed: URL;
  try {
    const htmlDecoded = value.replace(/&amp;/gi, '&');
    const absoluteValue = htmlDecoded.startsWith('//') ? `https:${htmlDecoded}` : htmlDecoded;
    const unwrapped = unwrapWeservImageUrl(normalizeAbsoluteMediaUrl(absoluteValue));
    const normalized = normalizeAbsoluteMediaUrl(unwrapped);
    // Манифест и разметка отдают медиа и корне-относительным путём. Возвращаем мы
    // тоже путь, поэтому base нужен только для разбора и в результат не течёт; его
    // хост — sentinel, который `isFirstPartyMediaHost` знает как «наш».
    parsed = normalized.startsWith('/')
      ? new URL(normalized, RELATIVE_URL_BASE)
      : new URL(normalized);
  } catch {
    return null;
  }

  const storageKey = extractLegacyStorageKey(parsed);
  if (!storageKey) return null;
  const { key, viaFirstPartyRoute } = storageKey;
  const keyParts = parseSupportedLegacyImageKey(key);
  if (!keyParts) return null;

  // Подписанные ссылки адресуют S3, а не наш роут: подпись после переписывания
  // бессмысленна и только плодит cache-key.
  const search = new URLSearchParams(parsed.search);
  Array.from(search.keys())
    .filter((param) => LEGACY_SIGNATURE_QUERY_PARAM.test(param))
    .forEach((param) => search.delete(param));
  const query = search.toString();
  const suffix = query ? `?${query}` : '';

  if (isLegacyUploadKey(keyParts)) return `/media-resize/${key}${suffix}`;
  // Conversion-ключ переписывается только когда пришёл прямой ссылкой на бакет.
  // За family-роутом он уже адресован штатно — см. заголовок функции.
  if (!viaFirstPartyRoute && isLegacyConversionKey(keyParts))
    return `/media-resize/legacy/${key}${suffix}`;

  return null;
};

/**
 * URL ведёт прямо в наш S3-бакет, минуя первопартийный роут.
 *
 * Нужен там, где адрес приходит извне и его нельзя использовать как есть: бакет
 * не понимает `?w=` и отдаёт мастер (замер 2026-08-02:
 * `uploads/1591620319350_original.jpg` — 141 354 B против 7 820 B на `?w=320`
 * через свой роут). Готовые URL манифеста тела статьи для legacy-класса именно
 * такие, поэтому они отбраковываются, а не подставляются в разметку (#1256).
 */
export const isLegacyStorageBucketUrl = (url: string): boolean => {
  const value = String(url || '').trim();
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const host = new URL(value).hostname.toLowerCase();
    return S3_VIRTUAL_HOST.test(host) || S3_PATH_STYLE_HOST.test(host);
  } catch {
    return false;
  }
};

/** Первый сегмент пути — имя ownership-семейства (`/address-image/…`). */
const FAMILY_ROUTE_SEGMENT = /^\/([a-z-]+)\//i;

/**
 * Семейство исходного URL. Считается по адресу **до** rewrite на legacy-роут:
 * после него путь выглядит как `/media-resize/legacy/355/conversions/…`, где
 * первый сегмент ключа — id записи, а не роут, и профиль определить уже нельзя.
 *
 * Ограничения профиля при этом никуда не деваются: замер прода 2026-08-04,
 * `address-image/15601/conversions/…webp` (профиль `routePoint`, мастер 1200,
 * верхняя производная 960) — `w=800` и `w=960` → 200, `w=1600` → **400**.
 * Поэтому лестницу нельзя брать по слоту-потребителю, её надо ещё и клэмпить
 * по семейству источника.
 */
export const familyRouteOfMediaUrl = (value: string): string | undefined => {
  const raw = String(value || '').trim();
  if (!raw) return undefined;
  try {
    const pathname = raw.startsWith('/') ? raw : new URL(raw).pathname;
    return FAMILY_ROUTE_SEGMENT.exec(pathname)?.[1]?.toLowerCase();
  } catch {
    return undefined;
  }
};

/**
 * Адрес обслуживает legacy-роут прокси (`/media-resize/**`).
 *
 * Единственный класс, который режет в МОМЕНТ запроса, поэтому только он понимает
 * `q`/`fit`. У durable-семейств вариант уже нарезан профилем: присланные
 * параметры бэкенд игнорирует (замер прода 2026-08-09 — все их формы дают
 * байт-в-байт один ответ), но каждый набор был бы отдельной записью в кэше nginx
 * и в браузерном.
 *
 * Потребители: трансформация тела статьи и SSG-генератор (через зеркало
 * `isLegacyResizeRoutePath` в `scripts/lib/readerMediaUrl.js`). `optimizeImageUrl`
 * сюда НЕ переведён намеренно: он считает по своему, более узкому
 * `LEGACY_RESIZE_PREFIX` (`/media-resize/(uploads|legacy)/`), и перевод менял бы
 * его поведение попутной правкой. Сегодня они эквивалентны — других роутов под
 * `/media-resize/` не существует, — но это совпадение, а не общий источник.
 */
export const isLegacyResizeRouteUrl = (url: string): boolean => {
  const value = String(url || '').trim();
  if (!value) return false;
  try {
    return /^\/media-resize\//i.test(new URL(value, RELATIVE_URL_BASE).pathname);
  } catch {
    return false;
  }
};

/**
 * Путь ведёт в legacy-класс `uploads/**` — единственный без durable-производных.
 *
 * Отделён от `/media-resize/legacy/` намеренно: у conversion-ключей производные
 * забэкфиллены и вся лестница отвечает 200 `stored-derivative` (замер прода
 * 2026-08-04, `legacy/5741/…-detail_hd.jpg`: w=320…1600 → 200). У класса
 * `uploads/**` производных нет ни на одной ступени, и он держится на объявленной
 * proxy-contract v16 политике `missing_derivative: v1_then_master_no_transform`:
 * ответ приходит, но это мастер целиком с `no-store` (замер 2026-09-04,
 * `uploads/1620061579IMG_6533.JPG`: w=320…1600 → 200, 190 060 B на каждой
 * ступени). Отсюда единственная ширина класса — см. `LEGACY_UPLOAD_FIXED_WIDTH`.
 */
export const isLegacyUploadResizeUrl = (url: string): boolean => {
  const value = String(url || '').trim();
  if (!value) return false;
  try {
    return /^\/media-resize\/uploads\//i.test(new URL(value, RELATIVE_URL_BASE).pathname);
  } catch {
    return false;
  }
};

/**
 * Origin, к которому вызывающий код должен приклеить путь из `toLegacyResizePath`.
 *
 * Ссылку на бакет обслуживает наш backend, поэтому для неё origin берётся из
 * конфигурации (возвращаем `null` — решает caller). А первопартийный URL уже
 * адресует нужный хост: подмена его на `EXPO_PUBLIC_API_URL` увела бы картинки
 * на другой хост, чем остальная страница, и разошлась бы с SSG-разметкой.
 */
export const resolveLegacyResizeOrigin = (url: string): string | null => {
  const value = String(url || '').trim();
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    if (S3_VIRTUAL_HOST.test(host) || S3_PATH_STYLE_HOST.test(host)) return null;
    return isFirstPartyMediaHost(host) ? parsed.origin : null;
  } catch {
    return null;
  }
};

export const normalizeAvatarUrl = (url?: unknown): string => {
  const value = String(url ?? '').trim();
  if (!value) return '';
  const lower = value.toLowerCase();
  if (lower === 'null' || lower === 'undefined') return '';
  return normalizeMediaUrl(value);
};


/** Auth and profile API share the media URL policy, with null for missing avatars. */
export const normalizeAvatar = (raw: unknown): string | null => normalizeAvatarUrl(raw) || null;

/** One candidate for the legacy /api media route. Never transplant paths or
 * signed query parameters from an external origin. The caller still owns
 * retry order/budget and must first attempt its original URL. */
export function buildApiPrefixedUrl(value: string, apiBase?: string): string | null {
  try {
    const baseRaw = apiBase ?? (process.env.EXPO_PUBLIC_API_URL || (hasWebLocation() ? window.location.origin : ''));
    if (!/\/api\/?$/i.test(baseRaw) || !value.trim()) return null;
    const base = new URL(baseRaw);
    if (!/^https?:$/.test(base.protocol) || base.username || base.password) return null;
    const apiOrigin = baseRaw.replace(/\/api\/?$/i, '');
    const parsed = new URL(value, apiOrigin);
    if (parsed.protocol !== base.protocol || parsed.origin !== base.origin || parsed.username || parsed.password) return null;
    if (/^\/api(?:\/|$)/i.test(parsed.pathname)) return null;
    const prefix = base.pathname.replace(/\/$/, '');
    if (parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`)) return null;
    return `${apiOrigin}/api${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}
