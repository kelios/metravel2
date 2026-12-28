// api/plannedTripsRequests.ts
// Слой планирования поездок (Sprint 13 / блок D: «Планирование поездок и совместные
// выезды»). Это поездки, которые пользователь сам конструирует: форма создания,
// конструктор маршрута, RSVP участников, совместное редактирование, пост-отчёт.
// Не путать с api/publicTrips.ts — там каталог «Поехали со мной» (Sprint 14/E).
//
// Production contract verified by board #919. Explicit fixtures and missing-endpoint
// fallbacks are development-only and must never mask production failures.

import { apiClient, ApiError } from '@/api/client';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest';
import { resolveDevMockFlag } from '@/utils/devMockFlags';
import { devWarn } from '@/utils/logger';
import { serializeTripEnd, serializeTripStart } from '@/utils/tripDateTime';
import { assertRouteReceipt, currencyBaseline, versionedRouteWrite, type RouteWrite } from './plannedTripRouteWrite';
import { overnightBookingPayload } from '@/utils/overnightBooking';
import { dayNumberPayload } from '@/utils/routePointDay';
import { arrivalModePayload } from '@/utils/routePointArrivalMode';
import type { PlannedTripRepository, DevPlannedTripRepository } from '@/api/plannedTripRepository';
import type {
  CommunityTripDto,
  Paginated,
  PlannedTripDto,
  RouteTemplateDto,
  TripReportDto,
  TripRouteSummaryDto,
  TripSuggestionDto,
} from '@/api/plannedTripsNormalizers';
import {
  mapCommunityTrip,
  mapSuggestion,
  mapTemplate,
  mapTrip,
  mapTripRouteElevation,
  pointTypeToBe,
  transportToBe,
  unwrap,
} from '@/api/plannedTripsNormalizers';
import type {
  CommunityTripsFilters,
  CreateTripInput,
  DecideSuggestionInput,
  InviteInput,
  RoutePoint,
  RsvpInput,
  SubmitReportInput,
  SuggestPointInput,
  UpdateTripBikeTypeInput,
  UpdateTripInput,
  UpdateTripTransportInput,
} from '@/api/plannedTripsTypes';

// Resolve the switch before any call, including an invalid production configuration.
const USE_MOCK = resolveDevMockFlag({
  name: 'EXPO_PUBLIC_TRIPS_MOCK',
  value: process.env.EXPO_PUBLIC_TRIPS_MOCK,
});

let devRepository: Promise<DevPlannedTripRepository> | undefined;
const getDevRepository = () => {
  // Keep the import itself inside the dev/test branch: production can remove
  // its dependency at graph construction, not just unreachable code later.
  if (__DEV__ || process.env.NODE_ENV === 'test') {
    return devRepository ??= Promise.resolve(import('@/api/plannedTripsMockRepository'))
      .then(({ createDevPlannedTripRepository }) => createDevPlannedTripRepository())
      .catch(error => { devRepository = undefined; throw error; });
  }
  throw new Error('Dev trip repository is not available');
};

const shouldFallbackToMock = (error: unknown): boolean =>
  __DEV__ && error instanceof ApiError && [0, 404, 501].includes(error.status);

type Fallback<T> = {
  label: string;
  // Some endpoints used a fixture only if the corresponding trip existed.
  preserveMissingError?: boolean;
  run?: (repo: DevPlannedTripRepository) => Promise<T>;
};

/**
 * #1838: конец сериализуется относительно уже собранного старта, а не сырого
 * поля формы — у поездки на одну дату конец обязан совпасть со стартом
 * моментом, иначе бэкенд отвергнет `end_at < start_at`.
 */
type TripCommonInput = Pick<CreateTripInput,
  'title' | 'description' | 'startDate' | 'endDate' | 'startTime' | 'visibility' | 'seatsTotal' | 'transport'>;

const serializeTripCommonFields = (input: TripCommonInput) => {
  const startPayload = serializeTripStart(input.startDate, input.startTime);
  const end = input.endDate?.trim();
  return {
    title: input.title,
    description: input.description,
    start_date: startPayload,
    // Both create omission and explicit update clearing mean one date.
    end_date: end ? serializeTripEnd(end, startPayload) : null,
    is_public: input.visibility === 'public',
    max_participants: input.seatsTotal,
    transport_mode: transportToBe(input.transport),
  };
};

