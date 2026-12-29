import { isTransportCancellation as isAbortError } from '@/utils/transportErrors';
import { fetchValhallaRouteGeometry } from '@/api/external/valhallaRouting';
import { serverRoute, type ServerRoutingResponseBody } from '@/api/external/serverRouting';
import {
  ensureAnchoredGeometry,
  estimateDurationSeconds,
  filterValidCoords,
  haversineMeters,
  validateRoutePoints,
} from '@/utils/routingHelpers';
import type { LngLat } from '@/utils/routeExport';
import type { QuestStepTurns } from './types';
import type { QuestPointRole } from '@/utils/questCountModel';
import { translate as i18nT } from '@/i18n'


export type QuestRoutePoint = {
  id?: string;
  viaToNext?: QuestStepTurns;
  lat: number;
  lng: number;
  title?: string;
  location?: string;
  pointRole?: QuestPointRole;
};

export type QuestRouteGeometrySource = 'routed' | 'direct';
export type QuestRouteMode = 'foot' | 'bike';

export type QuestRouteGeometryResult = {
  track: LngLat[];
  source: QuestRouteGeometrySource;
  distanceM: number;
  durationS: number;
  provider?: 'server' | 'valhalla';
  error?: string;
};

export const getQuestRoutePoints = (steps: QuestRoutePoint[]) =>
  steps.filter(
    (step) =>
      Number.isFinite(step.lat) &&
      Number.isFinite(step.lng) &&
      step.lat >= -90 &&
      step.lat <= 90 &&
      step.lng >= -180 &&
      step.lng <= 180 &&
      (step.lat !== 0 || step.lng !== 0),
  );

export const getQuestDirectRouteTrack = (steps: QuestRoutePoint[]): LngLat[] =>
  getQuestRoutePoints(steps).map((step) => [step.lng, step.lat]);

// Финиш и старт кольца считаем «уже сомкнутыми», если они ближе этого порога —
// добавлять петлю-сегмент бессмысленно (маркеры и так рядом).
const LOOP_ALREADY_CLOSED_M = 50;

/**
 * Замыкает кольцевой маршрут: добавляет стартовую точку в конец списка, чтобы
 * роутер проложил обратный сегмент «последняя точка → старт». Точка-дубль
 * участвует только в построении трека — маркеры шагов рисуются из исходного
 * списка у вызывающих.
 */
export const closeQuestRouteLoop = (steps: QuestRoutePoint[]): QuestRoutePoint[] => {
  const points = getQuestRoutePoints(steps);
  if (points.length < 3) return points;
  const first = points[0];
  const last = points[points.length - 1];
  const gapM = haversineMeters([first.lng, first.lat], [last.lng, last.lat]);
  if (gapM <= LOOP_ALREADY_CLOSED_M) return points;
  return [...points, { lat: first.lat, lng: first.lng }];
};

export const calculateQuestTrackDistanceM = (track: LngLat[]): number => {
  const valid = filterValidCoords(track);
  if (valid.length < 2) return 0;

  return valid.reduce((sum, point, index) => {
    if (index === 0) return 0;
    return sum + haversineMeters(valid[index - 1], point);
  }, 0);
};

export const buildDirectQuestRouteResult = (
  steps: QuestRoutePoint[],
  options: { error?: unknown; routeMode?: QuestRouteMode } = {},
): QuestRouteGeometryResult => {
  const { error, routeMode = 'foot' } = options;
  const track = getQuestDirectRouteTrack(steps);
  const distanceM = calculateQuestTrackDistanceM(track);
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;

  return {
    track,
    source: 'direct',
    distanceM,
    durationS: estimateDurationSeconds(distanceM, routeMode),
    error: message,
  };
};


const throwForRouteStatus = async (res: Response, provider: string): Promise<void> => {
  const text = await res.text().catch(() => '');
  if (res.status === 429) throw new Error(i18nT('quests:components.quests.questRouteGeometry.prevyshen_limit_marshrutizatsii_poprobuyte_p_88fedb13'));
  if (res.status === 400) throw new Error(i18nT('quests:components.quests.questRouteGeometry.nekorrektnye_koordinaty_marshruta_ae9ee4d5'));
  throw new Error(i18nT('quests:components.quests.questRouteGeometry.oshibka_value1_value2_value3_02ee40f2', { value1: provider, value2: res.status, value3: text ? ` - ${text}` : '' }));
};

