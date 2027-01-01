import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import android from '@/api/questListStorage.android';
import web from '@/api/questListStorage.web';
import {
    LEGACY_QUEST_LIST_CACHE_KEY, questListCacheKey, readCachedQuestsList, writeCachedQuestsList,
} from '@/api/questListCache';
import type { ApiQuestMeta } from '@/api/questTypes';

const mockLegacy = new Map<string, string>();
const mockFiles = new Map<string, string>();
const mockRecords = new Map<string, unknown>();
let mockStorage: typeof android | typeof web;

jest.mock('@/api/questListStorage', () => ({
    __esModule: true,
    get default() { return mockStorage; },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockLegacy.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
        if (value.length > 2 * 1024 * 1024) throw new Error('row too large');
        mockLegacy.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => { mockLegacy.delete(key); }),
}));
jest.mock('expo-file-system/legacy', () => ({
    documentDirectory: 'file:///documents/',
    getInfoAsync: async (path: string) => ({ exists: mockFiles.has(path) }),
    readAsStringAsync: jest.fn(async (path: string) => mockFiles.get(path)),
    writeAsStringAsync: jest.fn(async (path: string, value: string) => { mockFiles.set(path, value); }),
    moveAsync: jest.fn(async ({ from, to }) => {
        if (!mockFiles.has(from)) throw new Error('missing staging file');
        mockFiles.set(to, mockFiles.get(from)!);
        mockFiles.delete(from);
    }),
    deleteAsync: async (path: string) => { mockFiles.delete(path); },
}));
// This suite must exercise the actual shared record layer without the
// deferred package-removal graph or per-package byte accounting.
jest.mock('@/services/offline/packageStore.web', () => { throw new Error('unexpected package store import'); });
jest.mock('@/services/offline/byteLength', () => { throw new Error('unexpected byte counter import'); });

const originalIDB = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
let nextPut: 'complete' | 'abort' | 'pause' = 'complete';
let finishPut: (() => void) | undefined;

function openDatabase(name: string, version: number) {
    if (name !== 'metravel-offline-v1' || version !== 1) throw new Error('wrong database');
    const result = {
        close: jest.fn(),
        transaction(store: string, mode: string) {
            if (store !== 'packages') throw new Error('wrong store');
            const tx = {
                oncomplete: undefined as (() => void) | undefined,
                onabort: undefined as (() => void) | undefined,
                objectStore: () => ({
                    get(id: string) {
                        const request = { result: mockRecords.get(id), onsuccess: undefined as (() => void) | undefined };
                        queueMicrotask(() => request.onsuccess?.());
                        return request;
                    },
                    put(value: unknown, id: string) {
                        if (mode !== 'readwrite') throw new Error('read-only transaction');
                        const action = nextPut;
                        nextPut = 'complete';
                        const commit = () => {
                            mockRecords.set(id, value);
                            tx.oncomplete?.();
                        };
                        if (action === 'pause') finishPut = commit;
                        else queueMicrotask(action === 'abort' ? () => tx.onabort?.() : commit);
                    },
                }),
            };
            return tx;
        },
    };
    const request = { result, onsuccess: undefined as (() => void) | undefined };
    queueMicrotask(() => request.onsuccess?.());
    return request;
}

const row = (id: number): ApiQuestMeta => ({
    id, quest_id: String(id), title: 'Прогулка', points: 2, city_id: '1', city_name: 'Минск',
    lat: '53.9', lng: '27.56', duration_min: 60, difficulty: 'easy', tags: null, pet_friendly: false,
    cover_url: 'https://example.test/cover.jpg', rating_avg: 4, rating_count: 7, user_rating: 5,
    completions_count: 3, is_completed_by_me: true, first_completer: null, verified_route: { distance_m: 100 },
});
const key = questListCacheKey('pl');

beforeEach(() => {
    jest.clearAllMocks();
    mockFiles.clear();
    mockRecords.clear();
    mockLegacy.clear();
    nextPut = 'complete';
    finishPut = undefined;
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open: openDatabase } });
});

afterEach(() => {
    if (originalIDB) Object.defineProperty(globalThis, 'indexedDB', originalIDB);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
});