/**
 * Полный PUT маршрута атомарный: поле точки, которого нет в payload, бэкенд
 * обнуляет. Так молча терялись бронь (#1843), день похода (#1845) и переезды
 * (#2067). Таблица держит решение для каждого поля `RoutePoint`: новое поле без
 * строки здесь не скомпилируется, а jest сверяет, что названные ключи реально
 * уходят в тело запроса. `id` не уходит — порядок задаёт `order`.
 */
export const ROUTE_POINT_PUT_KEYS = {
  id: [],
  type: ['point_type'],
  name: ['title'],
  description: ['description'],
  coordinates: ['lat', 'lng'],
  placeId: ['place_id'],
  booking: ['address', 'booking_url', 'price', 'checkin_time', 'currency'],
  dayNumber: ['day_number'],
  arrivalMode: ['arrival_mode'],
} as const satisfies Record<keyof RoutePoint, readonly string[]>;

const remoteRepository: PlannedTripRepository = {
  async fetchMyPlannedTrips() {
    const res = await apiClient.get<PlannedTripDto[]>('/trips/planned/me/');
    return unwrap(res).map(mapTrip);
  },
  async fetchPlannedTrip(tripId) {
    const dto = await apiClient.get<PlannedTripDto>(`/trips/planned/${tripId}/`);
    return mapTrip(dto);
  },
  async fetchCommunityTrips(filters) {
    const params = new URLSearchParams({ content_type: 'community_route' });
    if (filters?.transport) params.set('transport_mode', transportToBe(filters.transport));
    if (filters?.region) params.set('region', filters.region);
    // Session is required to exclude blocked authors (#2134), as before.
    const res = await apiClient.getPublicCatalog<Paginated<CommunityTripDto>>(`/public-trips/?${params.toString()}`);
    return unwrap(res).map(mapCommunityTrip);
  },
  async fetchTripRouteElevation(tripId) {
    const dto = await apiClient.get<TripRouteSummaryDto>(`/trips/${tripId}/route-summary/`);
    return mapTripRouteElevation(dto);
  },
  async refreshTripRouteElevation(tripId) {
    const dto = await apiClient.post<TripRouteSummaryDto>(`/trips/${tripId}/route-summary/`, { provider: 'ors', force_refresh: true });
    return mapTripRouteElevation(dto);
  },
  async fetchRouteTemplates() {
    const res = await apiClient.get<RouteTemplateDto[]>('/trips/route-templates/');
    return unwrap(res).map(mapTemplate);
  },
  async fetchTripSuggestions(tripId) {
    const res = await apiClient.get<Paginated<TripSuggestionDto>>(`/trip-route-suggestions/?trip=${tripId}`);
    return unwrap(res).map(mapSuggestion);
  },
  async createTrip(input) {
    const coords = input.startPoint?.coordinates ?? null;
    const body = {
      ...serializeTripCommonFields(input),
      status: 'planned',
      start_point_name: input.startPoint?.name ?? '',
      start_lat: coords ? coords[1] : null,
      start_lng: coords ? coords[0] : null,
      create_telegram_group: input.createTelegramGroup ?? false,
    };
    const dto = await apiClient.post<PlannedTripDto>('/trips/planned/', body);
    return mapTrip(dto);
  },
  async updatePlannedTrip(input) {
    const body = { ...serializeTripCommonFields(input), cover_url: input.coverUrl };
    const dto = await apiClient.patch<PlannedTripDto>(`/trips/planned/${input.tripId}/`, body);
    return mapTrip(dto);
  },
  async updatePlannedTripTransport(input) {
    const dto = await apiClient.patch<PlannedTripDto>(`/trips/planned/${input.tripId}/`, { transport_mode: transportToBe(input.transport) });
    return mapTrip(dto);
  },
  async updatePlannedTripBikeType(input) {
    const dto = await apiClient.patch<PlannedTripDto>(`/trips/planned/${input.tripId}/`, { bike_type: input.bikeType });
    return mapTrip(dto);
  },
  async deletePlannedTrip(tripId) {
    await apiClient.delete<null>(`/trips/${tripId}/`);
    return { id: Number(tripId) };
  },
  async updateTripRoute(input) {
    // #1303: порядок нумеруется с единицы. Развёрнутый бэкенд подставляет вместо
    // falsy `order: 0` собственный номер (`order or index + 1`), поэтому первая
    // точка получала тот же order, что и вторая, и весь PUT падал на
    // `unique_together (trip, order)` — маршрут из двух и более точек не
    // сохранялся вовсе. Версия из origin/master клиентский order игнорирует и
    // нумерует сама с единицы, так что 1-based безопасен для обеих.
    const versioned = versionedRouteWrite(input);
    const guard = {
      scopedMutation: true as const,
      headers: expectedOwnerHeaders(input.scope.owner),
      beforeFetch: input.scope.beforeFetch,
    };
    if (versioned) {
      // A stale local snapshot may outlive a tab switch or an ambiguous previous PUT.
      const current = await apiClient.request<PlannedTripDto>(`/trips/planned/${input.tripId}/`, {
        ...guard, method: 'GET', cache: 'no-store',
      });
      input.scope.beforeFetch();
      assertRouteReceipt(current, input, input.source.route.map((point, index) => ({
        point_type: pointTypeToBe(point.type), order: index + 1, ...overnightBookingPayload(point, true),
      })), true, 'GET');
      if (currencyBaseline(mapTrip(current)) !== currencyBaseline(input.source)) {
        throw new Error('Trip currency state changed');
      }
    }
    const points = input.route.map((p, i) => ({
      place_id: p.placeId,
      point_type: pointTypeToBe(p.type),
      order: i + 1,
      title: p.name,
      description: p.description ?? '',
      lat: p.coordinates ? p.coordinates[1] : null,
      lng: p.coordinates ? p.coordinates[0] : null,
      // #1843: поля брони уезжают только у ночёвки — у остальных типов
      // `overnightBookingPayload` отдаёт пустой объект и ключей не добавляет.
      ...overnightBookingPayload(p, versioned),
      // #1845: день уходит всегда. Пропуск ключа на полном PUT обнуляет день
      // на бэкенде (#1841), и группировка списка после сохранения пропала бы.
      ...dayNumberPayload(p),
      // #2055: без ключа полный PUT стёр бы переезды (поезд, перелёт, автобус).
      ...arrivalModePayload(p, i),
    }));
    const dto = await apiClient.request<PlannedTripDto>(`/trips/planned/${input.tripId}/route/`, {
      method: 'PUT',
      body: JSON.stringify(versioned ? { points, overnight_currency_version: 1 } : { points }),
      ...guard,
    });
    assertRouteReceipt(dto, input, points, versioned);
    return mapTrip(dto);
  },
  async setRsvp(input) {
    const status = input.rsvp === 'declined' ? 'declined' : 'accepted';
    await apiClient.post(`/trips/planned/${input.tripId}/rsvp/`, { status });
    return fetchPlannedTrip(input.tripId);
  },
  async inviteParticipants(input, scope) {
    // No fallback or fake success when the server omits acknowledgement.
    scope.beforeFetch();
    const res = await apiClient.request<{ invited?: number }>(
      `/trips/planned/${input.tripId}/invite/`,
      { method: 'POST', body: JSON.stringify({ user_ids: input.userIds }),
        beforeFetch: scope.beforeFetch, scopedMutation: true, headers: expectedOwnerHeaders(scope.owner) },
    );
    scope.beforeFetch();
    if (typeof res?.invited !== 'number' || !Number.isInteger(res.invited)
      || res.invited < 0 || res.invited > input.userIds.length) {
      throw new Error('Invalid invitation acknowledgement');
    }
    return { invited: res.invited };
  },
  async suggestPoint(input) {
    const coords = input.point.coordinates ?? null;
    const dto = await apiClient.post<TripSuggestionDto>('/trip-route-suggestions/', {
      trip: input.tripId,
      point_type: pointTypeToBe(input.point.type),
      travel: input.point.placeId,
      title: input.point.name,
      description: input.point.description ?? '',
      lat: coords ? coords[1] : null,
      lng: coords ? coords[0] : null,
    });
    return mapSuggestion(dto);
  },
  async decideSuggestion(input) {
    const status = input.decision === 'approve' ? 'approved' : 'rejected';
    await apiClient.patch(`/trip-route-suggestions/${input.suggestionId}/`, { status, rejection_reason: '' });
    return { id: input.suggestionId, status };
  },
  async submitTripReport(input) {
    const report = await apiClient.post<TripReportDto>(`/trips/${input.tripId}/complete/`, {
      summary: input.summary,
      visited_place_ids: input.visitedPlaceIds,
      publish_to_catalog: input.publishToCommunity,
    });
    const trip = await fetchPlannedTrip(input.tripId);
    const published = !!report.published_route;
    return {
      ...trip,
      status: 'completed',
      publishedToCommunity: published,
      report: {
        summary: report.summary ?? input.summary,
        photoUrls: [],
        gpxUrl: report.published_route?.url ?? null,
        visitedPlaceIds: (report.visited_places ?? []).map(v => v.id),
        published,
        publishedAt: report.published_at ?? null,
      },
    };
  },
};

