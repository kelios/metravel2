export type PointColor = string;

export enum PointStatus {
  VISITED = 'visited',
  WANT_TO_VISIT = 'want_to_visit',
  PLANNING = 'planning',
  ARCHIVED = 'archived',
}

/** Minimal authoritative point detail receipt for explicit mutation retry.
 * Backend UserPoint.color/status are unrestricted nonempty CharField(16),
 * including legacy status "planned"; only exact desired value confirms edit. */
export type PointRetryReceipt = {
  id: number;
  latitude: number;
  longitude: number;
  color: string;
  status: string;
  name?: string | null;
};

export function isPointRetryReceipt(value: unknown, expectedId: number): value is PointRetryReceipt {
  if (!Number.isSafeInteger(expectedId) || expectedId <= 0 || !value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const coordinate = (input: unknown, limit: number) => typeof input === 'number' && Number.isFinite(input) && Math.abs(input) <= limit;
  const field = (input: unknown) => typeof input === 'string' && input.trim().length > 0 && [...input].length <= 16;
  return row.id === expectedId && coordinate(row.latitude, 90) && coordinate(row.longitude, 180)
    && field(row.color) && field(row.status)
    && (row.name === undefined || row.name === null || typeof row.name === 'string');
}

export interface ImportedPoint {
  id: number;
  name: string;
  description?: string | null;
  latitude: number;
  longitude: number;
  address?: string | null;
  color: string;
  categoryIds?: string[];
  category_ids?: string[];
  categoryId?: string | number | null;
  category_id?: string | number | null;
  category?: string | null;
  status: PointStatus;
  source: 'google_maps' | 'osm';
  original_id?: string | null;
  imported_at: string;
  photo?: string | null;
  photos?: Record<string, unknown> | null;
  rating?: number | null;
  notes?: string | null;
  visited_date?: string | null;
  tags?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export type DedupePolicy = 'merge' | 'skip' | 'duplicate';

export interface ImportIssue {
  /** Zero-based source position. A missing index cannot be inferred from the preview. */
  index: number | null;
  name: string | null;
  reason: string | null;
}

interface ImportCounts {
  totalParsed: number | null;
  created: number | null;
  updated: number | null;
  skipped: number | null;
  errors: ImportIssue[];
}

export interface ImportPointsResult extends ImportCounts {
  /** Confirmed by the skip policy, receipt totals and matching diagnostics only. */
  skippedDuplicates: number | null;
  importId: string | null;
  dedupePolicy: DedupePolicy | null;
}

export interface ParsedPoint {
  id: string;
  name: string;
  description?: string;
  latitude: number;
  longitude: number;
  address?: string;
  color: string;
  categoryIds?: string[];
  status: PointStatus;
  source: 'google_maps' | 'osm';
  originalId?: string;
  importedAt: string;
  rating?: number;
}

/**
 * Single row of the backend import preview (dry-run) response.
 * Shape mirrors `points_preview[]` from `POST /api/user-points/import/?dry_run=true`.
 */
export interface ImportPreviewPoint {
  name: string;
  description?: string | null;
  latitude: number;
  longitude: number;
  address?: string | null;
  color: string;
  status: string;
  source: string;
  originalId?: string | null;
  categoryIds: string[];
}

/** Skipped includes invalid rows and, only for skip policy, duplicates. */
export interface ImportPreviewSummary extends ImportCounts {
  valid: number | null;
  duplicates: number | null;
  warnings: string[];
}

/**
 * Normalized result of a dry-run preview call.
 */
export interface ImportPreviewResult {
  importId: string | null;
  dryRun: true;
  source: string;
  dedupePolicy: DedupePolicy | null;
  points: ImportPreviewPoint[];
  summary: ImportPreviewSummary;
}

/**
 * Лёгкий пин точки — shape `fields=pins` и `points[]` вьюпорта бэкенда (#3129,
 * #3172): ~110 байт против ~440 у полной карточки. Общая коллекция
 * `userPointsAll` держит именно пины (#3161); полная карточка подгружается
 * окном по `ids=` (`components/UserPoints/userPointDetailsStore.ts`).
 * `category_ids` появляется после #3172; до него фильтр категорий — по имени.
 */
export interface UserPointPin {
  id: number;
  latitude: number;
  longitude: number;
  color: string;
  status: PointStatus;
  category?: string | null;
  category_ids?: number[];
  /**
   * Название точки — подпись маркера и native-callout без полной карточки (#3185).
   * `null`, когда бэкенд считает имя заглушкой (как `name` полной карточки).
   */
  name?: string | null;
}

export interface PointFilters {
  colors?: string[];
  categoryIds?: string[];
  siteCategories?: string[];
  statuses?: PointStatus[];
  radiusKm?: number | null; // null = all points, number = radius in km
  page?: number;
  perPage?: number;
  bounds?: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  radius?: {
    center: { lat: number; lng: number };
    meters: number;
  };
  search?: string;
  dateRange?: {
    from?: string;
    to?: string;
  };
  sortBy?: 'name' | 'date' | 'distance' | 'rating';
  sortOrder?: 'asc' | 'desc';
}

export interface RouteRequest {
  origin: {
    lat: number;
    lng: number;
    label?: string;
  };
  destinations: string[];
  transportMode: 'car' | 'bike' | 'foot' | 'transit';
  optimize?: boolean;
  maxDistance?: number;
  maxDuration?: number;
  avoidTolls?: boolean;
  avoidHighways?: boolean;
}

export interface RouteStep {
  instruction: string;
  distance: number;
  duration: number;
  coordinates: Array<{ lat: number; lng: number }>;
}

export interface RouteResponse {
  route: {
    points: Array<{ lat: number; lng: number }>;
    distance: number;
    duration: number;
    steps: RouteStep[];
  };
  waypoints: Array<{
    pointId: string;
    order: number;
    arrivalTime?: string;
    distanceFromPrevious: number;
    durationFromPrevious: number;
  }>;
  stats: {
    totalDistance: number;
    totalDuration: number;
    estimatedCost?: number;
  };
}

export interface RecommendationRequest {
  count: number;
  maxDistance?: number;
  maxDuration?: number;
  preferredColors?: string[];
  preferredCategoryIds?: string[];
  excludeVisited?: boolean;
  currentLocation?: { lat: number; lng: number };
  timeOfDay?: 'morning' | 'afternoon' | 'evening';
  weather?: 'sunny' | 'rainy' | 'cloudy';
}

export interface RecommendationResponse {
  recommendations: Array<{
    point: ImportedPoint;
    score: number;
    reasons: string[];
    distance?: number;
    duration?: number;
  }>;
}

/**
 * Время в пути от текущей геолокации до точки (OSRM). Один тип на карточку,
 * попап и хук `useDriveInfoQuery` — раньше объявлялся в шести файлах (#3135).
 */
export type DriveInfo =
  | { status: 'loading' }
  | { status: 'ok'; distanceKm: number; durationMin: number }
  | { status: 'error' };

export const STATUS_LABELS: Record<PointStatus, string> = {
  visited: 'Посещено',
  want_to_visit: 'Хочу посетить',
  planning: 'Планирую',
  archived: 'Архив'
};