const normalizeTrack = (value: unknown): LngLat[] => {
  if (!Array.isArray(value)) return [];
  return filterValidCoords(
    value
      .map((point) => {
        if (!Array.isArray(point) || point.length < 2) return null;
        return [Number(point[0]), Number(point[1])] as LngLat;
      })
      .filter((point): point is LngLat => Array.isArray(point)),
  );
};

/** Reject an invalid vertex instead of joining the positions on either side. */
function readVerifiedTrack(value: unknown): LngLat[] {
  if (!Array.isArray(value)) return [];
  const track: LngLat[] = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 2) return [];
    const [lng, lat] = point;
    if (typeof lng !== 'number' || typeof lat !== 'number'
      || !Number.isFinite(lng) || !Number.isFinite(lat)
      || lng < -180 || lng > 180 || lat < -90 || lat > 90) return [];
    track.push([lng, lat]);
  }
  return track;
}

const VERIFIED_WAYPOINT_SNAP_M = 25;

type RoutingWaypoint = QuestRoutePoint & { authoredTurn?: true };

function isCloselyAnchored(track: LngLat[], waypoints: LngLat[], points: RoutingWaypoint[]): boolean {
  if (track.length < 2) return false;
  const near = (a: LngLat, b: LngLat) => haversineMeters(a, b) <= VERIFIED_WAYPOINT_SNAP_M;
  if (!near(waypoints[0], track[0]) || !near(waypoints[waypoints.length - 1], track[track.length - 1])) {
    return false;
  }
  let previous = -1;
  return waypoints.every((waypoint, i) => {
    // Stops can share a street entrance. Each turn needs its own vertex,
    // with disjoint snap radii so close turns cannot match in reverse.
    const turn = points[i].authoredTurn;
    const minIndex = previous + (turn || points[i - 1]?.authoredTurn ? 1 : 0);
    const radius = turn ? Math.min(VERIFIED_WAYPOINT_SNAP_M,
      haversineMeters(waypoint, waypoints[i - 1]) / 3,
      haversineMeters(waypoint, waypoints[i + 1]) / 3,
    ) : VERIFIED_WAYPOINT_SNAP_M;
    const index = track.findIndex((point, j) => j >= minIndex && haversineMeters(waypoint, point) <= radius);
    if (index < 0) return false;
    previous = index;
    return true;
  });
}

const buildServerRoute = async (
  points: RoutingWaypoint[],
  routeMode: QuestRouteMode,
  signal?: AbortSignal,
  requireVerifiedShape = false,
): Promise<QuestRouteGeometryResult> => {
  const waypoints = points.map((point) => [point.lng, point.lat] as LngLat);
  validateRoutePoints(waypoints);

  const res = await serverRoute(
    points.map((point) => ({ lat: point.lat, lng: point.lng })),
    routeMode,
    { signal },
  );
  const serverLabel = i18nT('quests:components.quests.questRouteGeometry.servera_marshrutizatsii_9da8dfea');
  if (!res.ok) await throwForRouteStatus(res, serverLabel);

  const data: ServerRoutingResponseBody | null = await res.json();
  // На собственный прямой fallback эндпоинт тоже отвечает HTTP 200
  // (`provider: 'direct'`, `is_optimal: false`): конверт валиден, но это линия
  // через точки, а не проложенная дорога. Принятая как `routed`, она получила
  // бы статус «маршрут готов» и ушла бы в GPX и офлайн-экспорт — поэтому любой
  // из двух признаков передаёт построение Valhalla. Ответы без `is_optimal`
  // остаются совместимыми.
  if (data?.provider === 'direct' || data?.is_optimal === false) {
    throw new Error(i18nT('quests:components.quests.questRouteGeometry.oshibka_value1_value2_value3_02ee40f2', {
      value1: serverLabel,
      value2: data.fallback_reason || data.provider || '',
      value3: '',
    }));
  }

  const rawTrack = requireVerifiedShape ? readVerifiedTrack(data?.geometry) : normalizeTrack(data?.geometry);
  if (requireVerifiedShape && (data?.is_optimal !== true || data.warnings?.length || !isCloselyAnchored(rawTrack, waypoints, points))) {
    throw new Error(i18nT('quests:components.quests.questRouteGeometry.pustoy_peshiy_marshrut_ot_servera_cbf4445a'));
  }
  const track = requireVerifiedShape ? rawTrack : ensureAnchoredGeometry(waypoints, rawTrack);
  if (track.length < 2) throw new Error(i18nT('quests:components.quests.questRouteGeometry.pustoy_peshiy_marshrut_ot_servera_cbf4445a'));

  const distanceM = Number(data?.distance_m) || calculateQuestTrackDistanceM(track);
  const durationS = Number(data?.duration_s) || estimateDurationSeconds(distanceM, routeMode);

  return {
    track,
    source: 'routed',
    provider: 'server',
    distanceM,
    durationS,
  };
};

