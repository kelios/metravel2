import { devWarn } from '@/utils/logger'
import type { OfflinePackageManifest, OfflineStoredAsset } from './types'

type StagedPackage<T> = { snapshot: T; assets: OfflineStoredAsset[] }
type Disposition = { manifest: OfflinePackageManifest; stagedAssetsAccepted: boolean }
type ProgressReporter = (done: number, total: number) => void

/** Internal signal that rollback could not verify ownership of staged bytes.
 * Public callers still receive the original storage/manifest failure. */
export class OfflinePackageRollbackUncertain extends Error {
  constructor(readonly originalError: unknown) {
    super('OFFLINE_PACKAGE_ROLLBACK_UNCERTAIN')
  }
}

async function removeStagedAssets(assets: OfflineStoredAsset[]): Promise<void> {
  const { default: offlineAssets } = await import('./offlineAssets')
  await offlineAssets.remove(assets)
}

/** The stage owns exclusively newly downloaded assets until the manifest
 * accepts them. Failure before commit releases only those assets, exactly
 * once. Notifications after commit must never delete the accepted package. */
export async function commitOfflinePackageTransaction<T>({
  stage,
  commit,
  signal,
  onProgress,
  includePhotos,
  afterCommit,
  remove = removeStagedAssets,
}: {
  stage: () => StagedPackage<T> | Promise<StagedPackage<T>>
  commit: (staged: StagedPackage<T>) => Promise<Disposition>
  signal?: AbortSignal
  onProgress?: ProgressReporter
  includePhotos?: boolean
  afterCommit?: (result: Disposition) => void | Promise<void>
  remove?: (assets: OfflineStoredAsset[]) => Promise<void>
}): Promise<OfflinePackageManifest> {
  onProgress?.(0, 1)
  // Packaging itself owns partial downloads if it rejects before returning.
  const staged = await stage()
  const discard = async () => {
    if (!staged.assets.length) return
    try { await remove(staged.assets) }
    catch { devWarn('[offlinePackageTransaction] staged asset cleanup failed') }
  }
  let disposition: Disposition
  try {
    if (signal?.aborted) throw Object.assign(new Error('OFFLINE_OPERATION_ABORTED'), { name: 'AbortError' })
    disposition = await commit(staged)
  } catch (error) {
    if (error instanceof OfflinePackageRollbackUncertain) {
      // A surviving payload may still reference these files. Do not delete
      // uncertain ownership; retain for recovery and report the failure.
      devWarn('[offlinePackageTransaction] rollback uncertain; staged assets retained')
      throw error.originalError
    }
    await discard()
    throw error
  }
  if (!disposition.stagedAssetsAccepted) await discard()
  // The committed manifest is authoritative. Migration/progress observers
  // are best-effort after commit and get a diagnostic, not destructive rollback.
  try { await afterCommit?.(disposition) }
  catch { devWarn('[offlinePackageTransaction] post-commit migration failed') }
  const total = includePhotos ? Math.max(1, staged.assets.length) : 1
  try { onProgress?.(total, total) }
  catch { devWarn('[offlinePackageTransaction] post-commit progress notification failed') }
  return disposition.manifest
}
