import { act, renderHook, waitFor } from '@testing-library/react-native';

import { i18n } from '@/i18n';
import { clearFiltersCache } from '@/api/miscOptimized';
import { usePointListCategoryDictionaryModel } from '@/components/travel/hooks/usePointListCategoryDictionaryModel';

const mockUseQuery = jest.fn();
const mockFetchFilters = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useQuery: (...args: any[]) => mockUseQuery(...args),
}));

jest.mock('@/api/misc', () => ({
  fetchFilters: (...args: any[]) => mockFetchFilters(...args),
}));

jest.mock('@/api/queryKeys', () => ({
  queryKeys: {
    filters: (locale: string) => ['filter-options', locale],
  },
}));

jest.mock('@/utils/reactQueryConfig', () => ({
  queryConfigs: {
    static: {},
  },
}));

describe('usePointListCategoryDictionaryModel', () => {
  beforeEach(() => {
    clearFiltersCache();
    mockUseQuery.mockReset();
    mockFetchFilters.mockReset();
  });

  it('uses query data when available and builds derived maps', async () => {
    mockUseQuery.mockReturnValue({
      data: [
        { id: 1, name: 'Озёра' },
        { id: 2, name: 'Горы' },
      ],
    });

    const { result } = await renderHook(() => usePointListCategoryDictionaryModel());

    expect(result.current.siteCategoryDictionary).toEqual([
      { id: 1, name: 'Озёра' },
      { id: 2, name: 'Горы' },
    ]);
    expect(result.current.categoryIdToName.get('1')).toBe('Озёра');
    expect(result.current.categoryNameToIds.get('озёра')).toEqual([1]);
    expect(mockFetchFilters).not.toHaveBeenCalled();
    expect(result.current.initialDictionarySettled).toBe(true);
  });

  it('falls back to fetch when query data is unavailable', async () => {
    mockUseQuery.mockReturnValue({ data: undefined });
    mockFetchFilters.mockResolvedValue({
      categoryTravelAddress: [{ id: 5, name: 'Замки' }],
    });

    const { result } = await renderHook(() => usePointListCategoryDictionaryModel());

    await waitFor(() => {
      expect(result.current.siteCategoryDictionary).toEqual([{ id: '5', name: 'Замки' }]);
    });

    expect(result.current.categoryIdToName.get('5')).toBe('Замки');
    expect(result.current.categoryNameToIds.get('замки')).toEqual(['5']);
  });
  it('does not expose a previous-locale fallback while the new dictionary is loading', async () => {
    mockUseQuery.mockReturnValue({ data: undefined });
    let resolveEn: (data: unknown) => void = () => {};
    mockFetchFilters.mockResolvedValueOnce({ categoryTravelAddress: [{ id: 84, name: 'Озеро' }] })
      .mockImplementationOnce(() => new Promise(resolve => { resolveEn = resolve; }));
    const { result } = await renderHook(() => usePointListCategoryDictionaryModel());
    await waitFor(() => expect(result.current.categoryIdToName.get('84')).toBe('Озеро'));
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(result.current.siteCategoryDictionary).toEqual([]);
    expect(result.current.initialDictionarySettled).toBe(false);
    await act(async () => { resolveEn({ categoryTravelAddress: [{ id: 84, name: 'Lake' }] }); });
    await waitFor(() => expect(result.current.categoryIdToName.get('84')).toBe('Lake'));
    await act(async () => { await i18n.changeLanguage('ru'); });
  });

  it('uses the pinned source locale key and rejects data from a previous key placeholder', async () => {
    mockUseQuery.mockReturnValue({
      isPlaceholderData: true,
      data: [{ id: '84', name: 'Previous locale' }],
    });
    let resolveSource: (data: unknown) => void = () => {};
    mockFetchFilters.mockImplementation(() => new Promise(resolve => { resolveSource = resolve; }));
    const { result } = await renderHook(() => usePointListCategoryDictionaryModel(true, 'ru'));
    expect(mockUseQuery).toHaveBeenLastCalledWith(expect.objectContaining({ queryKey: ['filter-options', 'ru'], enabled: true }));
    expect(result.current.siteCategoryDictionary).toEqual([]);
    expect(result.current.initialDictionarySettled).toBe(false);
    await act(async () => { resolveSource({ categoryTravelAddress: [{ id: 84, name: 'Озеро' }] }); });
    await waitFor(() => expect(result.current.categoryIdToName.get('84')).toBe('Озеро'));
    expect(result.current.initialDictionarySettled).toBe(true);
  });

  it('does not request the Russian payload until the deferred reference path enables it', async () => {
    mockUseQuery.mockReturnValue({ data: undefined });
    const { result } = await renderHook(() => usePointListCategoryDictionaryModel(false, 'ru'));
    expect(mockUseQuery).toHaveBeenLastCalledWith(expect.objectContaining({ queryKey: ['filter-options', 'ru'], enabled: false }));
    expect(mockFetchFilters).not.toHaveBeenCalled();
    expect(result.current.siteCategoryDictionary).toEqual([]);
    expect(result.current.initialDictionarySettled).toBe(true);
  });

  it('distinguishes authoritative empty success from absent and placeholder data', async () => {
    mockUseQuery.mockReturnValue({ data: [], isFetching: true });
    const { result } = await renderHook(() => usePointListCategoryDictionaryModel());
    expect(result.current.initialDictionarySettled).toBe(true);
    expect(mockFetchFilters).not.toHaveBeenCalled();
  });

  it('allows the existing fallback to settle after provider absence, including a failure', async () => {
    mockUseQuery.mockImplementation(() => { throw new Error('No QueryClient') });
    let reject!: (error: Error) => void;
    mockFetchFilters.mockImplementation(() => new Promise((_resolve, fail) => { reject = fail }));
    const { result } = await renderHook(() => usePointListCategoryDictionaryModel());
    expect(result.current.initialDictionarySettled).toBe(false);
    await act(async () => reject(new Error('offline')));
    await waitFor(() => expect(result.current.initialDictionarySettled).toBe(true));
    expect(result.current.siteCategoryDictionary).toEqual([]);
    expect(mockFetchFilters).toHaveBeenCalledTimes(1);
  });

  it('allows terminal query errors but not retrying placeholder data to reveal fallback facts', async () => {
    mockFetchFilters.mockImplementation(() => new Promise(() => {}));
    mockUseQuery.mockReturnValue({ data: undefined, isError: true, isFetching: true });
    const { result, rerender } = await renderHook(() => usePointListCategoryDictionaryModel());
    expect(result.current.initialDictionarySettled).toBe(false);
    mockUseQuery.mockReturnValue({ data: undefined, isError: true, isFetching: false });
    await rerender({});
    expect(result.current.initialDictionarySettled).toBe(true);
    expect(mockFetchFilters).toHaveBeenCalledTimes(1);
  });

});
