import { apiClient } from './client';
import { decodeImportCommit, decodeImportPreview } from './pointImportCodec';
import { usesWebCookieAuth } from '@/utils/authPlatform';
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest';
import {
  isPointRetryReceipt,
  type PointRetryReceipt,
  type ImportedPoint,
  type UserPointPin,
  type ImportPointsResult,
  type ImportPreviewResult,
  type DedupePolicy,
  type PointFilters,
  type RouteRequest,
  type RouteResponse,
  type RecommendationRequest,
  type RecommendationResponse,
} from '@/types/userPoints';
import type { DocumentPickerAsset } from 'expo-document-picker';
import { translate as i18nT } from '@/i18n';
import type { PaginatedPage } from '@/utils/fetchAllPages';

type FileInput = File | DocumentPickerAsset;

export interface ImportOptions {
  dedupePolicy?: DedupePolicy;
  defaultColor?: string;
  defaultStatus?: string;
  assertCurrent?: () => void;
}

 const USER_POINTS_LIST_TIMEOUT_MS = 30000;

/**
 * Серверный потолок страницы `/api/user-points/` (`UserPointPaginator.max_page_size`,
 * #752). Просить больше бессмысленно: ответ всё равно урежется до 200, а клиент,
 * не сверивший длину с `count`, молча потеряет хвост (#1706).
 */
/** Потолок `ids=` за один запрос (контракт #3172). */
export const USER_POINTS_IDS_MAX = 200;

const ORDERING_BY_SORT_KEY: Record<string, string> = {
  name: 'name',
  date: 'imported_at',
  rating: 'rating',
};

/**
 * `sortBy`/`sortOrder` клиента → DRF `ordering` («-imported_at»). `distance`
 * сервер не сортирует (нужна геолокация клиента) — параметр не уходит.
 */
export const resolveOrderingParam = (
  sortBy?: PointFilters['sortBy'],
  sortOrder?: PointFilters['sortOrder'],
): string | null => {
  const field = sortBy ? ORDERING_BY_SORT_KEY[sortBy] : undefined;
  if (!field) return null;
  return sortOrder === 'desc' ? `-${field}` : field;
};

type PointsEndpointOptions = {
  /** `fields=pins` — лёгкие пины вместо полных карточек (#3129). */
  pins?: boolean;
  /** `ids=1,2,3` — выборка полных карточек по id (#3172). */
  ids?: number[];
};

const buildPointsEndpoint = (filters?: PointFilters, options?: PointsEndpointOptions): string => {
  const params = new URLSearchParams();
  if (options?.pins) params.append('fields', 'pins');
  if (options?.ids && options.ids.length > 0) params.append('ids', options.ids.join(','));

  // #3130 (2а): имена параметров — как у бэкенда (`user_points/views.py`:
  // `filterset_fields = color, category, status`, `categories=1,2`, `search`,
  // `ordering`). Прежние `colors`/`statuses`/`sortBy`/`sortOrder` сервер молча
  // игнорировал. `color`/`status` одиночные: несколько значений фильтруются на
  // клиенте по полной коллекции, в запрос уходит только единственное.
  if (filters?.colors && filters.colors.length === 1) {
    params.append('color', filters.colors[0]);
  }
  if (filters?.statuses && filters.statuses.length === 1) {
    params.append('status', filters.statuses[0]);
  }
  if (filters?.categoryIds && filters.categoryIds.length > 0) {
    const numeric = filters.categoryIds.map((id) => String(id).trim()).filter((id) => /^\d+$/.test(id));
    if (numeric.length === filters.categoryIds.length) params.append('categories', numeric.join(','));
  }
  if (filters?.search) {
    params.append('search', filters.search);
  }
  const ordering = resolveOrderingParam(filters?.sortBy, filters?.sortOrder);
  if (ordering) {
    params.append('ordering', ordering);
  }

  if (typeof filters?.page === 'number' && Number.isFinite(filters.page) && filters.page > 0) {
    params.append('page', String(filters.page));
  }
  if (
    typeof filters?.perPage === 'number' &&
    Number.isFinite(filters.perPage) &&
    filters.perPage > 0
  ) {
    params.append('perPage', String(filters.perPage));
  }

  const queryString = params.toString();
  return queryString ? `/user-points/?${queryString}` : '/user-points/';
};

/**
 * Разбирает ответ списка точек, сохраняя `count`/`total`. Эндпоинт отвечает
 * по-разному: голым массивом (когда пагинационных параметров нет вовсе) или
 * конвертом `{ count, next, previous, results }`. Без пагинации весь набор уже
 * в массиве, поэтому `total` — его длина.
 */
