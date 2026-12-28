import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useMapFilters } from '@/hooks/map/useMapFilters';
import { fetchFiltersMap } from '@/api/map';
import { mapCategoryNamesToIds } from '@/utils/filterQuery';
import { i18n } from '@/i18n';

jest.mock('@/api/map', () => ({
  fetchFiltersMap: jest.fn(),
}));

const mockedFetchFiltersMap = fetchFiltersMap as jest.MockedFunction<typeof fetchFiltersMap>;

describe('useMapFilters', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('normalizes sightseeing categories from localized API fields', async () => {
    mockedFetchFiltersMap.mockResolvedValue({
      categories: [],
      categoryTravelAddress: [
        { id: 84, name_ru: 'Замки' } as any,
        { value: 26, title: 'Болота' } as any,
        { pk: 11, text: 'Музеи' } as any,
      ],
      companions: [],
      complexity: [],
      countries: [],
      month: [],
      over_nights_stay: [],
      transports: [],
      year: '',
    });

    const { result } = await renderHook(() => useMapFilters());

    await waitFor(() => {
      expect(result.current.filters.categoryTravelAddress).toEqual([
        { id: '84', name: 'Замки' },
        { id: '26', name: 'Болота' },
        { id: '11', name: 'Музеи' },
      ]);
    });
  });
  // #2374 (MAP-FILTER-DICTIONARY-KEY-001): живой `GET /api/filterformap/` отдаёт
  // словарь типов мест под ключом `categories` (TravelCategoryAddress), ключа
  // `categoryTravelAddress` в ответе нет. Словарь чипов обязан собираться из него,
  // иначе имя чипа не превращается в ID и фильтр уходит на клиент по первой странице.
  it('builds the point-type chip dictionary from the `categories` key of /api/filterformap/', async () => {
    mockedFetchFiltersMap.mockResolvedValue({
      categories: [
        { id: '205', name: 'автобус' },
        { id: '43', name: 'Замок' },
        { id: '115', name: 'Руины замка' },
      ],
      radius: [{ id: '60', name: '60' }],
    } as any);

    const { result } = await renderHook(() => useMapFilters());

    await waitFor(() => {
      expect(result.current.filters.categoryTravelAddress).toHaveLength(3);
    });
    expect(
      mapCategoryNamesToIds(['Замок', 'Руины замка'], result.current.filters.categoryTravelAddress),
    ).toEqual([43, 115]);
  });

  it('routes URL `?categories=` names into the point-type chip channel', async () => {
    mockedFetchFiltersMap.mockResolvedValue({
      categories: [{ id: '43', name: 'Замок' }],
      radius: [],
    } as any);

    const { result } = await renderHook(() => useMapFilters({ initialCategories: ['Замок'] }));

    expect(result.current.filterValues.categoryTravelAddress).toEqual(['Замок']);
    expect(result.current.filterValues.categories).toEqual([]);
    await waitFor(() => {
      expect(
        mapCategoryNamesToIds(
          result.current.filterValues.categoryTravelAddress,
          result.current.filters.categoryTravelAddress,
        ),
      ).toEqual([43]);
    });
  });

  it('preserves numeric and unknown URL tokens during loading, then resolves only registered IDs', async () => {
    let finish!: (value: any) => void;
    mockedFetchFiltersMap.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const { result } = await renderHook(() => useMapFilters({ initialCategories: ['43', 'Unknown'] }));
    expect(result.current.filters.categoryDictionaryState).toBe('loading');
    expect(result.current.filterValues.categoryTravelAddress).toEqual(['43', 'Unknown']);
    await act(async () => { finish({ categories: [{ id: '43', name: 'Замок' }] }); });
    await waitFor(() => expect(result.current.filters.categoryDictionaryState).toBe('ready'));
    expect(result.current.filterValues.categoryTravelAddress).toEqual(['Замок', 'Unknown']);
  });

  it('retains pending tokens when the dictionary request fails', async () => {
    mockedFetchFiltersMap.mockRejectedValue(new Error('dictionary unavailable'));
    const { result } = await renderHook(() => useMapFilters({ initialCategories: ['43', 'Unknown'] }));
    await waitFor(() => expect(result.current.filters.categoryDictionaryState).toBe('error'));
    expect(result.current.filterValues.categoryTravelAddress).toEqual(['43', 'Unknown']);
    expect(result.current.error).toBeTruthy();
  });

  it('distinguishes a loaded empty dictionary from pending loading', async () => {
    mockedFetchFiltersMap.mockResolvedValue({ categories: [] } as any);
    const { result } = await renderHook(() => useMapFilters({ initialCategories: ['43'] }));
    await waitFor(() => expect(result.current.filters.categoryDictionaryState).toBe('ready'));
    expect(result.current.filters.categoryTravelAddress).toEqual([]);
    expect(result.current.filterValues.categoryTravelAddress).toEqual(['43']);
  });

  it('classifies only confirmed unknown numeric URL IDs, with explicit removal preserving real filters (#4820)', async () => {
    let finish!: (value: any) => void;
    mockedFetchFiltersMap.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const { result } = await renderHook(() => useMapFilters({
      initialCategories: ['43', '9999', 'Legacy name'], initialSearchQuery: 'fixture', initialRadius: '50',
    }));
    expect(result.current.filters.staleUrlCategoryIds).toEqual([]);
    await act(async () => { finish({ categories: [{ id: '43', name: 'Замок' }] }); });
    await waitFor(() => expect(result.current.filters.staleUrlCategoryIds).toEqual(['9999']));
    expect(result.current.filterValues.categoryTravelAddress).toEqual(['Замок', '9999', 'Legacy name']);
    await act(() => result.current.handleFilterChangeForPanel('categoryTravelAddress', ['Замок', 'Legacy name']));
    expect(result.current.filters.staleUrlCategoryIds).toEqual([]);
    expect(result.current.filterValues).toEqual(expect.objectContaining({
      categoryTravelAddress: ['Замок', 'Legacy name'], searchQuery: 'fixture', radius: '50',
    }));
    await act(() => result.current.handleFilterChangeForPanel('categoryTravelAddress', ['Замок', '9999']));
    expect(result.current.filters.staleUrlCategoryIds).toEqual([]);
  });

  it('never classifies an unknown numeric URL ID on dictionary failure', async () => {
    mockedFetchFiltersMap.mockRejectedValue(new Error('503'));
    const { result } = await renderHook(() => useMapFilters({ initialCategories: ['9999'] }));
    await waitFor(() => expect(result.current.filters.categoryDictionaryState).toBe('error'));
    expect(result.current.filters.staleUrlCategoryIds).toEqual([]);
    expect(result.current.filterValues.categoryTravelAddress).toEqual(['9999']);
  });

  // Живой клиент без `throwOnError` превращает отказ в пустой словарь, и действующая
  // категория из ссылки выглядела устаревшей. Здесь настоящий клиент, не мок отказа.
  it.each([
    ['503', { ok: false, status: 503, statusText: '', text: async () => '{}' }],
    ['200 with an aborted body', { ok: true, status: 200, statusText: '', text: async () => { throw new Error('body aborted'); } }],
    ['200 with an empty body', { ok: true, status: 200, statusText: '', text: async () => '' }],
    ['200 with truncated JSON', { ok: true, status: 200, statusText: '', text: async () => '{"categories":[{"id":"76"' }],
    ['200 without categories', { ok: true, status: 200, statusText: '', text: async () => 'null' }],
  ])('keeps a real category ID when the live client answers %s (#4820)', async (_case, response) => {
    const actual = jest.requireActual('@/api/map') as typeof import('@/api/map');
    mockedFetchFiltersMap.mockImplementation(actual.fetchFiltersMap);
    const originalFetch = global.fetch;
    global.fetch = jest.fn(async () => response) as unknown as typeof fetch;
    try {
      const { result } = await renderHook(() => useMapFilters({ initialCategories: ['76', '9999'] }));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.filters.categoryDictionaryState).toBe('error');
      expect(result.current.filters.staleUrlCategoryIds).toEqual([]);
      expect(result.current.filterValues.categoryTravelAddress).toEqual(['76', '9999']);
      expect(global.fetch).toHaveBeenCalled();
      expect(result.current.filters.retryCategoryDictionary).toBeInstanceOf(Function);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('offers a dictionary retry only while a selected category cannot be resolved (#4820)', async () => {
    mockedFetchFiltersMap.mockRejectedValue(new Error('503'));
    const { result } = await renderHook(() => useMapFilters({ initialCategories: ['43'] }));
    await waitFor(() => expect(result.current.filters.retryCategoryDictionary).toBeInstanceOf(Function));

    let respond: (value: any) => void = () => {};
    mockedFetchFiltersMap.mockReturnValue(new Promise((resolve) => { respond = resolve; }) as any);
    await act(async () => { result.current.filters.retryCategoryDictionary?.(); });
    expect(result.current.filters.categoryDictionaryState).toBe('loading');
    expect(result.current.filters.retryCategoryDictionary).toBeUndefined();
    await act(async () => { respond({ categories: [{ id: '43', name: 'Замок' }] }); });
    await waitFor(() => expect(result.current.filterValues.categoryTravelAddress).toEqual(['Замок']));
    expect(result.current.filters.retryCategoryDictionary).toBeUndefined();

    mockedFetchFiltersMap.mockRejectedValue(new Error('503'));
    const { result: named } = await renderHook(() => useMapFilters({ initialCategories: ['Замок'] }));
    await waitFor(() => expect(named.current.filters.categoryDictionaryState).toBe('error'));
    expect(named.current.filters.retryCategoryDictionary).toBeUndefined();

    const { result: unfiltered } = await renderHook(() => useMapFilters());
    await waitFor(() => expect(unfiltered.current.filters.categoryDictionaryState).toBe('error'));
    expect(unfiltered.current.filters.retryCategoryDictionary).toBeUndefined();
  });

  // #3864 (MAP-FILTER-CATEGORY-LABELS-001): словарь запрашивается на языке интерфейса,
  // `localized_name` — только подпись, выбор остаётся на русском ключе при смене языка.
  describe('localized dictionary', () => {
    afterEach(async () => {
      await act(async () => { await i18n.changeLanguage('ru'); });
    });

    it('requests the active locale, keeps localized_name as a label and refetches on locale change', async () => {
      await act(async () => { await i18n.changeLanguage('pl'); });
      mockedFetchFiltersMap.mockImplementation(async (options) => ({
        categories: [
          { id: '76', name: 'Музей', ...(options?.lang === 'pl' ? { localized_name: 'Muzeum' } : {}),
            ...(options?.lang === 'en' ? { localized_name: 'Museum' } : {}) },
          { id: '136', name: 'Усадьба' },
        ],
        radius: [],
      }) as any);

      const { result } = await renderHook(() => useMapFilters({ initialCategories: ['76'] }));

      await waitFor(() => {
        expect(result.current.filters.categoryTravelAddress).toEqual([
          { id: '76', name: 'Музей', localizedName: 'Muzeum' },
          { id: '136', name: 'Усадьба' },
        ]);
      });
      expect(mockedFetchFiltersMap).toHaveBeenLastCalledWith(expect.objectContaining({ lang: 'pl' }));
      expect(result.current.filterValues.categoryTravelAddress).toEqual(['Музей']);

      await act(async () => { await i18n.changeLanguage('en'); });

      await waitFor(() => {
        expect(result.current.filters.categoryTravelAddress[0]).toEqual(
          { id: '76', name: 'Музей', localizedName: 'Museum' },
        );
      });
      expect(mockedFetchFiltersMap).toHaveBeenLastCalledWith(expect.objectContaining({ lang: 'en' }));
      expect(result.current.filterValues.categoryTravelAddress).toEqual(['Музей']);
      expect(mapCategoryNamesToIds(['Музей'], result.current.filters.categoryTravelAddress)).toEqual([76]);
    });

    it('ignores an empty localized_name', async () => {
      mockedFetchFiltersMap.mockResolvedValue({
        categories: [{ id: '76', name: 'Музей', localized_name: '  ' }],
        radius: [],
      } as any);

      const { result } = await renderHook(() => useMapFilters());

      await waitFor(() => {
        expect(result.current.filters.categoryTravelAddress).toEqual([{ id: '76', name: 'Музей' }]);
      });
    });
  });
});
