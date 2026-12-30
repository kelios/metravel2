import type { RouteResultPublisher } from '@/types/route';
// components/MapPage/map/types.ts
import type { MapUiApi } from '@/types/mapUi';
import type { MapClusterBBox, MapClustersFilters } from '@/api/map';
import type { MapPlaceRequestsLayer } from '@/hooks/map/useMapPlaceRequests';

// Re-export shared types from map-core for backward compatibility
export type { Point, Coordinates, TransportMode, MapMode } from '@/components/map-core/types';
import type { Point, TransportMode, MapMode, Coordinates } from '@/components/map-core/types';

export interface MapProps {
  travel?: { data?: Point[]; total?: number | null };
  /**
   * Web startup gate: the first result set has either resolved or failed, so the
   * renderer can apply its final initial view before attaching the base tiles.
   * Native adapters ignore this optional prop.
   */
  initialResultsSettled?: boolean;
  /** Successful, current, settled near-route search (not a failed empty response). */
  routeResultsConfirmed?: boolean;
  /** Explicit URL target of the main web map, independent from search results. */
  urlSelectedPlace?: Point | null;
  placeRequestsLayer?: MapPlaceRequestsLayer;
  coordinates: Coordinates;
  /**
   * True when `coordinates` is a non-user viewport/search anchor. Only explicit
   * false allows the legacy map to derive a user position from this prop;
   * undefined fails closed.
   */
  coordinatesAreFallback?: boolean;
  userLocation?: Coordinates | null;
  routePoints: [number, number][];
  fullRouteCoords?: [number, number][];
  rebuildRevision?: number;
  publishRouteResult?: RouteResultPublisher;
  setRoutePoints?: (points: [number, number][]) => void;
  onMapClick: (lng: number, lat: number) => void;
  mode: MapMode;
  transportMode: TransportMode;
  setRouteDistance: (distance: number) => void;
  setRouteDuration?: (durationSeconds: number) => void;
  setFullRouteCoords: (coords: [number, number][]) => void;
  setRouteElevationStats?: (gainMeters: number | null, lossMeters: number | null) => void;
  setRoutingLoading?: (loading: boolean) => void;
  setRoutingError?: (error: string | null) => void;
  radius?: string;
  /** Keep radius-based filtering without drawing the search circle. */
  showRadiusCircle?: boolean;
  mapClusterFilters?: MapClustersFilters;
  /**
   * True when a category filter is active but its names did not resolve to
   * numeric backend IDs, so the server-cluster endpoint can't filter by category
   * and returns everything. When true the map renders the client-side
   * name-filtered dataset instead of the (unfiltered) server clusters, so
   * deselecting a category actually removes its markers.
   */
  categoryFilterUnresolved?: boolean;
  onMapUiApiReady?: (api: MapUiApi | null) => void;
  onUserLocationChange?: (loc: Coordinates | null) => void;
  /** Delegate an explicit location/center request to the owning state hook. */
  onRequestUserLocation?: () => void | Promise<void>;
  /**
   * F-49 — fired (debounced) on map pan/zoom end with the new map center, so the
   * caller can offer a Google-Maps-style "Search this area" action.
   */
  onMapMove?: (center: MapMovePayload) => void;
  hideFloatingControls?: boolean;
  /**
   * #207 — mobile-web: fired when a single (non-cluster) marker is tapped, so the
   * caller can show a bottom card instead of the anchored Leaflet popup.
   */
  onMarkerSelect?: (point: Point) => void;
  /**
   * #2908 — телеметрия тапа по маркеру; передаёт только экран /map. Без него
   * карта ничего не шлёт (квесты, планировщик, точки пользователя).
   */
  onMarkerOpened?: (point: Point, surface: 'popup' | 'card') => void;
  /** #207 — fired on an empty-map tap so the caller can dismiss the bottom card. */
  onMapBackgroundTap?: () => void;
  /**
   * When true, a single-marker tap pans/zooms to the point but does NOT open the
   * Leaflet popup (the caller renders a bottom card via onMarkerSelect instead).
   */
  suppressLeafletPopupOnSelect?: boolean;
  /**
   * When true, the map renders ONLY the points passed via `travel.data` and never
   * queries the server-side travel/places cluster endpoint (`/api/map/clusters/`).
   * Used by the quests map (`/quests`), which passes its own quest markers and must
   * not show travel/places points. Defaults to false so /map, /travels and
   * /travel/[id] keep their server-clustered travel layer.
   */
  pointsOnly?: boolean;
  /** Native: quest catalog presentation; not ordinary personal points or route maps. */
  questCatalog?: boolean;
  /**
   * Кадр поверхности со своим набором точек (`pointsOnly`). `undefined` — поверхность
   * кадром не управляет; `null` — управляет, но отдельной цели нет (поиск, область, страна).
   */
  pointSetFit?: PointSetFit | null;
}

/** Цель кадра. Карта двигается на смену `key`, а не на обновление точек под ним. */
export type PointSetFit = {
  key: string;
  /** Точки кадра; без них — весь показанный набор. */
  points?: Pick<Point, 'coord'>[];
  /** Цель пришла сама, а не выбором человека: уступает уже сделанному жесту. */
  passive?: boolean;
};

export type MapMovePayload = Coordinates & {
  bbox?: MapClusterBBox;
  zoom?: number;
  userInitiated?: boolean;
};

export interface ClusterData {
  key: string;
  count: number;
  center: [number, number];
  bounds: [[number, number], [number, number]];
  items: Point[];
}
