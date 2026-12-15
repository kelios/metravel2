import { API_BASE_URL } from '@/api/apiConfig';
import { describeRateLimit, readRetryAfterSeconds } from '@/utils/rateLimit';

export type ServerTransportMode = 'car' | 'bike' | 'foot';

export interface ServerRoutingPoint {
  lat: number;
  lng: number;
}

export interface ServerRoutingRequestInit {
  signal?: AbortSignal;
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
 * здесь, в единственной точке входа, и до истечения окна запрос не уходит в
 * сеть: вызывающий сразу получает ошибку лимита и идёт по своей цепочке
 * запасных провайдеров (Valhalla/OSRM), а не ждёт и не повторяет запрос.
 */
const DEFAULT_RATE_LIMIT_COOLDOWN_SEC = 60;
let serverRouteBlockedUntilMs = 0;

export type ServerRouteRateLimitedError = Error & {
  status: 429;
  httpStatus: 429;
  routingCode: 'rate_limit';
  retryAfterSec: number;
};

export const isServerRouteRateLimitedError = (error: unknown): error is ServerRouteRateLimitedError =>
  error instanceof Error && (error as Partial<ServerRouteRateLimitedError>).routingCode === 'rate_limit'
    && (error as Partial<ServerRouteRateLimitedError>).status === 429;

const createRateLimitedError = (retryAfterSec: number): ServerRouteRateLimitedError =>
  Object.assign(new Error(describeRateLimit(retryAfterSec)), {
    name: 'ServerRouteRateLimitedError',
    status: 429 as const,
    httpStatus: 429 as const,
    routingCode: 'rate_limit' as const,
    retryAfterSec,
  });

/** Сколько секунд ещё действует лимит сервера маршрутизации; 0 — запросы разрешены. */
export const serverRouteCooldownRemainingSec = (now: number = Date.now()): number =>
  Math.max(0, Math.ceil((serverRouteBlockedUntilMs - now) / 1000));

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
  const remainingSec = serverRouteCooldownRemainingSec();
  if (remainingSec > 0) throw createRateLimitedError(remainingSec);

  const response = await fetch(`${API_BASE_URL}/routing/route/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ points, transport_mode: transportMode }),
    signal: init.signal,
  });
  if (response.status === 429) {
    const waitSec = readRetryAfterSeconds(response) ?? DEFAULT_RATE_LIMIT_COOLDOWN_SEC;
    serverRouteBlockedUntilMs = Date.now() + waitSec * 1000;
  }
  return response;
}