describe.each([['Android', android], ['web', web]] as const)('%s public quest list', (_, storage) => {
    beforeEach(() => { mockStorage = storage; });

    it('persists 5000 rows in order beyond the old database budget without personal fields', async () => {
        const title = 'Маршрут '.repeat(100);
        const list = Array.from({ length: 5000 }, (__, id) => ({ ...row(id), title }));
        await writeCachedQuestsList(list, 'pl');
        const raw = await storage.getItem(key);
        expect(Buffer.byteLength(raw ?? '')).toBeGreaterThan(7 * 1024 * 1024);
        expect(AsyncStorage.setItem).not.toHaveBeenCalled();
        const saved = JSON.parse(raw!);
        expect(saved.list[0]).toMatchObject({ is_completed_by_me: false, user_rating: null, personal_status_unavailable: true });
        expect(saved.list[0]).not.toHaveProperty('verified_route');
        expect((await readCachedQuestsList('pl'))?.map(item => item.id)).toEqual(list.map(item => item.id));
    });

    it('prefers a readable old copy of this locale until replacement commits', async () => {
        await writeCachedQuestsList([row(1)], 'ru');
        const legacy = JSON.stringify({ version: 2, list: [row(2)] });
        await AsyncStorage.setItem(key, legacy);
        await AsyncStorage.setItem(LEGACY_QUEST_LIST_CACHE_KEY, JSON.stringify({ version: 1, list: [row(3)] }));
        await storage.setItem(key, JSON.stringify({ version: 2, list: [row(9), null] }));
        expect((await readCachedQuestsList('pl'))?.map(item => item.id)).toEqual([2]);
        await storage.setItem(key, '{');
        expect((await readCachedQuestsList('pl'))?.[0]).toMatchObject({ id: 2, user_rating: null, is_completed_by_me: false });
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        if (storage === android) jest.mocked(FileSystem.moveAsync).mockRejectedValueOnce(new Error('disk full'));
        else nextPut = 'abort';
        await writeCachedQuestsList([row(4)], 'pl');
        warn.mockRestore();
        expect(await AsyncStorage.getItem(key)).toBe(legacy);
        expect(await AsyncStorage.getItem(LEGACY_QUEST_LIST_CACHE_KEY)).toBeTruthy();
        expect((await readCachedQuestsList('pl'))?.[0].id).toBe(2);

        await writeCachedQuestsList([row(5)], 'pl');
        expect(await AsyncStorage.getItem(key)).toBeNull();
        expect(await AsyncStorage.getItem(LEGACY_QUEST_LIST_CACHE_KEY)).toBeNull();
        expect((await readCachedQuestsList('pl'))?.[0].id).toBe(5);
        expect((await readCachedQuestsList('ru'))?.[0].id).toBe(1);
    });
});

it('serializes overlapping Android replacements and discards a partial staged file', async () => {
    await Promise.all([android.setItem(key, 'first'), android.setItem(key, 'second')]);
    expect(await android.getItem(key)).toBe('second');
    jest.mocked(FileSystem.readAsStringAsync).mockResolvedValueOnce('part');
    await expect(android.setItem(key, 'partial')).rejects.toThrow('INCOMPLETE');
    expect(await android.getItem(key)).toBe('second');
    expect(mockFiles.size).toBe(1);
});

it('keeps the previous web list after put until the IndexedDB transaction completes', async () => {
    mockStorage = web;
    await AsyncStorage.setItem(key, JSON.stringify({ version: 2, list: [row(3)] }));
    nextPut = 'pause';
    const writing = writeCachedQuestsList([row(4)], 'pl');
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(finishPut).toBeDefined();
    expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
    expect((await readCachedQuestsList('pl'))?.[0].id).toBe(3);
    finishPut!();
    await writing;
    expect(await AsyncStorage.getItem(key)).toBeNull();
    expect(mockRecords.get(key)).toMatchObject({ schemaVersion: 1, assets: [], snapshot: expect.any(String) });
    expect((await readCachedQuestsList('pl'))?.[0].id).toBe(4);
});
