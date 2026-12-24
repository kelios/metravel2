import { useAuthStore } from '@/stores/authStore';
import { QueryClient } from '@tanstack/react-query';

import { apiClient, ApiError } from '@/api/client';
import { setActiveQueryClient } from '@/api/activeQueryClient';
import { queryKeys } from '@/api/queryKeys';
import { readCachedQuestsList, readCachedQuestBundle, writeCachedQuestsList } from '@/api/questBundleCache';
import { QuestProgressLineageMismatch } from '@/utils/questProgressMerge';
import {
  fetchQuestsList,
  fetchQuestsCompactCatalog,
  fetchQuestsPreview,
  fetchQuestsByCity,
  fetchQuestByQuestId,
  fetchQuestById,
  withQuestMetaDefaults,
  fetchOrCreateProgress,
  withQuestProgress,
  fetchQuestProgress,
  createProgress,
  updateProgress,
  deleteProgress,
  fetchAllProgress,
  fetchQuestReviews,
  sendQuestGuestHandoff,
} from '@/api/quests';
import type { ApiQuestMeta, ApiQuestBundle } from '@/api/quests';

// Локаль контента закреплена: ожидаемые URL ниже несут `lang=ru` (#2197).
jest.mock('@/api/questContentLocale', () => ({
  ...jest.requireActual('@/api/questContentLocale'),
  getQuestContentLocale: () => 'ru',
}));

jest.mock('@/api/client', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    request: jest.fn(),
    delete: jest.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number;
    data?: any;
    constructor(status: number, message: string, data?: any) {
      super(message);
      this.status = status;
      this.data = data;
      this.name = 'ApiError';
    }
  },
}));

// Офлайн-кэш каталога здесь настоящий, а AsyncStorage переживает
// `jest.clearAllMocks()`: успешный `fetchQuestsList` дописывал в него список, и
// следующий тест, где загрузка обязана упасть, получал вместо ошибки чужие
// записи. Держим кэш пустым и явным — сам он покрыт
// `__tests__/api/questBundleCache.test.ts`.
jest.mock('@/api/questBundleCache', () => ({
  readCachedQuestsList: jest.fn(async () => null),
  writeCachedQuestsList: jest.fn(async () => {}),
  readCachedQuestBundle: jest.fn(async () => null),
  writeCachedQuestBundle: jest.fn(async () => {}),
}));

const mockedGet = apiClient.get as jest.MockedFunction<typeof apiClient.get>;
const mockedPost = apiClient.post as jest.MockedFunction<typeof apiClient.post>;
const mockedPatch = apiClient.patch as jest.MockedFunction<typeof apiClient.patch>;
const mockedDelete = apiClient.delete as jest.MockedFunction<typeof apiClient.delete>;
const mockedReadCachedQuestsList = readCachedQuestsList as jest.MockedFunction<
  typeof readCachedQuestsList
>;

/** Даёт отработать уже поставленным в очередь промисам, ничего не резолвя за них. */
const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

