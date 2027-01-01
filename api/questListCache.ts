// Каталог — `quest-list:v2:{locale}`; чтение — своя локаль, затем остальные,
// затем легаси `quest-list:v1` (это `ru`, не мигрируется; первая запись v2 его
// удаляет).
import AsyncStorage from '@react-native-async-storage/async-storage';
import questListStorage from './questListStorage';
import { SUPPORTED_LOCALES } from '@/i18n/config';
import type { ApiQuestMeta } from '@/api/questTypes';

export const QUEST_LIST_CACHE_KEY_PREFIX = 'quest-list:v2:';
export const QUEST_LIST_CACHE_VERSION = 2;
export const questListCacheKey = (locale: string): string => `${QUEST_LIST_CACHE_KEY_PREFIX}${locale}`;
export const LEGACY_QUEST_LIST_CACHE_KEY = 'quest-list:v1';
const LEGACY_QUEST_LIST_CACHE_VERSION = 1;

type CachedQuestsListEnvelope = {
    version: number;
    savedAt: number;
    list: ApiQuestMeta[];
};

/**
 * Снимает персональные поля каталога. Ключ каталога один на
 * устройство, а не на аккаунт: после выхода или входа под другим пользователем
 * прежний владелец отдавал бы следующему свои «Пройден» и свою оценку (#1793).
 *
 * Чистим и при записи (персональное не попадает в хранилище вовсе), и при
 * чтении — кэши, записанные прежними версиями клиента, иначе продолжали бы
 * отдавать чужой статус до первого удачного онлайн-обновления.
 *
 * Общие поля (`rating_avg`, `rating_count`, `completions_count`, `views_count`,
 * `first_completer`) одинаковы для всех и остаются в кэше — на `completions_count`
 * и `views_count` опирается офлайн-отбор популярных для промо-блока (#1798).
 */
function stripPersonalQuestFields(list: ApiQuestMeta[]): ApiQuestMeta[] {
    return list.map(({ verified_route: _discardedRouteProof, ...quest }) => ({
        ...quest,
        is_completed_by_me: false,
        user_rating: null,
        personal_status_unavailable: true,
    }));
}

async function readQuestsListEnvelope(
    key: string,
    version: number,
    storage: Pick<typeof AsyncStorage, 'getItem'> = AsyncStorage,
): Promise<ApiQuestMeta[] | null> {
    try {
        const raw = await storage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<CachedQuestsListEnvelope>;
        if (!parsed || parsed.version !== version || !Array.isArray(parsed.list)) return null;
        // A malformed row invalidates the snapshot. Try the next complete copy.
        if (parsed.list.some(row => !row || typeof row !== 'object' || Array.isArray(row))) return null;
        return parsed.list;
    } catch {
        // Приватный режим / повреждённый JSON — ведём себя как без кэша.
        return null;
    }
}

/**
 * Читает сырой список квестов из офлайн-кэша (null — если нет/повреждён/другая
 * версия): сначала копия на `locale`, затем на любой другой локали, затем
 * легаси-копия до переводов. Персональные поля снимаются: см.
 * `stripPersonalQuestFields`.
 */
export async function readCachedQuestsList(locale: string): Promise<ApiQuestMeta[] | null> {
    const fallbacks = SUPPORTED_LOCALES.filter((item) => item !== locale);
    for (const candidate of [locale, ...fallbacks]) {
        const key = questListCacheKey(candidate);
        // Try the pre-upgrade copy in this language before other languages.
        const list = await readQuestsListEnvelope(key, QUEST_LIST_CACHE_VERSION, questListStorage)
            ?? (questListStorage !== AsyncStorage ? await readQuestsListEnvelope(key, QUEST_LIST_CACHE_VERSION) : null);
        if (list) return stripPersonalQuestFields(list);
    }
    const legacy = await readQuestsListEnvelope(LEGACY_QUEST_LIST_CACHE_KEY, LEGACY_QUEST_LIST_CACHE_VERSION);
    return legacy ? stripPersonalQuestFields(legacy) : null;
}

/**
 * Пишет сырой список квестов на `locale` в офлайн-кэш (best-effort, ошибки
 * записи глушим). Персональные поля не сохраняются: см. `stripPersonalQuestFields`.
 * После записи легаси `quest-list:v1` недостижим — копия v2 читается раньше, —
 * поэтому удаляется, а не держит в хранилище лишний каталог.
 */
export async function writeCachedQuestsList(
    list: ApiQuestMeta[],
    locale: string,
    savedAt: number = Date.now(),
): Promise<void> {
    const envelope: CachedQuestsListEnvelope = {
        version: QUEST_LIST_CACHE_VERSION,
        savedAt,
        list: stripPersonalQuestFields(list),
    };
    try {
        const key = questListCacheKey(locale);
        await questListStorage.setItem(key, JSON.stringify(envelope));
        // Retire only this locale's old copy after the replacement commits.
        if (questListStorage !== AsyncStorage) await AsyncStorage.removeItem(key);
        await AsyncStorage.removeItem(LEGACY_QUEST_LIST_CACHE_KEY);
    } catch (err) {
        console.warn('Failed to cache quests list for offline:', err);
    }
}
