// api/questBundleCache.ts
// Офлайн-снимок ApiQuestBundle без ключей ответов и персонального статуса.
//
// Язык контента (#2197): сохранённый квест — ОДНА запись `quest:{questId}` в
// OfflineCatalog, его снимок несёт `content_locale`, поэтому любая сохранённая
// копия читается как есть (лучше пройти квест на другом языке, чем потерять его
// без сети), а список офлайна не плодит дубли одного квеста по языкам. Легаси-
// ключ `quest-bundle:{id}` — копия до переводов, то есть `ru`; форма бандла
// выросла только необязательными полями, поэтому его версия не меняется.
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ApiQuestBundle } from '@/api/quests';
import { publicQuestSnapshot } from '@/services/offline/questSnapshot';
import { readQuestOffline, saveQuestOffline } from '@/services/offline/questOfflineAdapter';
import { questPackageIdentity, readQuestBundleDenial } from '@/services/offline/questBundleDenial';

export const QUEST_BUNDLE_CACHE_PREFIX = 'quest-bundle:';
export const QUEST_BUNDLE_CACHE_VERSION = 1;

export {
    LEGACY_QUEST_LIST_CACHE_KEY,
    QUEST_LIST_CACHE_KEY_PREFIX,
    QUEST_LIST_CACHE_VERSION,
    questListCacheKey,
    readCachedQuestsList,
    writeCachedQuestsList,
} from '@/api/questListCache';

type CachedQuestBundleEnvelope = {
    version: number;
    savedAt: number;
    bundle: ApiQuestBundle;
};

const cacheKey = (questId: string): string => `${QUEST_BUNDLE_CACHE_PREFIX}${questId}`;

/** Читает публичный бандл квеста из офлайн-кэша (null — если нет/повреждён/другая версия). */
export async function readCachedQuestBundle(questId: string): Promise<ApiQuestBundle | null> {
    let id: string;
    try { id = questPackageIdentity(questId); if (await readQuestBundleDenial(id)) return null; }
    catch { return null; }
    const catalogBundle = await readQuestOffline(id);
    if (catalogBundle) return catalogBundle;
    try {
        const raw = await AsyncStorage.getItem(cacheKey(id));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<CachedQuestBundleEnvelope>;
        if (!parsed || parsed.version !== QUEST_BUNDLE_CACHE_VERSION || !parsed.bundle) return null;
        // One-way migration: keep the legacy value readable until the catalog
        // commit succeeds, then remove it so it cannot remain a second writable
        // quest-package source.
        const snapshot = publicQuestSnapshot(parsed.bundle);
        const migrated = await saveQuestOffline(snapshot, {
            pinned: false,
            includePhotos: false,
            preservePinnedReady: true,
        }).catch(() => null);
        if (migrated) {
            await AsyncStorage.removeItem(cacheKey(id)).catch(() => undefined);
        }
        return await readQuestBundleDenial(id) ? null : snapshot;
    } catch {
        // Приватный режим / повреждённый JSON — ведём себя как без кэша.
        return null;
    }
}

/** Пишет публичный бандл квеста в единый OfflineCatalog (best-effort). */
export async function writeCachedQuestBundle(
    questId: string,
    bundle: ApiQuestBundle,
    _savedAt: number = Date.now(),
): Promise<void> {
    const id = String(questId || '').trim();
    if (!id) return;
    try {
        const saved = await saveQuestOffline(bundle, {
            pinned: false,
            includePhotos: false,
            preservePinnedReady: true,
        });
        if (saved) await AsyncStorage.removeItem(cacheKey(id));
    } catch (err) {
        console.warn('Failed to cache quest bundle for offline:', err);
    }
}