const readPointsPayload = (raw: unknown): PaginatedPage<ImportedPoint> => {
  if (Array.isArray(raw)) {
    const items = raw as ImportedPoint[];
    return { items, total: items.length };
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const items = Array.isArray(rec.data)
      ? (rec.data as ImportedPoint[])
      : Array.isArray(rec.results)
        ? (rec.results as ImportedPoint[])
        : [];
    const rawTotal = rec.count ?? rec.total;
    const total =
      typeof rawTotal === 'number' && Number.isFinite(rawTotal) ? rawTotal : items.length;
    return { items, total };
  }
  return { items: [], total: 0 };
};

/**
 * Resolve a picked file / File into a FormData `file` part usable on web and native.
 * Backend now parses every supported format server-side (KML/KMZ/GPX/GeoJSON/JSON),
 * so no client-side KMZ extraction happens here anymore.
 */
const appendFilePart = async (formData: FormData, file: FileInput): Promise<void> => {
  if ('uri' in file) {
    const asset = file as DocumentPickerAsset;
    const webFile = (asset as DocumentPickerAsset & { file?: File }).file ?? null;

    if (webFile) {
      formData.append('file', webFile);
      return;
    }

    // Native: pass the RN multipart part { uri, name, type }. apiClient uploads
    // native FormData through XHR which serializes such parts correctly.
    formData.append('file', {
      uri: asset.uri,
      name: asset.name || 'points',
      type: asset.mimeType || 'application/octet-stream',
    } as unknown as Blob);
    return;
  }

  formData.append('file', file as File);
};

const buildImportFormData = async (
  file: FileInput,
  options?: ImportOptions,
  dryRun = false
): Promise<FormData> => {
  const formData = new FormData();

  if (options?.dedupePolicy) {
    formData.append('dedupe_policy', options.dedupePolicy);
  }
  if (options?.defaultColor) {
    formData.append('default_color', options.defaultColor);
  }
  if (options?.defaultStatus) {
    formData.append('default_status', options.defaultStatus);
  }
  if (dryRun) {
    formData.append('dry_run', 'true');
  }

  await appendFilePart(formData, file);
  return formData;
};

async function uploadPoints(file: FileInput, options: ImportOptions | undefined, dryRun: boolean) {
  options?.assertCurrent?.();
  const body = await buildImportFormData(file, options, dryRun);
  options?.assertCurrent?.();
  const endpoint = '/user-points/import/';
  // Cookie uploads retain the ordinary auth transition guard. This endpoint
  // has no server-side expected-owner contract. Native uses a scoped token.
  const raw = usesWebCookieAuth()
    ? await apiClient.uploadFormData<unknown>(endpoint, body, 'POST')
    : await apiClient.uploadFormData<unknown>(endpoint, body, 'POST', undefined,
        { assertCurrent: options?.assertCurrent, retryTransient: false, retryAuth: false });
  options?.assertCurrent?.();
  return raw;
}

