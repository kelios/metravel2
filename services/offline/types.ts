export type OfflineContentType = 'travel' | 'article' | 'quest' | 'game' | 'map-region';

export type OfflineAuthScope = 'public' | `user:${string}`;

export type OfflinePackageStatus = 'downloading' | 'ready' | 'failed';

export interface OfflineStoredAsset {
  id: string;
  uri: string;
  bytes: number;
}

export interface OfflinePackagePayload<T = unknown> {
  schemaVersion: 1;
  operationId?: string;
  snapshot: T;
  assets: OfflineStoredAsset[];
}

export interface OfflinePackageManifest {
  schemaVersion: 1;
  operationId?: string;
  key: string;
  type: OfflineContentType;
  sourceId: string;
  authScope: OfflineAuthScope;
  route: string;
  title: string;
  status: OfflinePackageStatus;
  pinned: boolean;
  includePhotos: boolean;
  savedAt: number;
  updatedAt: number | null;
  lastOpenedAt: number;
  etag: string | null;
  bytes: number;
  assetCount: number;
  /** Old travel assets are all photos. An empty index means the slot was explicitly filtered. */
  gameAssetCount?: number;
  activityIds?: string[];
}

export interface SaveOfflinePackageInput<T = unknown> {
  operationId?: string;
  key: string;
  type: OfflineContentType;
  sourceId: string | number;
  authScope?: OfflineAuthScope;
  route: string;
  title: string;
  pinned?: boolean;
  /** Keep an existing ready, pinned package during a passive cache write. */
  preservePinnedReady?: boolean;
  includePhotos?: boolean;
  snapshot: T;
  assets?: OfflineStoredAsset[];
  gameAssetCount?: number;
  activityIds?: string[];
  etag?: string | null;
  /** Bytes stored by a domain outside packageStore (for example native map tiles). */
  additionalBytes?: number;
  now?: number;
}

export interface OfflineStorageSummary {
  packageCount: number;
  pinnedCount: number;
  recentCount: number;
  bytes: number;
}

export type OfflineOperationStatus = 'downloading' | 'failed';

export interface OfflinePackageOperation {
  key: string;
  type: OfflineContentType;
  sourceId: string;
  route: string;
  title: string;
  status: OfflineOperationStatus;
  done: number;
  total: number;
  errorCode: string | null;
  startedAt: number;
  resumeIncludePhotos?: boolean;
}
