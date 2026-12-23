import type { OfflinePackageManifest } from './types'
/** Native filesystem maintenance is never run by browser clients. */
export async function runOfflineOrphanCleanup(_manifests: readonly OfflinePackageManifest[], _busyKey: (key: string) => boolean): Promise<number> { return 0 }