/** Preserve the historical per-endpoint fallback matrix; production always propagates the actual failure. */
async function run<T>(
  operation: (repo: PlannedTripRepository) => Promise<T>,
  fallback?: Fallback<T>,
): Promise<T> {
  if (USE_MOCK) return operation(await getDevRepository());
  try {
    return await operation(remoteRepository);
  } catch (error) {
    if (!fallback || !shouldFallbackToMock(error)) throw error;
    const repo = await getDevRepository();
    try {
      const result = await (fallback.run ?? operation)(repo);
      devWarn(`[planned-trips] ${fallback.label} → mock fallback`);
      return result;
    } catch (mockError) {
      if (fallback.preserveMissingError && mockError instanceof ApiError && mockError.status === 404) throw error;
      throw mockError;
    }
  }
}

export const fetchMyPlannedTrips = () => run(repo => repo.fetchMyPlannedTrips(), { label: 'my trips' });
export const fetchPlannedTrip = (tripId: number | string) =>
  run(repo => repo.fetchPlannedTrip(tripId), { label: 'detail', preserveMissingError: true });
export const fetchCommunityTrips = (filters?: CommunityTripsFilters) =>
  run(repo => repo.fetchCommunityTrips(filters), { label: 'community' });

// Elevation is not fabricated, and these real endpoints never fall back.
export const fetchTripRouteElevation = (tripId: number | string) => run(repo => repo.fetchTripRouteElevation(tripId));
export const refreshTripRouteElevation = (tripId: number | string) => run(repo => repo.refreshTripRouteElevation(tripId));
export const fetchRouteTemplates = () => run(repo => repo.fetchRouteTemplates(), { label: 'templates' });
export const fetchTripSuggestions = (tripId: number | string) =>
  run(repo => repo.fetchTripSuggestions(tripId), { label: 'suggestions' });

