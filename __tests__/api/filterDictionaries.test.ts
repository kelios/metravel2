import {
  normalizeFilterCountries,
  normalizeFilterDictionaries,
  normalizeUpsertFilterDictionaries,
} from '@/api/filterDictionaries';

const validFiltersPayload = () => ({
  categories: [{ id: 1, name: 'Походы' }],
  categoryTravelAddress: [{ id: 2, name: 'Музей' }],
  companions: [{ id: 3, name: 'Семья' }],
  complexity: [{ id: 4, name: 'Легко' }],
  month: [{ id: 5, name: 'Май' }],
  over_nights_stay: [{ id: 6, name: 'Отель' }],
  transports: [{ id: 7, name: 'Автомобиль' }],
  sortings: [{ id: 'new', name: 'Новые', sortBy: 'created_at', sortOrder: 'desc' }],
});

describe('filter dictionary runtime contract', () => {
  it('accepts the deployed object-array payload without countries or year', () => {
    expect(normalizeFilterDictionaries(validFiltersPayload())).toEqual(validFiltersPayload());
  });

  it('passes quick_filters through to the catalog and omits them when absent (#3576)', () => {
    const quickFilters = [
      { id: 'with_dog', where: { companions: [9] } },
      { id: 'walking', where: { categories: [2, 21, 22] } },
    ]
    expect(normalizeFilterDictionaries({ ...validFiltersPayload(), quick_filters: quickFilters }).quick_filters)
      .toEqual(quickFilters)
    expect(normalizeFilterDictionaries({ ...validFiltersPayload(), quick_filters: 'broken' })).not.toHaveProperty('quick_filters')
    expect(normalizeFilterDictionaries(validFiltersPayload())).not.toHaveProperty('quick_filters')
  })

  it('orders months by calendar number, not by the alphabetical API order', () => {
    // Deployed `/getFiltersTravel/?lang=en` order (sorted by the Russian name), 2026-11-30.
    const apiOrder = [8, 4, 12, 7, 6, 5, 3, 11, 10, 9, 2, 1];
    const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
      'August', 'September', 'October', 'November', 'December'];
    const payload = validFiltersPayload();
    payload.month = [
      { id: 13, name: 'Unknown' },
      ...apiOrder.map((id) => ({ id, name: names[id - 1] })),
      { id: 0, name: 'Zero' },
    ];

    expect(normalizeFilterDictionaries(payload).month).toEqual([
      ...names.map((name, index) => ({ id: index + 1, name })),
      { id: 13, name: 'Unknown' },
      { id: 0, name: 'Zero' },
    ]);
  });

  it('rejects a malformed option item', () => {
    const payload = validFiltersPayload();
    payload.categories = [{ id: 1, name: '' }];

    expect(() => normalizeFilterDictionaries(payload)).toThrow('categories[0].name');
  });

  it('rejects a missing required array', () => {
    const { transports: _transports, ...payload } = validFiltersPayload();

    expect(() => normalizeFilterDictionaries(payload)).toThrow('Invalid transports');
  });

  it('validates the dedicated countries payload separately', () => {
    expect(
      normalizeFilterCountries([
        { country_id: 1, title_ru: 'Беларусь' },
        { country_id: 2, title_ru: 'Польша' },
      ]),
    ).toEqual([
      { country_id: 1, title_ru: 'Беларусь' },
      { country_id: 2, title_ru: 'Польша' },
    ]);

    expect(() => normalizeFilterCountries([{ id: 1, name: 'Беларусь' }])).toThrow(
      'country_id',
    );
  });

  it.each(['country_code', 'code', 'iso2', 'iso', 'alpha2', 'alpha_2', 'ISO3166_1_alpha2'])(
    'preserves a valid optional %s as the canonical country code', (key) => {
      expect(normalizeFilterCountries([
        { country_id: 616, title_ru: ' Польша ', [key]: ' pl ' },
      ])).toEqual([{ country_id: 616, title_ru: 'Польша', country_code: 'PL' }]);
    },
  );

  it('accepts consistent country code aliases', () => {
    expect(normalizeFilterCountries([
      { country_id: 616, title_ru: 'Польша', country_code: 'pl', iso2: ' PL ' },
    ])).toEqual([{ country_id: 616, title_ru: 'Польша', country_code: 'PL' }]);
  });

  it.each([
    { country_code: undefined },
    { country_code: null },
    { country_code: '' },
    { country_code: 'POL' },
    { country_code: 'PL,DE' },
    { country_code: 616 },
    { country_code: ['PL'] },
    { country_code: 'PL', iso2: 'DE' },
    { country_code: 'PL', iso2: 616 },
  ])('keeps the required country identity when optional codes are unusable: %j', (codes) => {
    expect(normalizeFilterCountries([
      { country_id: 616, title_ru: 'Польша', ...codes },
    ])).toEqual([{ country_id: 616, title_ru: 'Польша' }]);
  });
});