const MOCK_PROGRESS = {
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

describe('api/quests', () => {
  beforeEach(() => {
    useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '169' });
    jest.clearAllMocks();
    // `clearAllMocks` НЕ сливает очередь `mockResolvedValueOnce`, а `resetMocks`
    // в jest.config.js выключен: непотреблённое значение утекало в следующий
    // тест файла — ровно та протечка, о которой предупреждает шапка выше.
    (readCachedQuestBundle as jest.Mock).mockReset();
    (readCachedQuestBundle as jest.Mock).mockResolvedValue(null);
  });

  describe('fetchQuestsList', () => {
    const CATALOG = '/quests/?compact=1&verified_route=1&lang=ru&page_size=1000';
    const NEXT = 'https://metravel.by/api/quests/?compact=1&page=2&page_size=1000';
    const NEXT3 = 'https://metravel.by/api/quests/?compact=1&page=3&page_size=1000';

    // #3459: сетка, поиск и порядок считаются по всему каталогу на клиенте —
    // каталог уходит одним компактным запросом, вторая страница не просится.
    it('loads the whole catalog with one compact request', async () => {
      mockedGet.mockResolvedValueOnce({
        results: [{ id: 1, quest_id: 'krakow-dragon', media: { cover: { src: 'https://metravel.by/c.webp?w=640' } } }],
        count: 1,
        next: null,
      });
      const result = await fetchQuestsList();
      expect(mockedGet).toHaveBeenCalledTimes(1);
      expect(mockedGet).toHaveBeenCalledWith(CATALOG);
      // Компактная запись несёт обложку только в `media.cover.src`.
      expect(result[0].cover_url).toBe('https://metravel.by/c.webp?w=640');
      // Офлайн-кэш получает те же нормализованные компактные записи.
      expect(writeCachedQuestsList).toHaveBeenCalledWith(result, 'ru');
    });

    it('keeps the full cover URL when the row has one', async () => {
      mockedGet.mockResolvedValueOnce([
        { id: 1, quest_id: 'a', cover_url: 'https://metravel.by/full.webp', media: { cover: { src: 'https://metravel.by/c.webp?w=640' } } },
      ]);
      const result = await fetchQuestsList();
      expect(result[0].cover_url).toBe('https://metravel.by/full.webp');
    });

    // Каталог из 139 квестов при дефолтных 20 записях уходил семью
    // последовательными запросами на каждый экран со списком.
    it('keeps the page size while following the next page', async () => {
      mockedGet
        .mockResolvedValueOnce({ results: [{ id: 1, quest_id: 'krakow-dragon' }], next: NEXT })
        .mockResolvedValueOnce({ results: [{ id: 2, quest_id: 'pakocim-voices' }], next: null });

      const result = await fetchQuestsList();

      expect(mockedGet).toHaveBeenCalledTimes(2);
      expect(mockedGet).toHaveBeenNthCalledWith(1, CATALOG);
      expect(mockedGet).toHaveBeenNthCalledWith(2, `${CATALOG}&page=2`);
      expect(result.map((quest) => quest.quest_id)).toEqual(['krakow-dragon', 'pakocim-voices']);
    });

    // Бэкенд со старым лимитом урезает страницу: остаток уходит одним заходом.
    it('reads the remaining pages in one go once the total is known', async () => {
      const pending: Array<(value: unknown) => void> = [];
      const defer = () => new Promise<any>((resolve) => { pending.push(resolve); });
      mockedGet
        .mockResolvedValueOnce({ results: [{ id: 1, quest_id: 'a' }], count: 3, next: NEXT })
        .mockImplementationOnce(defer)
        .mockImplementationOnce(defer);

      const promise = fetchQuestsList();
      await flushMicrotasks();

      // Третья страница запрошена, хотя вторая ещё не ответила.
      expect(mockedGet).toHaveBeenCalledTimes(3);
      expect(mockedGet).toHaveBeenNthCalledWith(3, `${CATALOG}&page=3`);

      // Порядок записей не зависит от порядка ответов.
      pending[1]({ results: [{ id: 3, quest_id: 'c' }], next: null });
      pending[0]({ results: [{ id: 2, quest_id: 'b' }], next: null });

      const result = await promise;
      expect(result.map((quest) => quest.quest_id)).toEqual(['a', 'b', 'c']);
    });

    // Бэкенд вправе урезать запрошенный `page_size` своим максимумом —
    // считаем страницы по фактической длине первой, иначе хвост потеряется.
    it('counts pages from the actual page length, not the requested one', async () => {
      mockedGet
        .mockResolvedValueOnce({ results: [{ id: 1, quest_id: 'a' }, { id: 2, quest_id: 'b' }], count: 5, next: NEXT })
        .mockResolvedValueOnce({ results: [{ id: 3, quest_id: 'c' }, { id: 4, quest_id: 'd' }], next: NEXT3 })
        .mockResolvedValueOnce({ results: [{ id: 5, quest_id: 'e' }], next: null });

      const result = await fetchQuestsList();

      expect(mockedGet).toHaveBeenCalledTimes(3);
      expect(result.map((quest) => quest.quest_id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    // Размер выборки разошёлся с тем, что бэкенд реально отдаёт: третья
    // страница видна только по ссылке `next`, её и дочитываем.
    it('reads the tail sequentially when the reported total is too small', async () => {
      mockedGet
        .mockResolvedValueOnce({ results: [{ id: 1, quest_id: 'a' }], count: 2, next: NEXT })
        .mockResolvedValueOnce({ results: [{ id: 2, quest_id: 'b' }], next: NEXT3 })
        .mockResolvedValueOnce({ results: [{ id: 3, quest_id: 'c' }], next: null });

      const result = await fetchQuestsList();

      expect(mockedGet).toHaveBeenCalledTimes(3);
      expect(mockedGet).toHaveBeenNthCalledWith(3, `${CATALOG}&page=3`);
      expect(result.map((quest) => quest.quest_id)).toEqual(['a', 'b', 'c']);
    });

    // #1664: хвостовые страницы посчитаны из размера выборки и ссылкой `next`
    // не анонсированы. Отказ «такой страницы нет» на них означает конец каталога: раньше он отвергал весь `Promise.all`,
    // каталог подменялся офлайн-копией и прохождения в ней обнулялись.
    it('stops at a missing tail page instead of dropping the whole catalog', async () => {
      mockedGet
        // Размер выборки обещает три страницы по две записи, третьей нет.
        .mockResolvedValueOnce({
          results: [{ id: 1, quest_id: 'a' }, { id: 2, quest_id: 'b' }],
          count: 6,
          next: NEXT,
        })
        .mockResolvedValueOnce({
          results: [{ id: 3, quest_id: 'c' }, { id: 4, quest_id: 'd' }],
          next: NEXT3,
        })
        .mockRejectedValueOnce(new ApiError(404, 'Invalid page'));

      const result = await fetchQuestsList();

      expect(result.map((quest) => quest.quest_id)).toEqual(['a', 'b', 'c', 'd']);
      // Ровно три запроса: ссылка `next` второй страницы ведёт на ту самую
      // третью, которой нет, и последовательный дочит не запрашивает её снова.
      expect(mockedGet).toHaveBeenCalledTimes(3);
      expect(mockedGet).toHaveBeenNthCalledWith(3, `${CATALOG}&page=3`);
    });

    // Обратная сторона того же правила: глушить всё подряд нельзя, иначе
    // транзиентный 500 молча съел бы страницу и неполный каталог выглядел бы полным.
    it('lets a failing tail page break the load instead of silently truncating', async () => {
      mockedGet
        .mockResolvedValueOnce({
          results: [{ id: 1, quest_id: 'a' }, { id: 2, quest_id: 'b' }],
          count: 6,
          next: NEXT,
        })
        .mockResolvedValueOnce({
          results: [{ id: 3, quest_id: 'c' }, { id: 4, quest_id: 'd' }],
          next: NEXT3,
        })
        .mockRejectedValueOnce(new ApiError(500, 'Server error'));

      await expect(fetchQuestsList()).rejects.toMatchObject({ status: 500 });
    });

    // Отказы разбираются по порядку страниц, а не по порядку ответов: 404 в
    // самом хвосте не имеет права спрятать настоящую потерю страницы перед ним.
    it('reports a failing page even when a later tail page is merely missing', async () => {
      mockedGet
        .mockResolvedValueOnce({
          results: [{ id: 1, quest_id: 'a' }, { id: 2, quest_id: 'b' }],
          count: 8,
          next: NEXT,
        })
        .mockResolvedValueOnce({
          results: [{ id: 3, quest_id: 'c' }, { id: 4, quest_id: 'd' }],
          next: NEXT3,
        })
        .mockRejectedValueOnce(new ApiError(500, 'Server error'))
        .mockRejectedValueOnce(new ApiError(404, 'Invalid page'));

      await expect(fetchQuestsList()).rejects.toMatchObject({ status: 500 });
    });
  });

  // #3459: петля возврата читает тот же компактный ответ, что и каталог, но
  // офлайн-кэш устройства не пишет — ключ её запроса привязан к пользователю.
  describe('fetchQuestsCompactCatalog', () => {
    it('shares the catalog request and leaves the offline cache alone', async () => {
      mockedGet.mockResolvedValueOnce({
        results: [{ id: 1, quest_id: 'a', media: { cover: { src: 'https://metravel.by/a.webp' } } }],
        count: 1,
        next: null,
      });

      const result = await fetchQuestsCompactCatalog();

      expect(mockedGet).toHaveBeenCalledTimes(1);
      expect(mockedGet).toHaveBeenCalledWith('/quests/?compact=1&lang=ru&page_size=1000');
      expect(result[0].cover_url).toBe('https://metravel.by/a.webp');
      expect(writeCachedQuestsList).not.toHaveBeenCalled();
    });

    it('falls back to the offline catalog when the request fails', async () => {
      const cached = [{ id: 7, quest_id: 'cached' }] as ApiQuestMeta[];
      mockedGet.mockRejectedValueOnce(new ApiError(503, 'Unavailable'));
      mockedReadCachedQuestsList.mockResolvedValueOnce(cached);

      await expect(fetchQuestsCompactCatalog()).resolves.toBe(cached);
    });
  });

  describe('fetchQuestsPreview', () => {
    // Промо-блок главной показывает две карточки — весь каталог ему не нужен.
    it('asks for exactly the requested slice in a single request', async () => {
      mockedGet.mockResolvedValueOnce({
        results: [
          { id: 1, quest_id: 'krakow-dragon' },
          { id: 2, quest_id: 'pakocim-voices' },
        ],
        next: 'https://metravel.by/api/quests/?page=2&page_size=2',
      });

      const result = await fetchQuestsPreview(2);

      expect(mockedGet).toHaveBeenCalledTimes(1);
      expect(mockedGet).toHaveBeenCalledWith(
        '/quests/?sort=popular&page_size=2&lang=ru',
        undefined,
        undefined,
      );
      expect(result.map((quest) => quest.quest_id)).toEqual(['krakow-dragon', 'pakocim-voices']);
    });

    // #1798: отбор по популярности делает бэкенд, иначе витрина главной
    // показывала бы квесты с наименьшими id.
    it('asks the backend for the popular ordering, not the first page by id', async () => {
      mockedGet.mockResolvedValueOnce({ results: [{ id: 32, quest_id: 'grodno-lights' }], next: null });

      await fetchQuestsPreview(1);

      expect(mockedGet.mock.calls[0][0]).toContain('sort=popular');
    });

    // Бэкенд без каталожной сортировки отвечает 400 на неизвестный `sort`.
    // Блок обязан остаться на странице, а не исчезнуть.
    it('falls back to the plain page when the backend rejects the sort parameter', async () => {
      mockedGet
        .mockRejectedValueOnce(new (ApiError as any)(400, 'Expected one of: id.'))
        .mockResolvedValueOnce({ results: [{ id: 1, quest_id: 'krakow-dragon' }], next: null });

      const result = await fetchQuestsPreview(1);

      expect(mockedGet).toHaveBeenCalledTimes(2);
      expect(mockedGet).toHaveBeenNthCalledWith(
        2,
        '/quests/?page_size=1&lang=ru',
        undefined,
        undefined,
      );
      expect(result.map((quest) => quest.quest_id)).toEqual(['krakow-dragon']);
    });

    // Ретрай только на валидационную 400: серверная ошибка должна дойти до
    // офлайн-ветки, а не удваивать запрос.
    it('does not retry without the sort parameter on a server failure', async () => {
      mockedGet.mockRejectedValueOnce(new (ApiError as any)(500, 'Ошибка запроса: HTTP 500'));

      await expect(fetchQuestsPreview(1)).rejects.toMatchObject({ status: 500 });

      expect(mockedGet).toHaveBeenCalledTimes(1);
    });

    // Офлайн-ветка отдаёт не первые N кэша, а популярные: в AsyncStorage лежит
    // полный каталог в порядке id, сортировать его больше некому (#1798).
    it('ranks the offline cache by popularity instead of taking the first ids', async () => {
      mockedGet.mockRejectedValueOnce(new (ApiError as any)(0, 'Нет сети', { offline: true }));
      mockedReadCachedQuestsList.mockResolvedValueOnce([
        { id: 1, quest_id: 'oldest', completions_count: 0, views_count: 3 },
        { id: 2, quest_id: 'seen-more', completions_count: 0, views_count: 9 },
        { id: 3, quest_id: 'played', completions_count: 2, views_count: 1 },
      ] as any);

      const result = await fetchQuestsPreview(2);

      expect(result.map((quest) => quest.quest_id)).toEqual(['played', 'seen-more']);
      // Одна попытка: офлайн — не валидационная 400, повторять запрос незачем.
      expect(mockedGet).toHaveBeenCalledTimes(1);
    });

    it('never returns more than the requested limit', async () => {
      mockedGet.mockResolvedValueOnce([
        { id: 1, quest_id: 'krakow-dragon' },
        { id: 2, quest_id: 'pakocim-voices' },
        { id: 3, quest_id: 'minsk-cmok' },
      ]);

      const result = await fetchQuestsPreview(2);

      expect(result).toHaveLength(2);
    });

    it('fills rating and completion defaults like the full list does', async () => {
      mockedGet.mockResolvedValueOnce({ results: [{ id: 1, quest_id: 'krakow-dragon' }], next: null });

      const [quest] = await fetchQuestsPreview(1);

      expect(quest).toMatchObject({
        rating_avg: null,
        rating_count: 0,
        completions_count: 0,
        is_completed_by_me: false,
        first_completer: null,
      });
    });
  });

  describe('city identity compatibility (#2372)', () => {
    const catalog = [
      { id: 1, quest_id: 'gomel', city_id: '19', city_legacy_ids: [92] },
      { id: 2, quest_id: 'grodno', city_id: '11', city_legacy_ids: [91] },
      { id: 3, quest_id: 'krakow', city_id: '1' },
    ] as ApiQuestMeta[];

    it('defaults old catalog DTOs and sanitizes new legacy IDs without coercion', () => {
      expect(withQuestMetaDefaults(catalog[2]).city_legacy_ids).toEqual([]);
      expect(withQuestMetaDefaults({
        ...catalog[0],
        city_legacy_ids: [92, 92, '19', 0, -1, 1.5, null, Number.NaN, Number.MAX_SAFE_INTEGER + 1],
      } as unknown as ApiQuestMeta).city_legacy_ids).toEqual([92]);
    });

    it.each([
      [19, 'gomel'], [92, 'gomel'],
      [11, 'grodno'], [91, 'grodno'],
      [1, 'krakow'], [999, undefined],
    ] as Array<[number, string | undefined]>)('filters offline city %s by canonical or legacy ID, preserving locale', async (cityId, questId) => {
      mockedGet.mockRejectedValueOnce(new Error('offline'));
      mockedReadCachedQuestsList.mockResolvedValueOnce(catalog);

      const result = await fetchQuestsByCity(cityId, 'pl');

      expect(mockedGet).toHaveBeenCalledWith(`/quests/by-city/${cityId}/?lang=pl`);
      expect(mockedReadCachedQuestsList).toHaveBeenCalledWith('pl');
      expect(result.map((quest) => quest.quest_id)).toEqual(questId ? [questId] : []);
      if (questId === 'krakow') expect(result[0].city_legacy_ids).toEqual([]);
    });

    it('does not treat malformed cached legacy IDs as valid city membership', async () => {
      mockedGet.mockRejectedValueOnce(new Error('offline'));
      mockedReadCachedQuestsList.mockResolvedValueOnce([{
        ...catalog[2], city_legacy_ids: ['92', -92, 92.5],
      }] as unknown as ApiQuestMeta[]);
      await expect(fetchQuestsByCity(92)).resolves.toEqual([]);
    });

    it('keeps the offline cache personal status unknown after identity normalization', async () => {
      mockedGet.mockRejectedValueOnce(new Error('offline'));
      mockedReadCachedQuestsList.mockResolvedValueOnce([{
        ...catalog[0], is_completed_by_me: false, personal_status_unavailable: true,
      }]);
      expect(await fetchQuestsByCity(92)).toEqual([
        expect.objectContaining({ personal_status_unavailable: true, city_legacy_ids: [92] }),
      ]);
    });

    it('gives a live canonical city priority over another city claiming its ID', async () => {
      mockedGet.mockRejectedValueOnce(new Error('offline'));
      mockedReadCachedQuestsList.mockResolvedValueOnce([
        ...catalog, { ...catalog[2], quest_id: 'other-town', city_id: '92' },
      ]);
      expect((await fetchQuestsByCity(92)).map((quest) => quest.quest_id)).toEqual(['other-town']);
    });

    it('rejects an ambiguous retired ID claimed by different city groups', async () => {
      mockedGet.mockRejectedValueOnce(new Error('offline'));
      mockedReadCachedQuestsList.mockResolvedValueOnce([
        catalog[0], { ...catalog[1], city_legacy_ids: [92] },
      ]);
      await expect(fetchQuestsByCity(92)).resolves.toEqual([]);
    });

    it('returns every quest in a legacy city group when only one DTO carries the claim', async () => {
      mockedGet.mockRejectedValueOnce(new Error('offline'));
      mockedReadCachedQuestsList.mockResolvedValueOnce([
        { ...catalog[0], city_alias: 'gomel' },
        { ...catalog[0], quest_id: 'gomel-second', city_alias: 'gomel', city_legacy_ids: undefined },
      ]);
      expect((await fetchQuestsByCity(92)).map((quest) => quest.quest_id)).toEqual(['gomel', 'gomel-second']);
    });

    it.each([false, true])('normalizes detail identity from online or cached DTO (offline=%s)', async (offline) => {
      const bundle = {
        id: 1, quest_id: 'gomel', steps: [],
        city: { id: 19, name: 'Homel', lat: 52, lng: 31, legacy_ids: [92, 92, '11', 0] },
      } as unknown as ApiQuestBundle;
      if (offline) {
        mockedGet.mockRejectedValueOnce(new Error('offline'));
        (readCachedQuestBundle as jest.Mock).mockResolvedValueOnce(bundle);
      } else mockedGet.mockResolvedValueOnce(bundle);

      const result = await fetchQuestByQuestId('gomel', { persistOffline: false, locale: 'pl' });

      expect(result.city).toMatchObject({ id: 19, name: 'Homel', legacy_ids: [92] });
      expect(mockedGet).toHaveBeenCalledWith('/quests/by-quest-id/gomel/?lang=pl', 30000, { cache: 'no-store' });
    });

    it.each([false, true])('defaults old detail city IDs (offline=%s)', async (offline) => {
      const bundle = {
        id: 1, quest_id: 'krakow', steps: [], city: { id: 1, name: 'Kraków', lat: 50, lng: 19 },
      } as unknown as ApiQuestBundle;
      if (offline) {
        mockedGet.mockRejectedValueOnce(new Error('offline'));
        (readCachedQuestBundle as jest.Mock).mockResolvedValueOnce(bundle);
      } else mockedGet.mockResolvedValueOnce(bundle);

      expect((await fetchQuestByQuestId('krakow', { persistOffline: false })).city.legacy_ids).toEqual([]);
    });
  });

  describe('fetchQuestByQuestId', () => {
    it('calls GET /quests/by-quest-id/{questId}/', async () => {
      const bundle = { id: 1, quest_id: 'krakow-dragon', title: 'Test' };
      mockedGet.mockResolvedValueOnce(bundle);
      const result = await fetchQuestByQuestId('krakow-dragon');
      expect(mockedGet).toHaveBeenCalledWith('/quests/by-quest-id/krakow-dragon/?lang=ru', 30000, { cache: 'no-store' });
      expect(result).toEqual(bundle);
    });

    it('retries a transient gateway failure once', async () => {
      const bundle = { id: 1, quest_id: 'krakow-dragon', title: 'Test' };
      mockedGet
        .mockRejectedValueOnce(new (ApiError as any)(502, 'Ошибка запроса: HTTP 502'))
        .mockResolvedValueOnce(bundle);

      await expect(fetchQuestByQuestId('krakow-dragon')).resolves.toEqual(bundle);

      expect(mockedGet).toHaveBeenCalledTimes(2);
      expect(mockedGet).toHaveBeenNthCalledWith(1, '/quests/by-quest-id/krakow-dragon/?lang=ru', 30000, { cache: 'no-store' });
      expect(mockedGet).toHaveBeenNthCalledWith(2, '/quests/by-quest-id/krakow-dragon/?lang=ru', 30000, { cache: 'no-store' });
    });

    it('does not retry a permanent not-found response', async () => {
      mockedGet.mockRejectedValueOnce(new (ApiError as any)(404, 'Квест не найден'));

      await expect(fetchQuestByQuestId('missing-quest')).rejects.toThrow('Квест не найден');

      expect(mockedGet).toHaveBeenCalledTimes(1);
      expect(mockedGet).toHaveBeenCalledWith('/quests/by-quest-id/missing-quest/?lang=ru', 30000, { cache: 'no-store' });
    });

    // #1185: попав на битую ссылку /quests/undefined/undefined, экран отдавал
    // сюда строку "undefined", и запрос уходил на /api/quests/by-quest-id/undefined/.
    it.each(['undefined', 'null', '', '   '])(
      'does not hit the network for an unusable quest id (%p)',
      async (questId) => {
        await expect(fetchQuestByQuestId(questId as string)).rejects.toThrow(/quest id is missing or invalid/);
        expect(mockedGet).not.toHaveBeenCalled();
      },
    );
  });

  describe('fetchAllProgress', () => {
    it('calls GET /quest-progress/', async () => {
      mockedGet.mockResolvedValueOnce([MOCK_PROGRESS]);
      const result = await fetchAllProgress();
      expect(mockedGet).toHaveBeenCalledWith('/quest-progress/', undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' }, beforeFetch: expect.any(Function), scopedMutation: true }));
      expect(result).toEqual([MOCK_PROGRESS]);
    });
  });

  describe('fetchQuestProgress', () => {
    it('returns existing progress without creating anything', async () => {
      mockedGet.mockResolvedValueOnce(MOCK_PROGRESS);

      const result = await fetchQuestProgress('krakow-dragon');

      expect(mockedGet).toHaveBeenCalledWith('/quest-progress/quest/krakow-dragon/', undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      expect(mockedPost).not.toHaveBeenCalled();
      expect(result).toEqual(MOCK_PROGRESS);
    });

    it('returns null on 404 and never creates the row (#1803)', async () => {
      mockedGet.mockRejectedValueOnce(new (ApiError as any)(404, 'Not found'));

      const result = await fetchQuestProgress('krakow-dragon');

      expect(result).toBeNull();
      // Ни запроса числового id квеста, ни POST: открытие экрана прохождением
      // не является.
      expect(mockedGet).toHaveBeenCalledTimes(1);
      expect(mockedPost).not.toHaveBeenCalled();
    });

    it('re-throws non-404 errors', async () => {
      mockedGet.mockRejectedValueOnce(new (ApiError as any)(500, 'Server error'));

      await expect(fetchQuestProgress('krakow-dragon')).rejects.toThrow('Server error');
      expect(mockedPost).not.toHaveBeenCalled();
    });

    // #2033: «строки нет» стирает копию сброшенного прохождения, поэтому его
    // подтверждает только 404 про прогресс. 404 про снятый с публикации квест
    // строку не отменяет — она цела.
    it('404 про прогресс — строки нет, 404 про неопубликованный квест — ошибка чтения', async () => {
      mockedGet.mockRejectedValueOnce(new (ApiError as any)(404, 'Not found', {
        error: 'Progress for quest_id=krakow-dragon not found',
      }));
      await expect(fetchQuestProgress('krakow-dragon')).resolves.toBeNull();

      const unpublished = new (ApiError as any)(404, 'Not found', {
        error: 'Quest with quest_id=krakow-dragon not found',
      });
      mockedGet.mockRejectedValueOnce(unpublished);
      await expect(fetchQuestProgress('krakow-dragon')).rejects.toBe(unpublished);
    });
  });

  const OFFLINE_BUNDLE = { id: 1, quest_id: 'krakow-dragon', steps: [] } as any;

  it('bypasses stale HTTP keys when reading a bundle by numeric ID', async () => {
    mockedGet.mockResolvedValueOnce(OFFLINE_BUNDLE);
    await fetchQuestById(1, 'pl');
    expect(mockedGet).toHaveBeenCalledWith('/quests/1/?lang=pl', undefined, { cache: 'no-store' });
  });

  describe('fetchQuestByQuestId — отмена', () => {
    /**
     * #1992. `cancelQueries` по ключу бандла отменял только query-объект:
     * `signal` не доходил до `apiClient.get`, и 8 КБ всё равно уезжали по сети.
     * Каталог (`fetchAllQuestPages`) сигнал пробрасывает — деталь обязана тоже.
     */
    it('пробрасывает AbortSignal в apiClient, как это делает каталог', async () => {
      const controller = new AbortController();
      mockedGet.mockResolvedValueOnce({ id: 1, quest_id: 'krakow-dragon', steps: [] });

      await fetchQuestByQuestId('krakow-dragon', {
        persistOffline: false,
        signal: controller.signal,
      });

      expect(mockedGet).toHaveBeenCalledWith(
        '/quests/by-quest-id/krakow-dragon/?lang=ru',
        expect.anything(),
        { cache: 'no-store', signal: controller.signal },
      );
    });

    /**
     * Кэш здесь обязан быть НЕПУСТЫМ, иначе тест холостой: при `null` ошибка
     * пробрасывается и без ветки отмены, и он зеленеет на сломанном коде.
     */
    it('отменённый запрос не подменяется офлайн-копией — AbortError пробрасывается', async () => {
      (readCachedQuestBundle as jest.Mock).mockResolvedValueOnce(OFFLINE_BUNDLE);
      const abortError = new Error('Aborted');
      abortError.name = 'AbortError';
      mockedGet.mockRejectedValueOnce(abortError);

      await expect(
        fetchQuestByQuestId('krakow-dragon', { persistOffline: false, signal: new AbortController().signal }),
      ).rejects.toThrow('Aborted');
      // Прямая проверка ветки: без неё кэш был бы прочитан и подменил бы отмену.
      expect(readCachedQuestBundle).not.toHaveBeenCalled();
    });

    it('обычная сетевая ошибка при живом кэше по-прежнему отдаёт офлайн-копию', async () => {
      (readCachedQuestBundle as jest.Mock).mockResolvedValueOnce(OFFLINE_BUNDLE);
      mockedGet.mockRejectedValueOnce(new (ApiError as any)(500, 'Server error'));

      const result = await fetchQuestByQuestId('krakow-dragon', { persistOffline: false });

      expect(result.quest_id).toBe('krakow-dragon');
    });

    it('без signal также исключает старый HTTP-кэш с ключами ответов', async () => {
      mockedGet.mockResolvedValueOnce({ id: 1, quest_id: 'krakow-dragon', steps: [] });

      await fetchQuestByQuestId('krakow-dragon', { persistOffline: false });

      expect(mockedGet).toHaveBeenCalledWith(
        '/quests/by-quest-id/krakow-dragon/?lang=ru',
        expect.anything(),
        { cache: 'no-store' },
      );
    });
  });

  describe('fetchOrCreateProgress', () => {
    it('returns existing progress on successful GET', async () => {
      mockedGet.mockResolvedValueOnce(MOCK_PROGRESS);

      const result = await fetchOrCreateProgress('krakow-dragon');

      expect(mockedGet).toHaveBeenCalledWith('/quest-progress/quest/krakow-dragon/', undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      expect(mockedPost).not.toHaveBeenCalled();
      expect(result).toEqual(MOCK_PROGRESS);
    });

    it('creates progress via POST when GET returns 404', async () => {
      const error404 = new (ApiError as any)(404, 'Not found');
      mockedGet
        .mockRejectedValueOnce(error404) // GET progress → 404
        .mockResolvedValueOnce({ id: 5 }); // GET quest bundle → numeric id

      const newProgress = { ...MOCK_PROGRESS, id: 99, current_index: 0 };
      mockedPost.mockResolvedValueOnce(newProgress);

      const result = await fetchOrCreateProgress('krakow-dragon');

      // Should have called GET for progress, then GET for quest, then POST
      expect(mockedGet).toHaveBeenCalledTimes(2);
      expect(mockedGet).toHaveBeenNthCalledWith(1, '/quest-progress/quest/krakow-dragon/', undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      expect(mockedGet).toHaveBeenNthCalledWith(2, '/quests/by-quest-id/krakow-dragon/?lang=ru', undefined, { cache: 'no-store' });
      expect(mockedPost).toHaveBeenCalledWith('/quest-progress/', { quest: 5 }, undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      expect(result).toEqual(newProgress);
    });

    /**
     * #1992. Числовой id для POST брался ОТДЕЛЬНЫМ сырым GET бандла мимо React
     * Query: на холодном открытии квеста это был третий за загрузку запрос к
     * `by-quest-id` (~8 КБ gzip на проде) ради одного целого числа. Экран
     * квеста уже держит бандл под тем же ключом, поэтому id берётся из кэша;
     * запрос остаётся фолбэком для флаша очереди без экрана (кейс выше).
     */
    it('берёт числовой id из кэша бандла и не тянет бандл второй раз', async () => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      // Числовой id не зависит от языка: годится копия на любой локали (#2197).
      client.setQueryData(queryKeys.questBundle('krakow-dragon', 'pl'), { id: 5 });
      setActiveQueryClient(client);
      try {
        const error404 = new (ApiError as any)(404, 'Not found');
        mockedGet.mockRejectedValueOnce(error404); // GET progress → 404
        const newProgress = { ...MOCK_PROGRESS, id: 99, current_index: 0 };
        mockedPost.mockResolvedValueOnce(newProgress);

        const result = await fetchOrCreateProgress('krakow-dragon');

        expect(mockedGet).toHaveBeenCalledTimes(1);
        expect(mockedGet).toHaveBeenCalledWith('/quest-progress/quest/krakow-dragon/', undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
        expect(mockedGet).not.toHaveBeenCalledWith('/quests/by-quest-id/krakow-dragon/?lang=ru');
        expect(mockedPost).toHaveBeenCalledWith('/quest-progress/', { quest: 5 }, undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
        expect(result).toEqual(newProgress);
      } finally {
        setActiveQueryClient(null);
        client.clear();
      }
    });

    it('re-throws non-404 errors from GET', async () => {
      const error500 = new (ApiError as any)(500, 'Server error');
      mockedGet.mockRejectedValueOnce(error500);

      await expect(fetchOrCreateProgress('krakow-dragon')).rejects.toThrow('Server error');
      expect(mockedPost).not.toHaveBeenCalled();
    });

    it('propagates error if quest fetch fails during 404 recovery', async () => {
      const error404 = new (ApiError as any)(404, 'Not found');
      const questError = new (ApiError as any)(404, 'Quest not found');
      mockedGet
        .mockRejectedValueOnce(error404) // GET progress → 404
        .mockRejectedValueOnce(questError); // GET quest → also 404

      await expect(fetchOrCreateProgress('nonexistent')).rejects.toThrow('Quest not found');
    });

    it('propagates error if POST create fails during 404 recovery', async () => {
      const error404 = new (ApiError as any)(404, 'Not found');
      mockedGet
        .mockRejectedValueOnce(error404) // GET progress → 404
        .mockResolvedValueOnce({ id: 5 }) // GET quest → ok
        .mockRejectedValueOnce(error404); // повторное чтение прогресса → всё ещё нет

      const postError = new (ApiError as any)(400, 'Bad request');
      mockedPost.mockRejectedValueOnce(postError);

      await expect(fetchOrCreateProgress('krakow-dragon')).rejects.toThrow('Bad request');
    });

    // #1905: после логина миграция гостевого прогресса и флаш отложенной очереди
    // зовут создание одновременно; POST на /quest-progress/ не идемпотентен.
    it('creates the row once for parallel calls on the same quest', async () => {
      const error404 = new (ApiError as any)(404, 'Not found');
      const created = { ...MOCK_PROGRESS, id: 461 };
      mockedGet
        .mockRejectedValueOnce(error404) // первый писатель: GET progress → 404
        .mockResolvedValueOnce({ id: 5 }) // GET quest → numeric id
        .mockResolvedValueOnce(created); // второй писатель читает уже созданную запись
      mockedPost.mockResolvedValueOnce(created);

      const [first, second] = await Promise.all([
        fetchOrCreateProgress('krakow-dragon'),
        fetchOrCreateProgress('krakow-dragon'),
      ]);

      expect(mockedPost).toHaveBeenCalledTimes(1);
      expect(first).toBe(created);
      expect(second).toBe(created);
    });

    it('creates progress per quest, not once for all quests', async () => {
      const error404 = new (ApiError as any)(404, 'Not found');
      // Оба чтения прогресса уходят первыми (вызовы стартуют в одном тике),
      // только потом оба читают числовой id квеста.
      mockedGet
        .mockRejectedValueOnce(error404)
        .mockRejectedValueOnce(error404)
        .mockResolvedValueOnce({ id: 5 })
        .mockResolvedValueOnce({ id: 6 });
      mockedPost
        .mockResolvedValueOnce({ ...MOCK_PROGRESS, id: 461 })
        .mockResolvedValueOnce({ ...MOCK_PROGRESS, id: 462 });

      const results = await Promise.all([
        fetchOrCreateProgress('krakow-dragon'),
        fetchOrCreateProgress('antalya-kaleici'),
      ]);

      expect(mockedPost).toHaveBeenCalledTimes(2);
      expect(mockedPost).toHaveBeenCalledWith('/quest-progress/', { quest: 5 }, undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      expect(mockedPost).toHaveBeenCalledWith('/quest-progress/', { quest: 6 }, undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      expect(results.map((progress) => progress.id).sort()).toEqual([461, 462]);
    });

    it('starts a fresh request once the previous one has settled', async () => {
      mockedGet.mockResolvedValueOnce(MOCK_PROGRESS).mockResolvedValueOnce(MOCK_PROGRESS);

      await fetchOrCreateProgress('krakow-dragon');
      await fetchOrCreateProgress('krakow-dragon');

      expect(mockedGet).toHaveBeenCalledTimes(2);
    });

    // #1904: дубль POST на проде отвечает 500 (сырой UniqueViolation), DRF-валидатор
    // дал бы 400, идемпотентный бэкенд — 409. Запись уже есть — перечитываем её.
    it.each([
      [400, 'Bad request'],
      [409, 'Conflict'],
      [500, 'Internal server error'],
    ])('re-reads progress when POST loses the unique race with %s', async (status, message) => {
      const error404 = new (ApiError as any)(404, 'Not found');
      const winner = { ...MOCK_PROGRESS, id: 461 };
      mockedGet
        .mockRejectedValueOnce(error404) // GET progress → 404
        .mockResolvedValueOnce({ id: 5 }) // GET quest → numeric id
        .mockResolvedValueOnce(winner); // повторное чтение → запись победителя
      mockedPost.mockRejectedValueOnce(new (ApiError as any)(status, message));

      await expect(fetchOrCreateProgress('krakow-dragon')).resolves.toBe(winner);
    });

    // #1185: тот же битый сегмент маршрута попадал и в прогресс — прод видел
    // GET /api/quest-progress/quest/undefined/.
    it('does not hit the network for an unusable quest id', async () => {
      await expect(fetchOrCreateProgress('undefined')).rejects.toThrow(/quest id is missing or invalid/);
      expect(mockedGet).not.toHaveBeenCalled();
      expect(mockedPost).not.toHaveBeenCalled();
    });
  });

  // #1905: `answers` уходит на сервер ПОЛНЫМ словарём и серверный заменяет,
  // поэтому дедупликации одного только POST мало — два писателя, посчитавшие
  // слияние от одной и той же базы, затирают ответы друг друга.
  describe('withQuestProgress', () => {
    /** Восстанавливаем чистые моки: постоянный implementation утёк бы дальше по файлу. */
    const resetApiMocks = () => {
      mockedGet.mockReset();
      mockedPost.mockReset();
    };

    it('gives the second writer what the first one wrote, not the same stale base', async () => {
      const error404 = new (ApiError as any)(404, 'Not found');
      let row: any = null;
      mockedGet.mockImplementation(((url: string) => {
        if (url === '/quest-progress/quest/krakow-dragon/') {
          return row ? Promise.resolve(row) : Promise.reject(error404);
        }
        if (url === '/quests/by-quest-id/krakow-dragon/?lang=ru') return Promise.resolve({ id: 5 });
        return Promise.reject(new Error(`unexpected GET ${url}`));
      }) as any);
      mockedPost.mockImplementation((() => {
        row = { ...MOCK_PROGRESS, id: 461, answers: {} };
        return Promise.resolve(row);
      }) as any);

      // Оба писателя пишут полный словарь ответов — ровно как
      // `toQuestProgressServerPayload` на PATCH.
      const write = (stepId: string, answer: string) => async (progress: any) => {
        row = { ...row, answers: { ...progress.answers, [stepId]: answer } };
      };

      try {
        await Promise.all([
          withQuestProgress('krakow-dragon', write('step-1', 'дракон')),
          withQuestProgress('krakow-dragon', write('step-2', 'костёл')),
        ]);

        expect(mockedPost).toHaveBeenCalledTimes(1);
        expect(row.answers).toEqual({ 'step-1': 'дракон', 'step-2': 'костёл' });
      } finally {
        resetApiMocks();
      }
    });

    it('does not let a failed writer block the next one', async () => {
      mockedGet.mockResolvedValue(MOCK_PROGRESS as never);

      try {
        const failed = withQuestProgress('krakow-dragon', async () => {
          throw new Error('merge failed');
        });
        const next = withQuestProgress('krakow-dragon', async (progress) => progress.id);

        await expect(failed).rejects.toThrow('merge failed');
        await expect(next).resolves.toBe(MOCK_PROGRESS.id);
      } finally {
        resetApiMocks();
      }
    });

    describe('поколение снапшота (#2033)', () => {
      const task = jest.fn(async (progress: any) => progress.id);

      beforeEach(() => task.mockClear());

      it('пишет в строку того же поколения, ничего не создавая', async () => {
        mockedGet.mockResolvedValue({ ...MOCK_PROGRESS, id: 100 } as never);

        try {
          await expect(withQuestProgress('krakow-dragon', task, { lineageId: 100 })).resolves.toBe(100);
          expect(mockedPost).not.toHaveBeenCalled();
        } finally {
          resetApiMocks();
        }
      });

      it('строку сбросили на другом устройстве: ни POST, ни задачи', async () => {
        mockedGet.mockRejectedValue(new (ApiError as any)(404, 'Not found') as never);

        try {
          const write = withQuestProgress('krakow-dragon', task, { lineageId: 100 });

          await expect(write).rejects.toBeInstanceOf(QuestProgressLineageMismatch);
          await expect(write).rejects.toMatchObject({ lineageId: 100, current: null });
          expect(mockedPost).not.toHaveBeenCalled();
          expect(task).not.toHaveBeenCalled();
        } finally {
          resetApiMocks();
        }
      });

      it('на месте строки уже новое прохождение: задача его не трогает', async () => {
        const restarted = { ...MOCK_PROGRESS, id: 105, completed: false };
        mockedGet.mockResolvedValue(restarted as never);

        try {
          const write = withQuestProgress('krakow-dragon', task, { lineageId: 100 });

          await expect(write).rejects.toMatchObject({ lineageId: 100, current: restarted });
          expect(task).not.toHaveBeenCalled();
        } finally {
          resetApiMocks();
        }
      });

      it('снапшот без поколения по-прежнему создаёт строку (#1803)', async () => {
        mockedGet
          .mockRejectedValueOnce(new (ApiError as any)(404, 'Not found'))
          .mockResolvedValueOnce({ id: 5 });
        mockedPost.mockResolvedValueOnce({ ...MOCK_PROGRESS, id: 106 });

        try {
          await expect(withQuestProgress('krakow-dragon', task, { lineageId: 0 })).resolves.toBe(106);
          expect(mockedPost).toHaveBeenCalledWith('/quest-progress/', { quest: 5 }, undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
        } finally {
          resetApiMocks();
        }
      });
    });
  });

  describe('createProgress', () => {
    it('calls POST /quest-progress/', async () => {
      mockedPost.mockResolvedValueOnce(MOCK_PROGRESS);
      const result = await createProgress({ quest: 1 });
      expect(mockedPost).toHaveBeenCalledWith('/quest-progress/', { quest: 1 }, undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      expect(result).toEqual(MOCK_PROGRESS);
    });
  });

  describe('updateProgress', () => {
    it('saves a rejected finish without credit and returns the server response on retry', async () => {
      const claim = { completed: true, answers: { 'step-1': 'дракон' }, skipped: { far: true }, early_finish: true };
      mockedPatch.mockRejectedValueOnce(new ApiError(400, 'Invalid', { completed: ['Invalid'] }))
        .mockResolvedValueOnce(MOCK_PROGRESS)
        .mockResolvedValueOnce({ ...MOCK_PROGRESS, completed: true });
      await expect(updateProgress(42, claim)).resolves.toMatchObject({ completed: false, completionRejected: true });
      expect(mockedPatch).toHaveBeenLastCalledWith('/quest-progress/42/', { ...claim, completed: false }, undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      await expect(updateProgress(42, claim)).resolves.toMatchObject({ completed: true });
    });

    it('uses completed=false even on HTTP success and propagates other validation failures', async () => {
      mockedPatch.mockResolvedValueOnce(MOCK_PROGRESS);
      await expect(updateProgress(42, { completed: true })).resolves.toMatchObject({ completed: false, completionRejected: true });
      const invalid = new ApiError(400, 'Invalid', { skipped: ['Invalid'] });
      mockedPatch.mockRejectedValueOnce(invalid);
      await expect(updateProgress(42, { completed: true })).rejects.toBe(invalid);
    });

    it('calls PATCH /quest-progress/{id}/', async () => {
      const updated = { ...MOCK_PROGRESS, current_index: 5 };
      mockedPatch.mockResolvedValueOnce(updated);
      const result = await updateProgress(42, { current_index: 5 });
      expect(mockedPatch).toHaveBeenCalledWith('/quest-progress/42/', { current_index: 5 }, undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
      expect(result).toEqual(updated);
    });
  });

  describe('deleteProgress', () => {
    it('calls DELETE /quest-progress/{id}/', async () => {
      mockedDelete.mockResolvedValueOnce(undefined);
      await deleteProgress(42);
      expect(mockedDelete).toHaveBeenCalledWith('/quest-progress/42/', undefined, expect.objectContaining({ headers: { 'X-MeTravel-Expected-Owner': '169' } }));
    });
  });

  // #1486: до этой задачи при 404 подставлялся детерминированный мок с
  // выдуманными авторами, и однажды он доехал до прода. Читалка обязана
  // показывать либо настоящие отзывы, либо честное пусто.
  describe('fetchQuestReviews', () => {
    it('adapts the public review payload', async () => {
      mockedGet.mockResolvedValueOnce([
        {
          id: 5,
          rating: 4,
          liked: 'Сюжет',
          disliked: '',
          author_name: 'Игрок',
          author_avatar: null,
          created_at: '2026-08-01T10:00:00Z',
        },
      ]);

      const result = await fetchQuestReviews('minsk-cmok');

      expect(mockedGet).toHaveBeenCalledWith('/quests/questminsk-cmok/reviews/?page_size=100');
      expect(result).toEqual([
        {
          id: 5,
          rating: 4,
          liked: 'Сюжет',
          disliked: '',
          authorName: 'Игрок',
          authorAvatar: null,
          // #2169: бэк без #2163 автора не присылает — id не выдумывается.
          authorId: null,
          createdAt: '2026-08-01T10:00:00Z',
          // Бэкенд без #1576 поля `photos` не присылает — читалка обязана
          // получить пустой список, а не `undefined` (#1579).
          photos: [],
        },
      ]);
    });

    it('adapts moderated player photos and keeps their step link (#1575/#1576)', async () => {
      mockedGet.mockResolvedValueOnce([
        {
          id: 5,
          rating: 5,
          liked: '',
          disliked: '',
          author_name: null,
          author_avatar: null,
          created_at: null,
          photos: [
            { id: 11, url: 'https://cdn.example/a.jpg', step_id: 903 },
            { id: 12, url: 'https://cdn.example/b.jpg', step_id: null },
          ],
        },
      ]);

      const [review] = await fetchQuestReviews('minsk-cmok');

      expect(review.photos).toEqual([
        { id: 11, url: 'https://cdn.example/a.jpg', stepId: 903 },
        { id: 12, url: 'https://cdn.example/b.jpg', stepId: null },
      ]);
    });

    it('drops a photo without a usable url instead of rendering an empty tile', async () => {
      mockedGet.mockResolvedValueOnce([
        {
          id: 5,
          rating: 5,
          liked: '',
          disliked: '',
          author_name: null,
          author_avatar: null,
          created_at: null,
          photos: [{ id: 11, url: null }, { id: 12, url: 'https://cdn.example/b.jpg' }],
        },
      ]);

      const [review] = await fetchQuestReviews('minsk-cmok');

      expect(review.photos).toEqual([
        { id: 12, url: 'https://cdn.example/b.jpg', stepId: null },
      ]);
    });

    it('returns an empty list on 404 instead of fabricated reviews', async () => {
      mockedGet.mockRejectedValueOnce(new ApiError(404, 'Not Found'));

      await expect(fetchQuestReviews('minsk-cmok')).resolves.toEqual([]);
    });

    it('returns an empty list when the quest has no reviews', async () => {
      mockedGet.mockResolvedValueOnce({ results: [], next: null });

      await expect(fetchQuestReviews('minsk-cmok')).resolves.toEqual([]);
    });

    it('re-throws a server failure instead of hiding it behind an empty list', async () => {
      mockedGet.mockRejectedValueOnce(new ApiError(500, 'Server Error'));

      await expect(fetchQuestReviews('minsk-cmok')).rejects.toBeInstanceOf(ApiError);
    });

    // Офлайн приходит как ApiError(0) (api/client.ts): falsy-ноль когда-то утёк бы
    // в ветку пустого списка, и читалка сообщила бы «Пока нет отзывов» про квест,
    // отзывы которого просто не загрузились.
    it('re-throws an offline failure instead of reporting the quest as review-free', async () => {
      mockedGet.mockRejectedValueOnce(new ApiError(0, 'offline'));

      await expect(fetchQuestReviews('minsk-cmok')).rejects.toBeInstanceOf(ApiError);
    });

    // Клиентский таймаут — обычный Error без статуса (utils/fetchWithTimeout.ts),
    // а не ApiError: зависший бэк не значит «квест без отзывов».
    it('re-throws a client timeout instead of reporting the quest as review-free', async () => {
      const timeout = new Error('Превышено время ожидания');
      timeout.name = 'TimeoutError';
      mockedGet.mockRejectedValueOnce(timeout);

      await expect(fetchQuestReviews('minsk-cmok')).rejects.toThrow('Превышено время ожидания');
    });

    // Отмена (анмаунт экрана, смена квеста) — не ошибка загрузки: показывать
    // читалке красное состояние не за что.
    it('treats a cancelled request as an empty list, not an error', async () => {
      const abort = new Error('Aborted');
      abort.name = 'AbortError';
      mockedGet.mockRejectedValueOnce(abort);

      await expect(fetchQuestReviews('minsk-cmok')).resolves.toEqual([]);
    });
  });
});

// #2739: снимок шлёт гость, а до выката #2749 путь отвечает 401 из
// `IsAuthenticated` detail-маршрута. Без `skipAuth` клиент принял бы его за
// протухшую сессию: контрольная проба перед отправкой формы регистрации и
// auth-invalidation у гостя.
describe('sendQuestGuestHandoff', () => {
  it('отправляет снимок анонимно с коротким таймаутом', async () => {
    const mockedRequest = apiClient.request as jest.Mock;
    mockedRequest.mockResolvedValueOnce(null);
    const payload = {
      session_key: '6a2955c0-0000-4000-8000-000000000001',
      quest_id: 'grodno-royal',
      redirect_path: '/quests/grodno/grodno-royal',
      progress: {
        current_index: 1,
        unlocked_index: 1,
        answers: { kalozha: 'борисоглебская' },
        attempts: { kalozha: 1 },
        hints: {},
        show_map: false,
        completed: false,
        skipped: {},
        early_finish: false,
        answered_at: { kalozha: 1 },
        updated_at: 1,
      },
    };

    await sendQuestGuestHandoff(payload);

    expect(mockedRequest).toHaveBeenCalledWith(
      '/quest-progress/guest-handoff/',
      { method: 'POST', body: JSON.stringify(payload), skipAuth: true },
      5000,
    );
  });
});
