/* No browser, HTTP listener, application database or credentials. */
const { prepareCountryIdentities, prepareCityIdentities, assertCreatedCity } = require('../../scripts/lib/questCityIdentity');

const origin = 'https://fixture.invalid';
const ec = { name: 'Куэнка', country: 221 };
const es = { name: 'Куэнка', country: 87 };
const quest = (city: typeof ec, bundle?: unknown) => ({ quest: { quest_id: 'fixture', city }, bundle });
const reference = new Map<number, string | null>([[221, 'EC'], [87, 'ES'], [59, 'GP'], [61, 'GP'], [300, null]]);
const row = (id: number, country_code: string, name_canonical = 'Куэнка', country_id = country_code.toUpperCase() === 'ES' ? 87 : country_code.toUpperCase() === 'GP' ? 59 : 221) => ({ id, name_canonical, country_id, country_code, name: 'Localized display' });
const page = (results: unknown[], count = results.length, next: string | null = null) => ({ results, count, next, previous: null });
const resolve = (prepared: unknown[], get = jest.fn().mockResolvedValue(page([])), dry = false) =>
  prepareCityIdentities(prepared, get, origin, dry, reference);
const values = (map: Map<string, number | null>) => [...map.values()];

describe('migration country-aware city identity preflight', () => {
  it('reads past the first same-name foreign city, uses canonical name and separates the same name by country', async () => {
    const get = jest.fn().mockResolvedValueOnce(page([row(10, 'ES')], 2, `${origin}/api/quest-cities/?page=2`))
      .mockResolvedValueOnce(page([row(11, 'ec')], 2));
    const map = await resolve([quest(ec), quest(es), quest(ec)], get);
    expect(values(map)).toEqual([11, 10]);
    expect(get.mock.calls).toEqual([['/api/quest-cities/'], ['/api/quest-cities/?page=2']]);
  });
  it('does not reuse the foreign row if the desired country is absent', async () => {
    const get = jest.fn().mockResolvedValue(page([row(10, 'ES')]));
    expect(values(await resolve([quest(ec)], get))).toEqual([null]);
  });
  it('rejects duplicate matching canonical rows even when the first row matched', async () => {
    const get = jest.fn().mockResolvedValueOnce(page([row(11, 'EC')], 2, '?page=2'))
      .mockResolvedValueOnce(page([row(12, 'EC')], 2));
    await expect(resolve([quest(ec)], get)).rejects.toThrow('Неоднозначный город');
  });
  it.each([
    [page([row(10, 'ES')], 2), 'Неполный каталог'],
    [page([row(10, 'ES')], 2, '?page=1'), 'Некорректная пагинация'],
    [page([row(10, 'ES')], 2, 'https://foreign.invalid/api/quest-cities/?page=2'), 'Некорректная пагинация'],
    [page([row(10, 'ES')], 2, '/api/other/?page=2'), 'Некорректная пагинация'],
    [page([{ id: 10, name: 'Куэнка', country_id: 221, country_code: 'EC' }]), 'Некорректная идентичность'],
    [page([{ id: 10, name_canonical: 'Куэнка', country_id: 221 }]), 'Некорректный код страны'],
    [page([row(10, 'EC\n')]), 'Некорректный код страны'],
    [page([], 10001, '?page=2'), 'Некорректная страница'],
    [{ data: [] }, 'Некорректная страница'],
  ])('refuses incomplete or malformed catalogues (%j)', async (response, reason) => {
    const get = jest.fn().mockResolvedValue(response);
    await expect(resolve([quest(ec)], get)).rejects.toThrow(String(reason));
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('refuses count drift or duplicate IDs instead of inferring absence', async () => {
    const first = page([row(10, 'ES')], 2, '?page=2');
    const drift = jest.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(page([row(11, 'EC')], 3));
    const duplicate = jest.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(page([row(10, 'EC')], 2));
    await expect(resolve([quest(ec)], drift)).rejects.toThrow('Каталог городов изменился');
    await expect(resolve([quest(ec)], duplicate)).rejects.toThrow('Повторяющийся id');
  });
  it('refuses a failed later read and caps a never-finishing catalogue', async () => {
    const failing = jest.fn().mockResolvedValueOnce(page([row(10, 'ES')], 2, '?page=2')).mockRejectedValueOnce(Error('read failed'));
    await expect(resolve([quest(ec)], failing)).rejects.toThrow('read failed');
    let n = 0;
    const endless = jest.fn().mockImplementation(async () => page([row(++n, 'ES', `Other ${n}`)], 101, `?page=${n + 1}`));
    await expect(resolve([quest(ec)], endless)).rejects.toThrow('Превышен предел');
    expect(endless).toHaveBeenCalledTimes(100);
  });
  it('never looks up or writes a city when an existing quest has the right canonical identity', async () => {
    const get = jest.fn();
    expect(values(await resolve([quest(ec, {id: 42, city: row(11, 'EC')})], get))).toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });
  it('checks existing quests across the entire batch before even reading the city catalogue', async () => {
    const get = jest.fn();
    await expect(resolve([quest(ec), quest(ec, {id: 42, city: row(10, 'ES')})], get)).rejects.toThrow('Город существующего квеста');
    await expect(resolve([quest(ec), quest(ec, {id: 42})], get)).rejects.toThrow('Некорректный id');
    expect(get).not.toHaveBeenCalled();
  });
  it('refuses inconsistent existing-city evidence and a catalogue that contradicts it', async () => {
    const existing = quest(ec, {id: 42, city: row(11, 'EC')});
    const get = jest.fn().mockResolvedValue(page([row(12, 'EC')]));
    await expect(resolve([existing, quest(ec, {id: 43, city: row(12, 'EC')})], get)).rejects.toThrow('Неоднозначный город существующих');
    expect(get).not.toHaveBeenCalled();
    await expect(resolve([existing, quest(ec)], get)).rejects.toThrow('Каталог не подтверждает');
  });
  it('preserves no-network dry-run and distinct-country identity keys', async () => {
    const get = jest.fn();
    expect(values(await resolve([quest(ec), quest(es), quest(ec)], get, true))).toEqual([null, null]);
    expect(get).not.toHaveBeenCalled();
  });
  it.each([59, 61])('refuses ambiguous GP read identity for source FK %s, existing or new, before catalogue read', async country => {
    const get = jest.fn().mockResolvedValue(page([row(10, 'GP')]));
    const gp = { ...ec, country };
    await expect(resolve([quest(gp)], get)).rejects.toThrow('Неоднозначный код страны');
    await expect(resolve([quest(ec), quest(gp, {id: 42, city: row(10, 'GP')})], get)).rejects.toThrow('Неоднозначный код страны');
    await expect(resolve([quest(gp), quest({...gp, country: country === 59 ? 61 : 59})], get)).rejects.toThrow('Неоднозначный код страны');
    expect(get).not.toHaveBeenCalled();
  });
  it.each(['КУЭНКА', ' Куэнка ', '\u00a0Куэнка', 'Куэнка\t'])('refuses approximate-only name match (%j), even alongside an exact row', async name => {
    const uncertain = row(10, 'EC', name);
    await expect(resolve([quest(ec)], jest.fn().mockResolvedValue(page([uncertain])))).rejects.toThrow('Неоднозначное каноническое имя');
    await expect(resolve([quest(ec)], jest.fn().mockResolvedValue(page([uncertain, row(11, 'EC')])))).rejects.toThrow('Неоднозначное каноническое имя');
    await expect(resolve([quest(ec, {id: 42, city: uncertain})], jest.fn())).rejects.toThrow('Город существующего квеста');
  });
  it('rejects whitespace or folded aliases in a source batch and does not use compatibility equivalence as identity', async () => {
    const get = jest.fn();
    await expect(resolve([quest({...ec, name: '\u00a0Куэнка'})], get)).rejects.toThrow('Неоднозначное имя города');
    await expect(resolve([quest(ec), quest({...ec, name: 'КУЭНКА'})], get)).rejects.toThrow('Неоднозначное имя города в партии');
    const composed = {...ec, name: 'Café'};
    await expect(resolve([quest(composed)], jest.fn().mockResolvedValue(page([row(10, 'EC', 'Cafe\u0301')])))).rejects.toThrow('Неоднозначное каноническое имя');
    expect(get).not.toHaveBeenCalled();
  });
  it('refuses old cached or malformed numeric city identities and mismatched reference codes', async () => {
    for (const bad of [
      {id: 10, name_canonical: 'Куэнка', country_code: 'EC'},
      {...row(10, 'EC'), country_id: '221'},
      {...row(10, 'EC'), country_id: 0},
      {...row(10, 'EC'), country_id: 999},
    ]) {
      await expect(resolve([quest(ec)], jest.fn().mockResolvedValue(page([bad])))).rejects.toThrow('country_id');
      await expect(resolve([quest(ec, {id: 42, city: bad})], jest.fn())).rejects.toThrow('country_id');
    }
    const wrong = row(10, 'EC', 'Куэнка', 87);
    await expect(resolve([quest(ec)], jest.fn().mockResolvedValue(page([wrong])))).rejects.toThrow('Код страны города не совпадает');
    await expect(resolve([quest(ec, {id: 42, city: wrong})], jest.fn())).rejects.toThrow('Код страны города не совпадает');
    await expect(prepareCityIdentities([quest(ec)], jest.fn(), origin, false, undefined)).rejects.toThrow('Справочник стран не подтверждён');
  });
  it('binds exact numeric FK even with identical code and name, never infers it from the code', async () => {
    // Duplicate selected codes are already refused by country preflight. The
    // lower-level reader still must not collapse distinct numeric identities.
    const duplicateCode = new Map(reference).set(301, 'EC');
    const foreign = row(10, 'EC', 'Куэнка', 301);
    await expect(prepareCityIdentities([quest(ec)], jest.fn().mockResolvedValue(page([foreign])), origin, false, duplicateCode)).resolves.toEqual(new Map([[JSON.stringify([221, 'Куэнка']), null]]));
    await expect(prepareCityIdentities([quest(ec, {id: 42, city: foreign})], jest.fn(), origin, false, duplicateCode)).rejects.toThrow('Город существующего квеста');
    const local = {...row(11, 'ec'), legacy_ids: [99]};
    await expect(prepareCityIdentities([quest(ec, {id: 42, city: local}), quest(ec)], jest.fn().mockResolvedValue(page([local, foreign])), origin, false, duplicateCode)).resolves.toEqual(new Map([[JSON.stringify([221, 'Куэнка']), 11]]));
  });
  it('allows an unrelated numeric country with a nullable code only when the reference agrees', async () => {
    const unrelated = {...row(10, 'EC', 'Куэнка', 300), country_code: null};
    const get = jest.fn().mockResolvedValue(page([unrelated, row(11, 'EC')]));
    expect(values(await resolve([quest(ec)], get))).toEqual([11]);
    await expect(resolve([quest(ec)], jest.fn().mockResolvedValue(page([{...row(11, 'EC'), country_code: null}])))).rejects.toThrow('Код страны города не совпадает');
  });
  it('requires an exact write receipt before caching a city id', () => {
    expect(assertCreatedCity({id: 11, name: 'Куэнка', country: 221}, ec)).toBe(11);
    for (const bad of [{id: 11, name: 'Куэнка', country: 87}, {id: 11}, {id: '11', name: 'Куэнка', country: 221}, {id: 11, name: 'Other', country: 221}]) {
      expect(() => assertCreatedCity(bad, ec)).toThrow('Некорректная идентичность');
    }
  });
});

const countryRow = (country_id: number, country_code: string | null) => ({country_id, country_code, title_ru: null});
const countries = [countryRow(221, 'ec'), countryRow(87, 'ES'), countryRow(300, null), countryRow(59, 'GP'), countryRow(61, 'gp')];
const verifyCountries = (rows: unknown, selected = [ec, es]) => {
  const get = jest.fn().mockResolvedValue(rows);
  return { get, result: prepareCountryIdentities(selected.map(city => ({city})), get, false) };
};
describe('migration preflight exact country reference', () => {
  it('reads the full reference once and validates selected IDs and case-insensitive ASCII codes only', async () => {
    const {get, result} = verifyCountries(countries);
    await expect(result).resolves.toEqual(new Map([[221,'EC'],[87,'ES'],[300,null],[59,'GP'],[61,'GP']]));
    expect(get.mock.calls).toEqual([['/api/countries/']]);
  });
  it.each([
    [countries.filter(r => r.country_id !== 221), 'Справочник стран не подтверждает'],
    [[countryRow(221, 'ES'), countryRow(87, 'EC')], 'Справочник стран не подтверждает'],
    [[...countries, countryRow(301, 'EC')], 'Справочник стран не подтверждает'],
    [[...countries, countryRow(221, 'EC')], 'Некорректная строка'],
    [[countryRow(221, null), countryRow(87, 'ES')], 'Справочник стран не подтверждает'],
    [[countryRow(221, ' EC'), countryRow(87, 'ES')], 'Некорректный код'],
    [[countryRow(221, 'ＥＣ'), countryRow(87, 'ES')], 'Некорректный код'],
    [[countryRow(221, 'EC\n'), countryRow(87, 'ES')], 'Некорректный код'],
    [[{country_id: 221, title_ru: 'old DTO'}], 'Некорректная строка'],
    [{results: countries}, 'Некорректный справочник'],
  ])('refuses incomplete or inconsistent country authority (%j)', async (rows, reason) => {
    const {result} = verifyCountries(rows);
    await expect(result).rejects.toThrow(String(reason));
  });
  it('fails closed on ambiguous snapshot GP IDs, dry-run remains offline', async () => {
    const get = jest.fn();
    for (const country of [59, 61]) {
      await expect(prepareCountryIdentities([{city: {...ec, country}}], get, false)).rejects.toThrow('Неоднозначный код страны');
    }
    await expect(prepareCountryIdentities([{city: ec}], get, true)).resolves.toBeUndefined();
    expect(get).not.toHaveBeenCalled();
  });
  it('does not turn a country read failure into permission to use stale IDs', async () => {
    const get = jest.fn().mockRejectedValue(Error('country read failed'));
    await expect(prepareCountryIdentities([{city: ec}], get, false)).rejects.toThrow('country read failed');
  });
});


describe('partial identity capability has no implicit read adapter', () => {
  it('only uses caller-owned callbacks and remains offline in dry-run', async () => {
    const denied = jest.fn().mockRejectedValue(new Error('no reads allowed'));
    await expect(prepareCountryIdentities([{city: ec}], denied, true)).resolves.toBeUndefined();
    await expect(prepareCityIdentities([quest(ec)], denied, origin, true)).resolves.toEqual(new Map([[JSON.stringify([221, 'Куэнка']), null]]));
    expect(denied).not.toHaveBeenCalled();
    await expect(prepareCountryIdentities([{city: ec}], denied, false)).rejects.toThrow('no reads allowed');
    expect(denied.mock.calls).toEqual([['/api/countries/']]);
  });
});
