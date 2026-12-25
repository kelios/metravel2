import type { OfflinePackagePayload } from './types';

export interface OfflinePackageWriteResult {
  bytes: number;
  includesAssetBytes: boolean;
}

export type OfflineRemovalSnapshot = { payload: OfflinePackagePayload | null; revision: string | null };

export interface OfflinePackageStore {
  read<T>(key: string): Promise<OfflinePackagePayload<T> | null>;
  write<T>(key: string, payload: OfflinePackagePayload<T>): Promise<OfflinePackageWriteResult>;
  remove(key: string): Promise<void>;
  /** Web only: capture an IDB generation, then compare-and-delete atomically. */
  readForRemoval?(key: string): Promise<OfflineRemovalSnapshot>;
  removeIfRevision?(key: string, revision: string, captured: OfflinePackagePayload): Promise<boolean>;
}
