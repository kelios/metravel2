import { renderHook, act } from '@testing-library/react-native';
import { useListTravelFilters } from '@/components/listTravel/hooks/useListTravelFilters';

const makeOptions = () => ({
  categories: [
    { id: '1', name: 'Горы' },
    { id: '2', name: 'Море' },
  ],
  transports: [
    { id: '10', name: 'Авто' },
  ],
  categoryTravelAddress: [
    { id: '84', name: 'Озеро' },
    { id: '110', name: 'Река' },
  ],
  companions: [] as { id: string; name: string }[],
  complexity: [] as { id: string; name: string }[],
  month: [] as { id: string; name: string }[],
  over_nights_stay: [] as { id: string; name: string }[],
  countries: [] as { country_id: number; title_ru: string }[],
});

const setup = async (overrides: Partial<Parameters<typeof useListTravelFilters>[0]> = {}) => {
  const options = overrides.options ?? makeOptions();
  const result = await renderHook(() =>
    useListTravelFilters({
      options,
      isMeTravel: false,
      isExport: false,
      isTravelBy: false,
      userId: null,
      user_id: undefined,
      ...overrides,
    }),
  );
  return { ...result, options };
};

describe('useListTravelFilters', () => {
  it('switches between admin unpublished, personal statuses and the moderation queue', async () => {
    const { result } = await setup({ isMeTravel: true, isSuperuser: true, userId: '42' });
    for (const [key, value] of [['draftsOnly', true], ['publishedOnly', true], ['moderation', 0]] as const) {
      await act(() => result.current.onSelect(key, value));
      await act(() => result.current.onSelect('allAuthorsUnpublishedOnly', true));
      expect(result.current.filter[key]).toBeUndefined();
      expect(result.current.queryParams).toEqual({
        publish: 0,
        includeDrafts: true,
        exclude_current_user: true,
      });
      await act(() => result.current.onSelect(key, value));
      expect(result.current.filter.allAuthorsUnpublishedOnly).toBeUndefined();
    }
    await act(() => result.current.onSelect('allAuthorsUnpublishedOnly', true));
    await act(() => result.current.onSelect('allAuthorsUnpublishedOnly', undefined));
    expect(result.current.queryParams).toEqual({ user_id: '42', includeDrafts: true });
    await act(() => result.current.onSelect('allAuthorsUnpublishedOnly', true));
    await act(() => result.current.resetFilters());
    expect(result.current.queryParams).toEqual({ user_id: '42', includeDrafts: true });
  });

  it('builds stable, cleaned queryParams without empty values', async () => {
    const { result } = await setup();

    await act(() => {
      result.current.onSelect('countries', [3, null, undefined, '']);
      result.current.onSelect('year', '');
    });

    const first = result.current.queryParams;

    await act(() => {
      // тот же набор значений в другом порядке не должен менять строку
      result.current.onSelect('countries', ['3', 3]);
    });

    const second = result.current.queryParams;

    // Пустые элементы не должны превращаться в валидный numeric ID 0.
    expect(first).toEqual({
      countries: [3],
      publish: 1,
      moderation: 1,
    });

    // Повторный эквивалентный выбор сохраняет тот же нормализованный контракт.
    expect(second).toEqual({
      countries: [3],
      publish: 1,
      moderation: 1,
    });
  });

  it('maps textual categories to numeric ids for filter state and queryParams', async () => {
    const { result } = await setup();

    await act(() => {
      result.current.onSelect('categories', ['Горы', '2']);
    });

    expect(result.current.filter.categories).toEqual([2, 1]);
    expect(result.current.queryParams.categories).toEqual([1, 2]);
  });

  it('maps textual point categories to numeric ids for filter state and queryParams', async () => {
    const { result } = await setup();

    await act(() => {
      result.current.onSelect('categoryTravelAddress', ['Озеро', '110']);
    });

    expect(result.current.filter.categoryTravelAddress).toEqual([110, 84]);
    expect(result.current.queryParams.categoryTravelAddress).toEqual([84, 110]);
  });

  it('keeps year as non-empty trimmed string and drops empty year', async () => {
    const { result } = await setup();

    await act(() => {
      result.current.applyFilter({ year: ' 2024 ' } as any);
    });

    expect(result.current.filter.year).toBe('2024');
    expect(result.current.queryParams.year).toBe('2024');

    await act(() => {
      result.current.applyFilter({ year: '' } as any);
    });

    expect(result.current.filter.year).toBeUndefined();
    expect(result.current.queryParams.year).toBeUndefined();
  });

  it('removes field from filter when onSelect gets empty value', async () => {
    const { result } = await setup();

    await act(() => {
      result.current.onSelect('transports', [10]);
    });
    expect(result.current.filter.transports).toEqual([10]);

    await act(() => {
      result.current.onSelect('transports', []);
    });

    expect(result.current.filter.transports).toBeUndefined();
    expect(result.current.queryParams.transports).toBeUndefined();
  });

  it('adds and removes category names via handleToggleCategory', async () => {
    const { result } = await setup();

    await act(() => {
      result.current.handleToggleCategory('Горы');
    });
    expect(result.current.filter.categories).toEqual([1]);

    await act(() => {
      result.current.handleToggleCategory('Горы');
    });
    // При пустом массиве onSelect удаляет поле из фильтра
    expect(result.current.filter.categories).toBeUndefined();
  });

  it('uses context flags isMeTravel / isTravelBy for queryParams', async () => {
    const { result: resultTravelBy } = await setup({ isTravelBy: true });

    // Для travelsby должен проставляться countries = [BELARUS_ID] (3 по умолчанию)
    expect(resultTravelBy.current.queryParams.countries).toEqual([3]);

    const { result: resultMeTravel } = await setup({ isMeTravel: true, userId: '42' });
    expect(resultMeTravel.current.queryParams.user_id).toBe('42');
    // /metravel по умолчанию включает черновики; статусные тоглы сужают список явно.
    expect(resultMeTravel.current.queryParams.includeDrafts).toBe(true);
    expect(resultMeTravel.current.queryParams.publish).toBeUndefined();
    expect(resultMeTravel.current.queryParams.moderation).toBeUndefined();
  });

  it('builds draft query params for "Мои путешествия" when draftsOnly is selected', async () => {
    const { result } = await setup({ isMeTravel: true, userId: '42' });

    await act(() => {
      result.current.onSelect('draftsOnly', true);
    });

    expect(result.current.queryParams).toEqual({
      includeDrafts: true,
      moderation: 0,
      publish: 0,
      user_id: '42',
    });
  });

  it('builds staff-wide pending queue params for "Мои путешествия" admin moderation toggle', async () => {
    const { result } = await setup({ isMeTravel: true, userId: '42' });

    await act(() => {
      result.current.onSelect('moderation', 0);
    });

    expect(result.current.filter).toEqual({ moderation: 0 });
    expect(result.current.queryParams).toEqual({
      publication_status: 'pending_review',
    });
  });

  it('keeps moderation queue mutually exclusive with draft and published modes', async () => {
    const { result } = await setup({ isMeTravel: true, userId: '42' });

    await act(() => {
      result.current.onSelect('draftsOnly', true);
      result.current.onSelect('moderation', 0);
    });

    expect(result.current.filter).toEqual({ moderation: 0 });

    await act(() => {
      result.current.onSelect('publishedOnly', true);
    });

    expect(result.current.filter).toEqual({ publishedOnly: true });
    expect(result.current.queryParams).toEqual({
      moderation: 1,
      publish: 1,
      user_id: '42',
    });
  });

  describe('initialFilter', () => {
    it('uses INITIAL_FILTER (empty) when initialFilter is not provided', async () => {
      const { result } = await setup();
      expect(result.current.filter).toEqual({});
    });

    it('initialises filter state from initialFilter when provided', async () => {
      const { result } = await setup({
        initialFilter: { categories: [2, 21], over_nights_stay: [1] },
      });
      expect(result.current.filter.categories).toEqual([2, 21]);
      expect(result.current.filter.over_nights_stay).toEqual([1]);
    });

    it('reflects initialFilter in queryParams immediately', async () => {
      const { result } = await setup({
        initialFilter: { month: [6, 7, 8] },
      });
      expect(result.current.queryParams.month).toEqual([6, 7, 8]);
    });

    it('allows overriding initialFilter values via onSelect', async () => {
      const { result } = await setup({
        initialFilter: { categories: [2, 21] },
      });

      await act(() => {
        result.current.onSelect('categories', [22]);
      });

      expect(result.current.filter.categories).toEqual([22]);
      expect(result.current.queryParams.categories).toEqual([22]);
    });

    it('allows resetting to empty state via resetFilters even when initialFilter was set', async () => {
      const { result } = await setup({
        initialFilter: { categories: [2], month: [6, 7, 8] },
      });

      await act(() => {
        result.current.resetFilters();
      });

      expect(result.current.filter).toEqual({});
    });

    it('handles initialFilter with multiple filter types simultaneously', async () => {
      const { result } = await setup({
        initialFilter: {
          categories: [22, 2],
          over_nights_stay: [1, 8],
          month: [9, 10, 11],
        },
      });

      expect(result.current.filter.categories).toEqual([22, 2]);
      expect(result.current.filter.over_nights_stay).toEqual([1, 8]);
      expect(result.current.filter.month).toEqual([9, 10, 11]);
      expect(result.current.queryParams.over_nights_stay).toEqual([1, 8]);
      expect(result.current.queryParams.month).toEqual([9, 10, 11]);
    });

    it('ignores undefined initialFilter (falls back to empty filter)', async () => {
      const { result } = await setup({ initialFilter: undefined });
      expect(result.current.filter).toEqual({});
    });
  });

  // #2903: «Ближе ко мне» — серверная сортировка с точкой отсчёта; «По
  // релевантности» — отсутствие `sort` в запросе.
  it('sends the distance origin only with the distance sort and drops the relevance id', async () => {
    const { result } = await setup({ distanceOrigin: { lat: 53.68321, lng: 23.83456 } });

    await act(() => result.current.onSelect('sort', 'distance'));
    expect(result.current.filter.sort).toBe('distance');
    expect(result.current.queryParams).toEqual(expect.objectContaining({ sort: 'distance', lat: 53.68, lng: 23.83 }));

    await act(() => result.current.onSelect('sort', 'relevance'));
    expect(result.current.filter.sort).toBeUndefined();
    expect(result.current.queryParams).not.toHaveProperty('sort');
    expect(result.current.queryParams).not.toHaveProperty('lat');

    await act(() => result.current.onSelect('sort', 'newest'));
    expect(result.current.queryParams.sort).toBe('newest');
    expect(result.current.queryParams).not.toHaveProperty('lng');
  });
});


