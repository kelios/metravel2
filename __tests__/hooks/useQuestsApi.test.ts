import { createElement, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Управляемый статус сети для офлайн-сценариев синхронизации прогресса.
let mockIsConnected = true;

jest.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({
    isConnected: mockIsConnected,
    isInternetReachable: mockIsConnected,
    type: 'unknown',
  }),
}));

// Mock the API module
const mockFetchQuestsList = jest.fn();
const mockFetchQuestsByCity = jest.fn();
const mockFetchQuestsPreview = jest.fn();
const mockFetchQuestByQuestId = jest.fn();
const mockReadOrCreateProgress = jest.fn();
const mockUpdateProgress = jest.fn();
const mockFetchQuestProgress = jest.fn();
const mockDeleteProgress = jest.fn();

jest.mock('@/api/questBundleCache', () => ({ writeCachedQuestBundle: jest.fn() }));

jest.mock('@/api/quests', () => ({
  fetchQuestsByCity: (...args: unknown[]) => mockFetchQuestsByCity(...args),
  fetchQuestsList: (...args: any[]) => mockFetchQuestsList(...args),
  fetchQuestsPreview: (...args: any[]) => mockFetchQuestsPreview(...args),
  fetchQuestByQuestId: (...args: any[]) => mockFetchQuestByQuestId(...args),
  // #1905: чтение → слияние → запись сериализованы очередью писателей квеста;
  // мок отдаёт задаче серверную запись ровно как настоящий `withQuestProgress`.
  withQuestProgress: (questId: string, task: (progress: any) => Promise<unknown>) =>
    Promise.resolve(mockReadOrCreateProgress(questId)).then((progress) => task(progress)),
  fetchQuestProgress: (...args: any[]) => mockFetchQuestProgress(...args),
  updateProgress: (...args: any[]) => mockUpdateProgress(...args),
  deleteProgress: (...args: any[]) => mockDeleteProgress(...args),
}));

// Mock adapters — pass through for simplicity
jest.mock('@/utils/questAdapters', () => ({
  adaptMeta: (m: any) => ({
    id: m.quest_id,
    title: m.title,
    points: parseInt(String(m.points), 10) || 0,
    cityId: m.city_id,
    lat: parseFloat(String(m.lat)),
    lng: parseFloat(String(m.lng)),
    cover: m.cover_url ?? undefined,
    durationMin: m.duration_min ?? undefined,
    difficulty: m.difficulty || undefined,
    tags: jest.requireActual<typeof import('@/utils/questTags')>('@/utils/questTags').questTagNames(m.tags),
    countryCode: m.country_code,
    isCompletedByMe: m.is_completed_by_me,
    completionsCount: m.completions_count,
  }),
  adaptBundle: (b: any) => ({
    id: b.id,
    questId: b.quest_id,
    title: b.title,
    steps: [],
    finale: { text: '' },
    storageKey: b.storage_key,
    city: { name: b.city?.name, lat: 0, lng: 0 },
    coverUrl: b.cover_url ?? undefined,
  }),
}));

import {
  useQuestsList,
  useQuestsPreview,
  useQuestBundle,
  useQuestProgressSync,
} from '@/hooks/useQuestsApi';
import { queryKeys } from '@/api/queryKeys';
import { getQuestContentLocale } from '@/api/questContentLocale';
import { QuestDiscoveryContext } from '@/components/quests/runtime/QuestDiscoveryContext';
import type { QuestDiscovery } from '@/utils/questDiscovery';

// ---- Fixtures ----

const API_META = {
  id: 1,
  quest_id: 'krakow-dragon',
  title: 'Тайна дракона',
  points: '7',
  city_id: 'krakow',
  city_name: 'Kraków',
  lat: '50.06',
  lng: '19.94',
  duration_min: 60,
  difficulty: 'easy',
  tags: null,
  pet_friendly: true,
  cover_url: null,
};

const API_CITY = { id: 1, name: 'Kraków', lat: '50.06', lng: '19.94', country_code: 'pl' };

const API_BUNDLE = {
  id: 1,
  quest_id: 'krakow-dragon',
  title: 'Тайна дракона',
  steps: '[]',
  finale: { text: 'Поздравляем!', video_url: null, poster_url: null },
  intro: null,
  storage_key: 'quest_krakow_dragon_v1',
  city: API_CITY,
};

