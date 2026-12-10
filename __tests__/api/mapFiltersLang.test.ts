import { fetchFiltersMap } from '@/api/map/filters';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { GET_FILTER_FOR_MAP } from '@/api/map/transport';

jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }));

const mockedFetch = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;

// #3864: словарь карты запрашивается на языке интерфейса; без языка — прежний URL.
describe('fetchFiltersMap lang', () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    mockedFetch.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify({ categories: [], radius: [] }),
    } as unknown as Response);
  });

  it('adds the explicit locale to the dictionary request', async () => {
    await fetchFiltersMap({ lang: 'pl' });
    expect(mockedFetch.mock.calls[0][0]).toBe(`${GET_FILTER_FOR_MAP}?lang=pl`);
  });

  it('keeps the legacy URL without a locale', async () => {
    await fetchFiltersMap();
    expect(mockedFetch.mock.calls[0][0]).toBe(GET_FILTER_FOR_MAP);
  });
});
