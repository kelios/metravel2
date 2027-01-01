import { readPackageRecord, writePackageRecord } from '@/services/offline/packageRecords.web';

// Reuse only the IndexedDB transaction layer. The quest-list: namespace is
// independent of individual quest: packages and their manifest.
export default {
    async getItem(key: string): Promise<string | null> {
        const payload = await readPackageRecord<string>(key);
        return typeof payload?.snapshot === 'string' ? payload.snapshot : null;
    },

    setItem(key: string, value: string): Promise<void> {
        return writePackageRecord(key, { schemaVersion: 1, snapshot: value, assets: [] });
    },
};