const API_PROGRESS = {
  id: 42,
  quest: 1,
  user: 10,
  current_index: 2,
  unlocked_index: 3,
  answers: { 'step-1': 'дракон' },
  attempts: { 'step-1': 1 },
  hints: {},
  show_map: true,
  completed: false,
  completed_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('useQuestsApi hooks', () => {
  beforeEach(() => {
    [
      mockFetchQuestsList,
      mockFetchQuestsByCity,
      mockFetchQuestsPreview,
      mockFetchQuestByQuestId,
      mockReadOrCreateProgress,
      mockFetchQuestProgress,
      mockUpdateProgress,
      mockDeleteProgress,
    ].forEach((mock) => mock.mockReset());

    mockIsConnected = true;

    mockFetchQuestsList.mockResolvedValue([]);
    mockFetchQuestsByCity.mockResolvedValue([]);
  });

  // ===================== useQuestsList =====================

  describe('useQuestsList', () => {
    let queryClient: QueryClient;
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    beforeEach(() => {
      queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
    });

    it('loads quests from API and adapts them', async () => {
      let complete!: (quests: (typeof API_META)[]) => void;
      const pendingQuests = new Promise<(typeof API_META)[]>((resolve) => {
        complete = resolve;
      });
      mockFetchQuestsList.mockReturnValueOnce(pendingQuests);

      const { result } = await renderHook(() => useQuestsList(), { wrapper });

      expect(result.current.loading).toBe(true);

      await act(async () => complete([API_META]));
      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.quests).toHaveLength(1);
      expect(result.current.quests[0].id).toBe('krakow-dragon');
      expect(result.current.failed).toBe(false);
    });

    it('reports the failure without the error text when API fails (no fallback)', async () => {
      mockFetchQuestsList.mockRejectedValueOnce(new Error('Network error'));

      const { result } = await renderHook(() => useQuestsList(), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.quests).toEqual([]);
      // #3227: экран получает факт сбоя, текст ошибки из хука не выходит.
      expect(result.current.failed).toBe(true);
      expect(result.current).not.toHaveProperty('error');
    });

    it.each(['ru', 'pl'] as const)('keeps the published country counts and applies live progress (%s)', async (locale) => {
      const title = locale === 'pl' ? 'Tajemnica smoka' : 'Тайна дракона';
      const polish = { ...API_META, country_code: 'PL', title, content_locale: locale, served_locales: [locale] };
      const missingFromLive = { ...polish, id: 2, quest_id: 'warsaw-secret' };
      let discovery = {
        view: 'catalog', locale, quests: [polish, missingFromLive],
      } as QuestDiscovery;
      const live = [
        { ...polish, title: 'Stale label', country_code: 'BY', completions_count: 7, is_completed_by_me: true },
        { ...polish, id: 3, quest_id: 'newer-live-quest' },
      ];
      let finishFetch!: (items: typeof live) => void;
      mockFetchQuestsList.mockReturnValueOnce(new Promise((resolve) => { finishFetch = resolve; }));
      const withDiscovery = ({ children }: { children: ReactNode }) => createElement(wrapper, null,
        createElement(QuestDiscoveryContext.Provider, { value: discovery }, children));
      const { result, rerender } = await renderHook(() => useQuestsList({
        localeHub: locale === 'pl' ? locale : null,
        preferPublishedCatalog: true,
      }), { wrapper: withDiscovery });

      const polishIds = () => result.current.quests.filter((quest) => quest.countryCode === 'PL').map((quest) => quest.id);
      expect(result.current.loading).toBe(false);
      expect(polishIds()).toEqual(['krakow-dragon', 'warsaw-secret']);
      expect(queryClient.getQueryData(queryKeys.questsCatalog(locale))).toBeUndefined();

      await act(async () => finishFetch(live));
      await waitFor(() => expect(result.current.quests[0]).toMatchObject({
        countryCode: 'PL', title, isCompletedByMe: true, completionsCount: 7,
      }));
      expect(polishIds()).toEqual(['krakow-dragon', 'warsaw-secret']);
      expect(queryClient.getQueryData(queryKeys.questsCatalog(locale))).toEqual(live);

      discovery = { ...discovery, quests: [polish] } as QuestDiscovery;
      await rerender();
      expect(polishIds()).toEqual(['krakow-dragon']);
    });

  });

  // ===================== useQuestsPreview =====================

  describe('useQuestsPreview', () => {
    let queryClient: QueryClient;
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    beforeEach(() => {
      queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
    });

    // Промо-блок главной показывает две карточки; через полный список он тянул
    // весь каталог квестов семью запросами.
    it('asks for the slice instead of the whole catalog', async () => {
      mockFetchQuestsPreview.mockResolvedValueOnce([API_META]);

      const { result } = await renderHook(() => useQuestsPreview(2), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(mockFetchQuestsPreview).toHaveBeenCalledTimes(1);
      expect(mockFetchQuestsPreview.mock.calls[0][0]).toBe(2);
      expect(mockFetchQuestsList).not.toHaveBeenCalled();
      expect(result.current.quests[0].id).toBe('krakow-dragon');
    });

    it('reuses an already loaded catalog without a network call', async () => {
      const meta2 = { ...API_META, quest_id: 'minsk-cmok' };
      const meta3 = { ...API_META, quest_id: 'gomel-palace' };
      queryClient.setQueryData(queryKeys.questsCatalog(getQuestContentLocale()), [API_META, meta2, meta3]);

      const { result } = await renderHook(() => useQuestsPreview(2), { wrapper });

      expect(result.current.loading).toBe(false);
      expect(result.current.quests.map((quest) => quest.id)).toEqual([
        'krakow-dragon',
        'minsk-cmok',
      ]);
      expect(mockFetchQuestsPreview).not.toHaveBeenCalled();
    });

    // #1798: в кэше каталога лежит в порядке id, а промо-блок
    // показывает популярные. Без пересортировки `initialData` блок мигал бы
    // выборкой по id всякий раз, когда главную открывают после экрана квестов.
    it('seeds the block from the cached catalog by popularity, not by id', async () => {
      queryClient.setQueryData(queryKeys.questsCatalog(getQuestContentLocale()), [
        { ...API_META, id: 1, quest_id: 'oldest', completions_count: 0, views_count: 3 },
        { ...API_META, id: 2, quest_id: 'seen-more', completions_count: 0, views_count: 9 },
        { ...API_META, id: 3, quest_id: 'played', completions_count: 2, views_count: 1 },
      ]);

      const { result } = await renderHook(() => useQuestsPreview(2), { wrapper });

      expect(result.current.loading).toBe(false);
      expect(result.current.quests.map((quest) => quest.id)).toEqual(['played', 'seen-more']);
      expect(mockFetchQuestsPreview).not.toHaveBeenCalled();
    });

    it('does not fetch while disabled', async () => {
      await renderHook(() => useQuestsPreview(2, { enabled: false }), { wrapper });

      await waitFor(() => expect(mockFetchQuestsPreview).not.toHaveBeenCalled());
    });

    it('reports the failure without the error text when the request fails', async () => {
      mockFetchQuestsPreview.mockRejectedValueOnce(new Error('Network error'));

      const { result } = await renderHook(() => useQuestsPreview(2), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.quests).toEqual([]);
      expect(result.current.failed).toBe(true);
      expect(result.current).not.toHaveProperty('error');
    });
  });

  // ===================== useQuestBundle =====================

  describe('useQuestBundle', () => {
    let queryClient: QueryClient;
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    beforeEach(() => { queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); });
    afterEach(() => { queryClient.clear(); });
    it('loads bundle from API', async () => {
      mockFetchQuestByQuestId.mockResolvedValueOnce(API_BUNDLE);
      mockFetchQuestsByCity.mockResolvedValue([API_META]);

      const { result } = await renderHook(() => useQuestBundle('krakow-dragon'), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));
      await waitFor(() => expect(result.current.bundle?.tags).toEqual([]));

      expect(result.current.bundle).not.toBeNull();
      expect(result.current.bundle!.title).toBe('Тайна дракона');
      expect(result.current.failure).toBeNull();
      expect(typeof result.current.refetch).toBe('function');
    });

    it.each([
      { tags: undefined, city: { 'ticket-required': true }, first: undefined, loaded: true },
      { tags: [], city: { 'ticket-required': true }, first: undefined, loaded: true },
      { tags: ['ticket-required'], city: {}, first: true, loaded: true },
      { tags: undefined, city: {}, first: undefined, loaded: false },
      { tags: undefined, city: null, first: undefined, loaded: undefined },
      { tags: undefined, city: ['ticket-required'], first: undefined, loaded: true },
      { tags: undefined, city: { 'ticket-required': false }, first: undefined, loaded: false },
      { tags: undefined, city: ['ticket-required', 5], first: undefined, loaded: undefined },
    ])('keeps the first Mir offer accurate while city tags load: %j', async ({ tags, city, first, loaded }) => {
      const quest_id = 'mir-kids-castle-keys';
      mockFetchQuestByQuestId.mockResolvedValueOnce({ ...API_BUNDLE, quest_id, tags, cover_url: null });
      let resolveCity!: (value: unknown[]) => void;
      mockFetchQuestsByCity.mockImplementationOnce(() => new Promise((resolve) => { resolveCity = resolve; }));
      const { result } = await renderHook(() => useQuestBundle(quest_id), { wrapper });
      await waitFor(() => expect(result.current.bundle?.summaryMetaLoading).toBe(true));
      expect(result.current.bundle?.admission).toEqual({ ticketRequired: first, checkHours: false });
      await act(async () => { resolveCity([{ ...API_META, quest_id, tags: city }]); });
      await waitFor(() => expect(result.current.bundle?.summaryMetaLoading).toBe(false));
      expect(result.current.bundle?.admission).toEqual({ ticketRequired: loaded, checkHours: false });
    });

    it.each([{ tags: undefined }, { tags: [] }])('keeps map fallback tags separate from an unknown price on classification failure %j', async ({ tags }) => {
      mockFetchQuestByQuestId.mockResolvedValueOnce({ ...API_BUNDLE, tags, cover_url: null });
      mockFetchQuestsByCity.mockRejectedValueOnce(new Error('offline'));
      const { result } = await renderHook(() => useQuestBundle('krakow-dragon'), { wrapper });
      await waitFor(() => expect(result.current.bundle?.summaryMetaLoading).toBe(false));
      expect(result.current.bundle?.tags).toEqual([]);
      expect(result.current.bundle?.admission).toEqual({ ticketRequired: undefined, checkHours: false });
    });

    it('loads intro metadata for a direct web entry even when cover and tags are already in the bundle', async () => {
      const originalPlatform = Platform.OS;
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      try {
        mockFetchQuestByQuestId.mockResolvedValueOnce({ ...API_BUNDLE, tags: [], cover_url: 'https://img.com/detail.jpg' });
        let resolveCity!: (value: unknown[]) => void;
        mockFetchQuestsByCity.mockImplementationOnce(() => new Promise((resolve) => { resolveCity = resolve; }));
        const { result } = await renderHook(() => useQuestBundle('krakow-dragon'), { wrapper });
        await waitFor(() => expect(result.current.bundle?.summaryMetaLoading).toBe(true));
        await act(async () => { resolveCity([API_META]); });
        await waitFor(() => expect(result.current.bundle?.summaryMetaLoading).toBe(false));
        expect(result.current.bundle?.durationMin).toBe(60);
        expect(result.current.bundle?.difficulty).toBe('easy');
      } finally {
        Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
      }
    });

    // #1562/#418: посадочная города прогревает тот же ключ бандла, и на кадре
    // гидратации `isPending` уже false — без явного первого кадра «загрузка»
    // визард с clientOnly-раскладкой монтировался бы поверх статического HTML.
    it('на web первый кадр — loading даже при тёплом кэше, следующий — бандл без запроса', async () => {
      const originalPlatform = Platform.OS;
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      try {
        queryClient.setQueryData(queryKeys.questBundle('krakow-dragon', getQuestContentLocale()), API_BUNDLE);
        const frames: boolean[] = [];
        const { result } = await renderHook(
          () => {
            const state = useQuestBundle('krakow-dragon');
            frames.push(state.loading);
            return state;
          },
          { wrapper },
        );

        expect(frames[0]).toBe(true);
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.bundle?.title).toBe('Тайна дракона');
        expect(mockFetchQuestByQuestId).not.toHaveBeenCalled();
      } finally {
        Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
      }
    });

    it('на native тёплый кэш отдаёт бандл первым же кадром — гидратации там нет', async () => {
      queryClient.setQueryData(queryKeys.questBundle('krakow-dragon', getQuestContentLocale()), API_BUNDLE);
      const frames: boolean[] = [];
      await renderHook(
        () => {
          const state = useQuestBundle('krakow-dragon');
          frames.push(state.loading);
          return state;
        },
        { wrapper },
      );

      expect(frames[0]).toBe(false);
      expect(mockFetchQuestByQuestId).not.toHaveBeenCalled();
    });

    // #3227: адресное чтение отдаёт классификацию сбоя, а не текст бэкенда.
    it.each([
      ['404 бэкенда', Object.assign(new Error('error: Quest with quest_id=nonexistent not found'), { status: 404 }), 'not_found'],
      ['5xx', Object.assign(new Error('Service Unavailable'), { status: 503 }), 'error'],
      ['обрыв сети', new Error('Network request failed'), 'error'],
    ])('classifies a failed bundle read (%s) and exposes no error text', async (_label, error, failure) => {
      mockFetchQuestByQuestId.mockRejectedValueOnce(error);

      const { result } = await renderHook(() => useQuestBundle('nonexistent'), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.bundle).toBeNull();
      expect(result.current.failure).toBe(failure);
      expect(result.current).not.toHaveProperty('error');
      // Деталь упала → полный список квестов НЕ грузим (#729 lazy-fallback).
      expect(mockFetchQuestsList).not.toHaveBeenCalled();
    });

    it('hides the retained query data when the server demands a protocol upgrade', async () => {
      mockFetchQuestByQuestId.mockResolvedValueOnce(API_BUNDLE);
      mockFetchQuestsByCity.mockResolvedValue([API_META]);
      const { result } = await renderHook(() => useQuestBundle('krakow-dragon'), { wrapper });
      await waitFor(() => expect(result.current.bundle).not.toBeNull());
      mockFetchQuestByQuestId.mockRejectedValueOnce(Object.assign(new Error('update'), {
        status: 426, data: { code: 'quest_client_upgrade_required', minimum_protocol: 2 },
      }));
      await act(async () => { await result.current.refetch(); });
      await waitFor(() => expect(result.current.failure).toBe('upgrade_required'));
      expect(result.current.bundle).toBeNull();
      expect(result.current.upgradeDraftStorageBase).toBe(API_BUNDLE.storage_key);
    });

    it('returns null bundle for undefined questId', async () => {
      const { result } = await renderHook(() => useQuestBundle(undefined), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.bundle).toBeNull();
      expect(mockFetchQuestByQuestId).not.toHaveBeenCalled();
      expect(typeof result.current.refetch).toBe('function');
    });

    it('refetch triggers a second API request and updates bundle', async () => {
      mockFetchQuestByQuestId
        .mockResolvedValueOnce({ ...API_BUNDLE, title: 'Тайна дракона (v1)' })
        .mockResolvedValueOnce({ ...API_BUNDLE, title: 'Тайна дракона (v2)' });
      mockFetchQuestsList
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const { result } = await renderHook(() => useQuestBundle('krakow-dragon'), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.bundle?.title).toBe('Тайна дракона (v1)');
      expect(mockFetchQuestByQuestId).toHaveBeenCalledTimes(1);

      await act(() => {
        result.current.refetch();
      });

      await waitFor(() => expect(result.current.bundle?.title).toBe('Тайна дракона (v2)'));
      expect(mockFetchQuestByQuestId).toHaveBeenCalledTimes(2);
    });

    it('falls back to quest meta cover when bundle has no coverUrl', async () => {
      mockFetchQuestByQuestId.mockResolvedValueOnce(API_BUNDLE);
      mockFetchQuestsByCity.mockResolvedValueOnce([
        { ...API_META, cover_url: 'https://img.com/cover.jpg' },
      ]);

      const { result } = await renderHook(() => useQuestBundle('krakow-dragon'), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));

      await waitFor(() => expect(result.current.bundle?.coverUrl).toBe('https://img.com/cover.jpg'));
      expect(mockFetchQuestsList).not.toHaveBeenCalled();
    });

    it('does NOT fetch the quest list when the bundle already has cover_url (#729)', async () => {
      mockFetchQuestByQuestId.mockResolvedValueOnce({
        ...API_BUNDLE,
        cover_url: 'https://img.com/detail-cover.jpg',
      });

      const { result } = await renderHook(() => useQuestBundle('krakow-dragon'), { wrapper });

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.bundle?.coverUrl).toBe('https://img.com/detail-cover.jpg');
      expect(mockFetchQuestsList).not.toHaveBeenCalled();
    });
  });

  // ===================== useQuestProgressSync =====================

  describe('useQuestProgressSync', () => {
    it('loads progress for authenticated user', async () => {
      mockFetchQuestProgress.mockResolvedValueOnce(API_PROGRESS);

      const { result } = await renderHook(() =>
        useQuestProgressSync('krakow-dragon', true),
      );

      await waitFor(() => expect(result.current.progressLoading).toBe(false));

      expect(result.current.progress).toEqual(API_PROGRESS);
      expect(mockFetchQuestProgress).toHaveBeenCalledWith('krakow-dragon');
      // Открытие экрана только читает: строку создаёт первое действие (#1803).
      expect(mockReadOrCreateProgress).not.toHaveBeenCalled();
    });

    it('does not load progress for unauthenticated user', async () => {
      const { result } = await renderHook(() =>
        useQuestProgressSync('krakow-dragon', false),
      );

      await waitFor(() => expect(result.current.progressLoading).toBe(false));

      expect(result.current.progress).toBeNull();
      expect(mockFetchQuestProgress).not.toHaveBeenCalled();
    });

    it('does not load progress when questId is undefined', async () => {
      const { result } = await renderHook(() =>
        useQuestProgressSync(undefined, true),
      );

      await waitFor(() => expect(result.current.progressLoading).toBe(false));

      expect(result.current.progress).toBeNull();
      expect(mockFetchQuestProgress).not.toHaveBeenCalled();
    });

    it('handles progress load failure gracefully', async () => {
      mockFetchQuestProgress.mockRejectedValueOnce(new Error('Server down'));

      const { result } = await renderHook(() =>
        useQuestProgressSync('krakow-dragon', true),
      );

      await waitFor(() => expect(result.current.progressLoading).toBe(false));

      // Progress stays null but no crash
      expect(result.current.progress).toBeNull();
    });

    it('saveProgress is a no-op when not authenticated', async () => {
      const { result } = await renderHook(() =>
        useQuestProgressSync('krakow-dragon', false),
      );

      await waitFor(() => expect(result.current.progressLoading).toBe(false));

      await act(() => {
        result.current.saveProgress({
          currentIndex: 1,
          unlockedIndex: 1,
          answers: {},
          attempts: {},
          hints: {},
          showMap: true,
        });
      });

      // Should not call updateProgress
      expect(mockUpdateProgress).not.toHaveBeenCalled();
    });

    it('flushes a pending debounced save on unmount instead of dropping it', async () => {
      // Флаш на размонтировании тоже идёт через слияние (GET → merge → PATCH),
      // поэтому он асинхронный и серверная запись нужна обоим вызовам.
      mockFetchQuestProgress.mockResolvedValue(API_PROGRESS);
      mockReadOrCreateProgress.mockResolvedValue(API_PROGRESS);
      mockUpdateProgress.mockResolvedValue(API_PROGRESS);

      const { result, unmount } = await renderHook(() =>
        useQuestProgressSync('krakow-dragon', true),
      );

      await waitFor(() => expect(result.current.progressLoading).toBe(false));

      await act(() => {
        result.current.saveProgress({
          currentIndex: 3,
          unlockedIndex: 4,
          answers: { 'step-2': 'ответ' },
          attempts: { 'step-2': 1 },
          hints: {},
          showMap: false,
        });
      });

      // Unmount before the 2s debounce fires — change must still be persisted.
      expect(mockUpdateProgress).not.toHaveBeenCalled();
      await unmount();

      await waitFor(() => expect(mockUpdateProgress).toHaveBeenCalled());
      expect(mockUpdateProgress).toHaveBeenCalledWith(42, expect.objectContaining({
        current_index: 3,
        unlocked_index: 4,
        // Слитое с серверной записью: ответ step-1 другого сеанса не потерян.
        answers: { 'step-1': 'дракон', 'step-2': 'ответ' },
        show_map: false,
      }), expect.any(Function));
    });

    it('resetProgress calls deleteProgress for authenticated user with progress', async () => {
      mockFetchQuestProgress.mockResolvedValueOnce(API_PROGRESS);
      mockDeleteProgress.mockResolvedValueOnce(undefined);

      const { result } = await renderHook(() =>
        useQuestProgressSync('krakow-dragon', true),
      );

      await waitFor(() => expect(result.current.progressLoading).toBe(false));

      await act(async () => {
        await result.current.resetProgress();
      });

      expect(mockDeleteProgress).toHaveBeenCalledWith(42, expect.any(Function));
      expect(result.current.progress).toBeNull();
    });
  });
});
