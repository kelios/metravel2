import type { OfflineStoredAsset } from './types';
import type { OfflineRemovalIntent } from './offlineRemovalJournal.types';
export type { OfflineRemovalIntent } from './offlineRemovalJournal.types';

// Browser tabs, including old deployed clients, cannot share the native
// catalog lease. Never replay a destructive native intent in a web client.
export async function readNativeRemovalIntents(): Promise<OfflineRemovalIntent[]> {
  throw new Error('OFFLINE_NATIVE_REMOVAL_JOURNAL_UNAVAILABLE');
}
export async function writeNativeRemovalIntents(_intents: readonly OfflineRemovalIntent[]): Promise<void> {
  throw new Error('OFFLINE_NATIVE_REMOVAL_JOURNAL_UNAVAILABLE');
}
export function ownedRemovalAssets(_key: string, _assets: readonly OfflineStoredAsset[]): OfflineStoredAsset[] { return []; }

export async function removeNativeRemovalAssets(_key: string, _assets: readonly OfflineStoredAsset[]): Promise<void> {
  throw new Error('OFFLINE_NATIVE_REMOVAL_JOURNAL_UNAVAILABLE');
}
