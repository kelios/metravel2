/**
 * #3130 (2а) — имена параметров фильтров как у бэкенда (`filterset_fields =
 * color, category, status`; `categories=1,2`; `search`; `ordering`). Прежние
 * `colors`/`statuses`/`sortBy`/`sortOrder` сервер молча игнорировал.
 */
jest.mock('@/api/client', () => ({
  apiClient: { get: jest.fn(), request: jest.fn(), delete: jest.fn(), patch: jest.fn() },
}));

jest.mock('@/i18n', () => ({ translate: (k: string) => k }));

import { apiClient } from '@/api/client';
import { ApiError } from '@/api/clientErrors';
import { USER_POINTS_IDS_MAX, resolveOrderingParam, userPointsApi } from '@/api/userPoints';

const mockedGet = apiClient.get as jest.Mock;

const lastParams = () => {
  const endpoint: string = mockedGet.mock.calls.at(-1)?.[0] ?? '';
  return new URLSearchParams(endpoint.split('?')[1] ?? '');
};

describe('buildPointsEndpoint (#3130 2а)', () => {
  beforeEach(() => {
    mockedGet.mockReset();
    mockedGet.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
  });

  it('шлёт одиночные color/status, numeric categories, search и ordering', async () => {
    await userPointsApi.getPoints({
      colors: ['red'],
      statuses: ['visited'],
      categoryIds: ['3', '12'],
      search: 'водопад',
      sortBy: 'date',
      sortOrder: 'desc',
      page: 2,
      perPage: 200,
    } as any);
    const params = lastParams();
    expect(params.get('color')).toBe('red');
    expect(params.get('status')).toBe('visited');
    expect(params.get('categories')).toBe('3,12');
    expect(params.get('search')).toBe('водопад');
    expect(params.get('ordering')).toBe('-imported_at');
    expect(params.get('page')).toBe('2');
    expect(params.get('perPage')).toBe('200');
    for (const legacy of ['colors', 'statuses', 'sortBy', 'sortOrder']) {
      expect(params.has(legacy)).toBe(false);
    }
  });

  it('несколько цветов/статусов и нечисловые категории на сервер не уходят (фильтр на клиенте)', async () => {
    await userPointsApi.getPoints({
      colors: ['red', 'blue'],
      statuses: ['visited', 'planning'],
      categoryIds: ['3', 'museum'],
      sortBy: 'distance',
    } as any);
    const params = lastParams();
    expect(params.has('color')).toBe(false);
    expect(params.has('status')).toBe(false);
    expect(params.has('categories')).toBe(false);
    expect(params.has('ordering')).toBe(false);
  });

  it('getAllPins шлёт fields=pins и серверный search/categories без пагинации (#3161)', async () => {
    await userPointsApi.getAllPins({ search: 'озеро', categoryIds: ['7'] });
    const params = lastParams();
    expect(params.get('fields')).toBe('pins');
    expect(params.get('search')).toBe('озеро');
    expect(params.get('categories')).toBe('7');
    expect(params.has('page')).toBe(false);
    expect(params.has('perPage')).toBe(false);
  });

  it('passes the captured guard to the actual dedicated pin GET and rechecks after response', async () => {
    const mockedRequest = apiClient.request as jest.Mock;
    const beforeFetch = jest.fn();
    mockedRequest.mockImplementationOnce(async (_endpoint, options) => {
      options.beforeFetch();
      return { results: [{ id: 1 }] };
    });
    expect(await userPointsApi.getAllPins(undefined, beforeFetch)).toEqual([{ id: 1 }]);
    expect(mockedRequest).toHaveBeenCalledWith(
      expect.stringContaining('fields=pins'), { method: 'GET', beforeFetch, scopedMutation: true }, 30000,
    );
    expect(beforeFetch).toHaveBeenCalledTimes(2);
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it('bulk destructive and edit requests carry the required scoped transport guard', async () => {
    const beforeFetch = jest.fn();
    await userPointsApi.purgePoints(beforeFetch);
    expect(apiClient.delete).toHaveBeenCalledWith('/user-points/purge/', undefined, { beforeFetch, scopedMutation: true });
    const request = jest.mocked(apiClient.request);
    request.mockClear();
    await userPointsApi.updatePoint(42, { color: 'red' }, beforeFetch, '7');
    expect(request).toHaveBeenCalledWith('/user-points/42/', {method: 'PATCH', body: JSON.stringify({color:'red'}), expectedStatus:200, beforeFetch, scopedMutation:true, headers:{'X-MeTravel-Expected-Owner':'7'}});
    await expect(userPointsApi.updatePoint(0, {color:'red'}, beforeFetch, '7')).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
    await userPointsApi.updatePoint(42, {color:'red'});
    expect(apiClient.patch).toHaveBeenCalledWith('/user-points/42/', {color:'red'});
  });

  it('requires both captured scope values, rejects malformed owner, propagates server owner refusal unchanged', async () => {
    const guard = jest.fn();
    const request = jest.mocked(apiClient.request);
    request.mockClear();
    await expect(userPointsApi.updatePoint(42,{color:'red'},guard)).rejects.toMatchObject({name:'AbortError'});
    await expect(userPointsApi.updatePoint(42,{color:'red'},undefined,'7')).rejects.toMatchObject({name:'AbortError'});
    await expect(userPointsApi.deletePoint(42,guard)).rejects.toMatchObject({name:'AbortError'});
    await expect(userPointsApi.deletePoint(42,guard,'07')).rejects.toMatchObject({name:'AbortError'});
    expect(request).not.toHaveBeenCalled();
    const mismatch = new ApiError(409,'Wrong owner',{code:'session_owner_mismatch'});
    request.mockRejectedValueOnce(mismatch).mockRejectedValueOnce(mismatch);
    await expect(userPointsApi.updatePoint(42,{color:'red'},guard,'7')).rejects.toBe(mismatch);
    await expect(userPointsApi.deletePoint(42,guard,'7')).rejects.toBe(mismatch);
    expect(request.mock.calls.every(([,options])=>options?.headers && (options.headers as Record<string,string>)['X-MeTravel-Expected-Owner']==='7')).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('fresh retry GET has exact owner, no-store, exact 200 and refuses malformed details or retired response', async () => {
    let current = true;
    const guard = jest.fn(() => { if (!current) throw new Error('retired'); });
    const request = jest.mocked(apiClient.request);
    const valid = {id:42,latitude:0,longitude:180,color:'red',status:'planned',name:null};
    request.mockClear();
    request.mockResolvedValueOnce(valid as never);
    await expect(userPointsApi.readPointForBulkRetry(42,guard,'7')).resolves.toEqual(valid);
    expect(request).toHaveBeenCalledWith('/user-points/42/',{method:'GET',cache:'no-store',expectedStatus:200,beforeFetch:guard,scopedMutation:true,headers:{'X-MeTravel-Expected-Owner':'7'}});
    const invalid = [{id:42},{...valid,id:99},{...valid,id:'42'},{...valid,latitude:NaN},
      {...valid,latitude:91},{...valid,longitude:181},{...valid,longitude:'0'},
      {...valid,status:''},{...valid,status:'x'.repeat(17)},{...valid,color:' '},{...valid,color:'x'.repeat(17)},
      {...valid,name:17},[valid]];
    for (const row of invalid) {
      request.mockResolvedValueOnce(row as never);
      await expect(userPointsApi.readPointForBulkRetry(42,guard,'7')).rejects.toThrow('Unconfirmed point detail');
    }
    const withoutName = {...valid,name:undefined,status:'custom-status'};
    request.mockResolvedValueOnce(withoutName as never);
    await expect(userPointsApi.readPointForBulkRetry(42,guard,'7')).resolves.toEqual(withoutName);
    request.mockImplementationOnce(async()=>{current=false;return valid as never;});
    await expect(userPointsApi.readPointForBulkRetry(42,guard,'7')).rejects.toThrow('retired');
    expect(request).toHaveBeenCalledTimes(invalid.length+3);
  });

  it('scoped selected delete requires the exact authoritative 204, does not alter ordinary delete', async () => {
    const beforeFetch = jest.fn();
    const request = jest.mocked(apiClient.request);
    request.mockClear();
    await userPointsApi.deletePoint(42, beforeFetch, '7');
    expect(request).toHaveBeenCalledWith('/user-points/42/', { method: 'DELETE', expectedStatus: 204, beforeFetch, scopedMutation: true, headers: {'X-MeTravel-Expected-Owner':'7'} });
    await expect(userPointsApi.deletePoint(0, beforeFetch, '7')).rejects.toThrow();
    await expect(userPointsApi.deletePoint(1.5, beforeFetch, '7')).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
    await userPointsApi.deletePoint(42);
    expect(apiClient.delete).toHaveBeenCalledWith('/user-points/42/');
  });

  it('scopes detail GET transport and rejects retired response before returning data', async () => {
    let current = true;
    const beforeFetch = jest.fn(() => { if (!current) throw new Error('retired'); });
    jest.mocked(apiClient.request).mockImplementationOnce(async (_endpoint, options) => {
      options?.beforeFetch?.();
      current = false;
      return [{id:1}] as never;
    });
    await expect(userPointsApi.getPointsByIds([1],beforeFetch)).rejects.toThrow('retired');
    expect(apiClient.request).toHaveBeenLastCalledWith(expect.stringContaining('ids=1'), {method:'GET',beforeFetch,scopedMutation:true}, 30000);
  });

  it('getPointsByIds шлёт ids через запятую, без дублей, пачками по USER_POINTS_IDS_MAX (#3172)', async () => {
    mockedGet.mockResolvedValue([{ id: 1 }]);
    await userPointsApi.getPointsByIds([3, 1, 3, 0, Number.NaN]);
    expect(lastParams().get('ids')).toBe('3,1');
    expect(mockedGet).toHaveBeenCalledTimes(1);

    mockedGet.mockClear();
    const many = Array.from({ length: USER_POINTS_IDS_MAX + 5 }, (_, i) => i + 1);
    const items = await userPointsApi.getPointsByIds(many);
    expect(mockedGet).toHaveBeenCalledTimes(2);
    expect(items).toHaveLength(2);
  });
});

describe('resolveOrderingParam', () => {
  it.each([
    ['name', 'asc', 'name'],
    ['name', 'desc', '-name'],
    ['date', undefined, 'imported_at'],
    ['rating', 'desc', '-rating'],
    ['distance', 'asc', null],
    [undefined, 'asc', null],
  ])('%s/%s → %s', (sortBy, sortOrder, expected) => {
    expect(resolveOrderingParam(sortBy as any, sortOrder as any)).toBe(expected);
  });
});