export async function createTrip(input: CreateTripInput) {
  // Date validation preceded even explicit mock writes in the previous adapter.
  if (USE_MOCK) serializeTripCommonFields(input);
  return run(repo => repo.createTrip(input), { label: 'create' });
}
export async function updatePlannedTrip(input: UpdateTripInput) {
  if (USE_MOCK) serializeTripCommonFields(input);
  return run(repo => repo.updatePlannedTrip(input), { label: 'update', preserveMissingError: true });
}
export const updatePlannedTripTransport = (input: UpdateTripTransportInput) => run(repo => repo.updatePlannedTripTransport(input));
export const updatePlannedTripBikeType = (input: UpdateTripBikeTypeInput) => run(repo => repo.updatePlannedTripBikeType(input));
export const deletePlannedTrip = (tripId: number | string) => run(repo => repo.deletePlannedTrip(tripId));
const pendingRouteWrites = new Set<string>();

export const updateTripRoute = async (input: RouteWrite) => {
  input.scope.beforeFetch();
  const key = `${input.scope.owner}:${input.tripId}`;
  if (pendingRouteWrites.has(key)) throw new Error('Trip route save already in progress');
  pendingRouteWrites.add(key);
  try {
    const trip = await run(repo => repo.updateTripRoute(input));
    input.session.beforeFetch();
    return trip;
  } finally {
    pendingRouteWrites.delete(key);
  }
};
export const setRsvp = (input: RsvpInput) =>
  run(repo => repo.setRsvp(input), { label: 'rsvp', preserveMissingError: true, run: repo => repo.setRsvpFallback(input) });
export const inviteParticipants = async (input: InviteInput, scope: SettingsOwnerScope) => {
  scope.beforeFetch();
  const result = await run(repo => {
    scope.beforeFetch();
    return repo.inviteParticipants(input, scope);
  });
  scope.beforeFetch();
  return result;
};
export const suggestPoint = (input: SuggestPointInput) => run(repo => repo.suggestPoint(input), { label: 'suggest' });
export const decideSuggestion = (input: DecideSuggestionInput) =>
  run(repo => repo.decideSuggestion(input), { label: 'decide-suggestion' });
export const submitTripReport = (input: SubmitReportInput) => run(repo => repo.submitTripReport(input), { label: 'report' });
