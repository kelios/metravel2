import type { OfflineStoredAsset } from './types';

/** A bounded native-only recovery record, written before the visible manifest
 * is removed. No private payload or answer data is copied into AsyncStorage. */
export type OfflineRemovalIntent = {
  version: 1;
  key: string;
  manifestIdentity: string;
  assets: OfflineStoredAsset[];
};
