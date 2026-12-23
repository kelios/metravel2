/** Browser origin quota is approximate, not a reservation or physical disk space. */
export async function readAvailableOfflineStorageBytes(): Promise<number | null> {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.storage?.estimate !== 'function') return null;
    const { quota, usage } = await navigator.storage.estimate();
    if (typeof quota !== 'number' || typeof usage !== 'number' ||
      !Number.isFinite(quota) || !Number.isFinite(usage) || quota < 0 || usage < 0) return null;
    return Math.max(0, Math.floor(quota - usage));
  } catch { return null; }
}
