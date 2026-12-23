export type LngLat = [number, number];

export interface RouteWaypoint {
  name?: string;
  description?: string;
  coordinates: LngLat;
}

export interface RouteExportInput {
  name?: string;
  description?: string;
  sourceName?: string;
  sourceUrl?: string;
  /** GPX `<metadata><author><name>` — автор маршрута. */
  author?: string;
  /**
   * GPX: дополнительно повторить waypoints в том же порядке как `<rte>/<rtept>`,
   * чтобы навигатор импортировал их как маршрут, а не как разрозненные точки.
   */
  includeRoute?: boolean;
  /** Route track coordinates in legacy Metravel format: [lng, lat] */
  track?: LngLat[];
  /** Explicit disjoint lines; never flattened into one continuous geometry. */
  trackSegments?: LngLat[][];
  /** Invalid source points removed before building the export input. */
  skippedInvalidPoints?: number;
  /** Optional waypoints (start/end or standalone points) */
  waypoints?: RouteWaypoint[];
  /** ISO datetime string; defaults to now */
  time?: string;
}

export interface RouteExportResult {
  content: string;
  mimeType: string;
  filename: string;
}

/** Format-neutral export diagnostics: localize only when producing document text. */
export interface RouteExportDiagnostics {
  skippedInvalidPoints: number;
  originalTrackPoints: number;
  exportedTrackPoints: number;
}

export interface RouteExportDocument {
  name: string;
  time: string;
  fileBaseName: string;
  description?: string;
  author?: string;
  sourceName?: string;
  sourceUrl?: string;
  includeRoute: boolean;
  track: LngLat[];
  trackSegments?: LngLat[][];
  waypoints: RouteWaypoint[];
  diagnostics: RouteExportDiagnostics;
}