describe('upsert wizard filter dictionaries normalizer', () => {
  it('canonicalizes number ids to strings and keeps names', () => {
    const result = normalizeUpsertFilterDictionaries({
      categories: [{ id: 1, name: 'Походы' }],
      transports: [{ id: 7, name: 'Автомобиль' }],
      complexity: [{ id: 4, name: 'Легко' }],
      companions: [{ id: 3, name: 'Семья' }],
      over_nights_stay: [{ id: 6, name: 'Отель' }],
      month: [{ id: 5, name: 'Май' }],
      countries: [{ country_id: 2, title_ru: 'Польша' }],
    });

    expect(result.categories).toEqual([{ id: '1', name: 'Походы' }]);
    expect(result.transports).toEqual([{ id: '7', name: 'Автомобиль' }]);
    expect(result.countries).toEqual([{ country_id: '2', title_ru: 'Польша' }]);
  });

  it('accepts already-normalized string-id TravelFilters unchanged', () => {
    const input = {
      categories: [{ id: '1', name: 'Горы' }],
      transports: [{ id: '2', name: 'Поезд' }],
      complexity: [{ id: '3', name: 'Средне' }],
      companions: [{ id: '4', name: 'Друзья' }],
      over_nights_stay: [{ id: '5', name: 'Палатка' }],
      month: [{ id: '6', name: 'Июнь' }],
      countries: [{ country_id: '7', title_ru: 'Беларусь' }],
    };

    expect(normalizeUpsertFilterDictionaries(input)).toEqual(input);
  });

  it('resolves backend alias keys and a { data: { filters } } wrapper', () => {
    const result = normalizeUpsertFilterDictionaries({
      data: {
        filters: {
          categoriesTravel: [{ category_id: 10, name_ru: 'Море' }],
          transportsTravel: [{ value: 11, title: 'Самолёт' }],
          overNightsStay: [{ pk: 12, text: 'Кемпинг' }],
          months: [{ id: 13, name: 'Июль' }],
          countries: [{ id: 14, name: 'Литва' }],
        },
      },
    });

    expect(result.categories).toEqual([{ id: '10', name: 'Море' }]);
    expect(result.transports).toEqual([{ id: '11', name: 'Самолёт' }]);
    expect(result.over_nights_stay).toEqual([{ id: '12', name: 'Кемпинг' }]);
    expect(result.month).toEqual([{ id: '13', name: 'Июль' }]);
    expect(result.countries).toEqual([{ country_id: '14', title_ru: 'Литва' }]);
    expect(result.complexity).toEqual([]);
    expect(result.companions).toEqual([]);
  });

  it('degrades to empty lists for null, wrong-typed or malformed data instead of throwing', () => {
    const empty = {
      categories: [],
      transports: [],
      complexity: [],
      companions: [],
      over_nights_stay: [],
      month: [],
      countries: [],
    };

    expect(normalizeUpsertFilterDictionaries(null)).toEqual(empty);
    expect(normalizeUpsertFilterDictionaries(undefined)).toEqual(empty);
    expect(
      normalizeUpsertFilterDictionaries({ categories: 'not-an-array' } as unknown as Record<string, unknown>),
    ).toEqual(empty);
  });
});