export const userPointsApi = {
  /**
   * Server-side preview (dry-run): backend parses + validates the file and returns
   * `points_preview` + `summary` without writing anything to the DB.
   */
  async previewImport(file: FileInput, options?: ImportOptions): Promise<ImportPreviewResult> {
    const raw = await uploadPoints(file, options, true);
    return decodeImportPreview(raw, i18nT('errorsStatic:api.userPoints.untitled'));
  },

  async importPoints(file: FileInput, options?: ImportOptions): Promise<ImportPointsResult> {
    return decodeImportCommit(await uploadPoints(file, options, false));
  },

  async getPoints(filters?: PointFilters) {
    const raw = await apiClient.get<unknown>(
      buildPointsEndpoint(filters),
      USER_POINTS_LIST_TIMEOUT_MS,
    );
    return readPointsPayload(raw).items;
  },

  /**
   * Лёгкие пины ВСЕХ точек пользователя одним запросом (`fields=pins`, #3129):
   * 2656 точек владельца — 287 КБ / 34 КБ gzip за ~35 мс против 1,1 МБ
   * четырнадцатью страницами полных карточек (#3130). Без пагинационных
   * параметров бэкенд отдаёт конверт `{count, next: null, results}` со всеми
   * пинами. `search`/`categories` фильтруются на сервере (имена и описания в
   * пинах не живут), цвет/статус/радиус — на клиенте.
   */
  async getAllPins(filters?: Pick<PointFilters, 'search' | 'categoryIds'>, beforeFetch?: () => void): Promise<UserPointPin[]> {
    const endpoint = buildPointsEndpoint(filters, { pins: true });
    const raw = beforeFetch
      ? await apiClient.request<unknown>(endpoint, { method: 'GET', beforeFetch, scopedMutation: true }, USER_POINTS_LIST_TIMEOUT_MS)
      : await apiClient.get<unknown>(endpoint, USER_POINTS_LIST_TIMEOUT_MS);
    beforeFetch?.();
    return readPointsPayload(raw).items as unknown as UserPointPin[];
  },

  /**
   * Полные карточки для набора id (`ids=`, #3172) — видимое окно списка или
   * открытый попап. Больше `USER_POINTS_IDS_MAX` id — несколько запросов
   * подряд; чужие и удалённые id сервер молча пропускает.
   */
  async getPointsByIds(ids: number[], beforeFetch?: () => void): Promise<ImportedPoint[]> {
    const unique = Array.from(new Set(ids.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)));
    const result: ImportedPoint[] = [];
    for (let i = 0; i < unique.length; i += USER_POINTS_IDS_MAX) {
      const chunk = unique.slice(i, i + USER_POINTS_IDS_MAX);
      const endpoint = buildPointsEndpoint(undefined, { ids: chunk });
      beforeFetch?.();
      const raw = beforeFetch
        ? await apiClient.request<unknown>(endpoint, { method: 'GET', beforeFetch, scopedMutation: true }, USER_POINTS_LIST_TIMEOUT_MS)
        : await apiClient.get<unknown>(endpoint, USER_POINTS_LIST_TIMEOUT_MS);
      beforeFetch?.();
      result.push(...readPointsPayload(raw).items);
    }
    return result;
  },

  /** Fresh owner-bound detail receipt used only before explicit uncertain
   * mutation retry. Never rely on cached/partial list data for that decision. */
  async readPointForBulkRetry(id: number, beforeFetch: () => void, expectedOwner: string): Promise<PointRetryReceipt> {
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid point id');
    beforeFetch();
    const row = await apiClient.request<unknown>(`/user-points/${id}/`, {
      method: 'GET', cache: 'no-store', expectedStatus: 200, beforeFetch, scopedMutation: true,
      headers: expectedOwnerHeaders(expectedOwner),
    });
    beforeFetch();
    if (!isPointRetryReceipt(row, id)) throw new Error('Unconfirmed point detail');
    return row;
  },

  async getPoint(id: number) {
    return apiClient.get<ImportedPoint>(`/user-points/${id}/`);
  },
  
  async createPoint(point: Partial<ImportedPoint>, beforeFetch?: () => void) {
    const endpoint = '/user-points/';
    return beforeFetch
      ? apiClient.post<ImportedPoint>(endpoint, point, undefined, { beforeFetch, scopedMutation: true })
      : apiClient.post<ImportedPoint>(endpoint, point);
  },
  
  async updatePoint(id: number, updates: Partial<ImportedPoint>, beforeFetch?: () => void, expectedOwner?: string) {
    const endpoint = `/user-points/${id}/`;
    if (Boolean(beforeFetch) !== (expectedOwner !== undefined)) throw Object.assign(new Error('Missing point owner guard'), { name: 'AbortError' });
    if (beforeFetch && expectedOwner !== undefined) {
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid point id');
      return apiClient.request<ImportedPoint>(endpoint, { method: 'PATCH', body: JSON.stringify(updates), expectedStatus: 200, beforeFetch, scopedMutation: true, headers: expectedOwnerHeaders(expectedOwner) });
    }
    return apiClient.patch<ImportedPoint>(endpoint, updates);
  },
  
  async deletePoint(id: number, beforeFetch?: () => void, expectedOwner?: string) {
    if (Boolean(beforeFetch) !== (expectedOwner !== undefined)) throw Object.assign(new Error('Missing point owner guard'), { name: 'AbortError' });
    if (beforeFetch && expectedOwner !== undefined) {
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid point id');
      return apiClient.request<void>(`/user-points/${id}/`, { method: 'DELETE', expectedStatus: 204, beforeFetch, scopedMutation: true, headers: expectedOwnerHeaders(expectedOwner) });
    }
    return apiClient.delete(`/user-points/${id}/`);
  },

  async purgePoints(beforeFetch: () => void) {
    return apiClient.delete<{ deleted: number }>('/user-points/purge/', undefined, { beforeFetch, scopedMutation: true });
  },
  
  async bulkUpdatePoints(pointIds: number[], updates: Partial<ImportedPoint>, beforeFetch: () => void) {
    return apiClient.patch<{
      updated: number;
      points: ImportedPoint[];
    }>('/user-points/bulk-update/', { pointIds, updates }, undefined, { beforeFetch, scopedMutation: true });
  },
  
  async calculateRoute(request: RouteRequest) {
    return apiClient.post<RouteResponse>('/user-points/route/calculate/', request);
  },
  
  async saveRoute(name: string, route: RouteResponse, pointIds: string[]) {
    return apiClient.post<{
      routeId: string;
      route: RouteResponse;
    }>('/user-points/route/save/', { name, route, pointIds });
  },
  
  async getSavedRoutes() {
    return apiClient.get<{ routes: unknown[] }>('/user-points/routes/');
  },
  
  async getRecommendations(request: RecommendationRequest) {
    return apiClient.post<RecommendationResponse>('/user-points/recommendations/', request);
  },
  

  async exportKml() {
    return apiClient.download('/user-points/export-kml/', { method: 'GET' });
  }
};