describe('strict catalog city radius', () => {
  it('binds an explicit city, aligns distance sorting and clears the limit without GPS fallback', async () => {
    const { result } = await setup({
      radiusEnabled: true,
      selectedRadiusCity: { name: 'Kraków', lat: 50.061431, lng: 19.936581 },
      distanceOrigin: { lat: 1.23, lng: 4.56 },
    });
    await act(() => result.current.onSelect('sort', 'distance'));
    expect(result.current.queryParams).toMatchObject({ lat: 1.23, lng: 4.56 });
    await act(() => result.current.onSelect('max_distance_km', '50'));
    expect(result.current.queryParams).toMatchObject({
      max_distance_km: '50', from: 'Kraków', from_lat: '50.06143', from_lng: '19.93658',
      lat: '50.06143', lng: '19.93658',
    });
    expect(result.current.queryParams).not.toHaveProperty('radius_origin');
    await act(() => result.current.onSelect('max_distance_km', undefined));
    expect(result.current.filter).not.toHaveProperty('radius_origin');
    expect(result.current.queryParams).not.toHaveProperty('max_distance_km');
    expect(result.current.queryParams).toMatchObject({ lat: 1.23, lng: 4.56 });
    expect(result.current.queryParams).not.toHaveProperty('from');
  });
  it('does not turn a GPS sort origin or owner list into an explicit radius', async () => {
    const { result } = await setup({ radiusEnabled: true, distanceOrigin: { lat: 1.23, lng: 4.56 } });
    await act(() => result.current.onSelect('max_distance_km', '100'));
    expect(result.current.queryParams).not.toHaveProperty('max_distance_km');
    const owned = await setup({ isMeTravel: true, userId: '42', radiusEnabled: false,
      selectedRadiusCity: { name: 'Kraków', lat: 50, lng: 19 } });
    await act(() => owned.result.current.onSelect('max_distance_km', '100'));
    expect(owned.result.current.queryParams).not.toHaveProperty('max_distance_km');
  });
});


it('retires the exact bound limit when the shared departure city changes or clears outside the picker', async () => {
  const first = { name: 'Kraków', lat: 50, lng: 19 };
  const second = { name: 'Warsaw', lat: 52, lng: 21 };
  const cityProps = { selectedRadiusCity: first as typeof first | null };
  const { result, rerender } = await renderHook(
    ({ selectedRadiusCity }: typeof cityProps) => useListTravelFilters({
      isMeTravel: false, isExport: false, isTravelBy: false, userId: null,
      radiusEnabled: true, selectedRadiusCity,
    }), { initialProps: cityProps });
  await act(() => result.current.onSelect('max_distance_km', '50'));
  expect(result.current.queryParams).toMatchObject({ max_distance_km: '50', from: 'Kraków' });
  await rerender({ selectedRadiusCity: second });
  expect(result.current.queryParams).not.toHaveProperty('max_distance_km');
  await act(() => result.current.onSelect('max_distance_km', '100'));
  expect(result.current.queryParams).toMatchObject({ max_distance_km: '100', from: 'Warsaw' });
  await rerender({ selectedRadiusCity: null });
  expect(result.current.queryParams).not.toHaveProperty('max_distance_km');
  expect(result.current.filter).not.toHaveProperty('radius_origin');
});