const buildValhallaRoute = async (
  points: QuestRoutePoint[],
  routeMode: QuestRouteMode,
  signal?: AbortSignal,
): Promise<QuestRouteGeometryResult> => {
  const waypoints = points.map((point) => [point.lng, point.lat] as LngLat);
  validateRoutePoints(waypoints);

  const result = await fetchValhallaRouteGeometry(waypoints, routeMode, { signal });
  if (!result.ok) {
    if (result.response) await throwForRouteStatus(result.response, 'Valhalla');
    throw new Error(i18nT('quests:components.quests.questRouteGeometry.pustoy_peshiy_marshrut_ot_valhalla_9e4a0a35'));
  }
  const track = ensureAnchoredGeometry(waypoints, result.coords);
  if (track.length < 2) throw new Error(i18nT('quests:components.quests.questRouteGeometry.pustoy_peshiy_marshrut_ot_valhalla_9e4a0a35'));
  const { distanceM, durationS } = result;

  return {
    track,
    source: 'routed',
    provider: 'valhalla',
    distanceM,
    durationS,
  };
};

// Never retarget a turn after filtering. GPX waypoints and game markers
// keep the original stops. Only the routing request includes the turns.
function walkingWaypoints(stops: QuestRoutePoint[]): RoutingWaypoint[] {
  const waypoints: RoutingWaypoint[] = [];
  for (const [index, stop] of stops.entries()) {
    waypoints.push(stop);
    const via = stop.viaToNext;
    if (via && via.fromId === stop.id && via.toId === stops[index + 1]?.id) {
      for (const point of via.points) waypoints.push({ ...point, authoredTurn: true });
    }
    // /routing/route/ includes a closing stop in its limit.
    if (waypoints.length > 50) return stops;
  }
  return waypoints.length === stops.length ? stops : waypoints;
}

export async function buildQuestRouteGeometry(
  steps: QuestRoutePoint[],
  init: { signal?: AbortSignal; routeMode?: QuestRouteMode; requireVerifiedShape?: boolean } = {},
): Promise<QuestRouteGeometryResult> {
  const routeMode = init.routeMode ?? 'foot';
  const points = getQuestRoutePoints(steps);
  if (points.length < 2) return buildDirectQuestRouteResult(points, { routeMode });

  const waypoints = routeMode === 'foot' ? walkingWaypoints(points) : points;
  const verify = init.requireVerifiedShape || waypoints !== points;
  let lastError: unknown;

  try {
    return await buildServerRoute(waypoints, routeMode, init.signal, verify);
  } catch (error) {
    if (isAbortError(error)) throw error;
    lastError = error;
  }

  // Split walks and authored turns need the server's original, verified shape.
  // Never claim a stitched line or a turn-to-turn shortcut was actually routed.
  if (verify) return buildDirectQuestRouteResult(points, { error: lastError, routeMode });

  try {
    return await buildValhallaRoute(points, routeMode, init.signal);
  } catch (error) {
    if (isAbortError(error)) throw error;
    lastError = error;
  }

  return buildDirectQuestRouteResult(points, { error: lastError, routeMode });
}
