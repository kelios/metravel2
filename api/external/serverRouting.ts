import { API_BASE_URL } from '@/api/apiConfig';
import type { TripBikeType } from '@/api/plannedTripsTypes';
import { isTripBikeType } from '@/utils/bikeRoutingProfile';

export type ServerTransportMode = 'car' | 'bike' | 'foot';

export interface ServerRoutingPoint {
  lat: number;
  lng: number;
}

export interface ServerRoutingRequestInit {
  signal?: AbortSignal;
  bikeType?: TripBikeType;
}

export interface ServerRoutingResponseBody {
  geometry?: Array<[number, number]>;
  distance_m?: number;
  duration_s?: number;
  provider?: string;
  is_optimal?: boolean;
  fallback_reason?: string | null;
  cache_hit?: boolean;
  warnings?: Array<{ code: string; message: string }>;
}

/**
 * #4237: анонимная маршрутизация на сервере ограничена (20 запросов в минуту на
 * клиента, `429` с `Retry-After`). Пока окно лимита не истекло, повторный запрос
 * гарантированно получит тот же отказ и только продлит лимит, а карта и квест
 * перестраивают маршрут на каждое изменение точек. Поэтому отказ запоминается
 * здесь, в единственной точке входа, и до конца окна вызывающий сразу получает
 * тот же `429`, но без запроса в сеть: у карты и квеста уже есть обработка
 * `429` (их текст и переход к запасным провайдерам Valhalla/OSRM), второй
 * путь ошибки им не нужен.
 *
 * Модуль в стартовом чанке карты, квестов и плана поездки, поэтому разбор лимита
 * слоя auth (`api/authShared.ts`) сюда не импортируется: DRF отдаёт
 * `Retry-After` секундами, заголовок без секунд (HTTP-дата) — окно по умолчанию.
 */
const DEFAULT_RATE_LIMIT_COOLDOWN_SEC = 60;
// Ошибочный заголовок не должен отключить серверный маршрут надолго.
const MAX_RATE_LIMIT_COOLDOWN_SEC = 60 * 60;
let serverRouteBlockedUntilMs = 0;

/** Только для тестов: сбросить запомненное окно лимита. */
export const resetServerRouteCooldownForTests = (): void => {
  serverRouteBlockedUntilMs = 0;
};

/**
 * Canonical server-side routing endpoint (backed by ORS on the backend, see
 * task board #707/#732). Client-side ORS/OSRM/Valhalla remain only as a
 * fallback path for network errors, rate limits or older deployments without
 * this route.
 */
export async function serverRoute(
  points: ServerRoutingPoint[],
  transportMode: ServerTransportMode,
  init: ServerRoutingRequestInit = {},
): Promise<Response> {
  if (transportMode === 'bike' && init.bikeType !== undefined && !isTripBikeType(init.bikeType)) {
    throw new Error('Unsupported bicycle routing profile');
  }
  if (Date.now() < serverRouteBlockedUntilMs) {
    // Вызывающие читают у отказа только `ok`, `status` и `text()`.
    return { ok: false, status: 429, text: async () => '' } as Response;
  }

  const response = await fetch(`${API_BASE_URL}/routing/route/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ points, transport_mode: transportMode,
      ...(transportMode === 'bike' && isTripBikeType(init.bikeType) ? { bike_type: init.bikeType, provider_preference: 'ors' } : {}),
    }),
    signal: init.signal,
  });
  if (response.status === 429) {
    const waitSec = Number(response.headers?.get?.('retry-after'));
    serverRouteBlockedUntilMs = Date.now()
      + 1000 * (waitSec > 0 ? Math.min(waitSec, MAX_RATE_LIMIT_COOLDOWN_SEC) : DEFAULT_RATE_LIMIT_COOLDOWN_SEC);
  }
  return response;
}
