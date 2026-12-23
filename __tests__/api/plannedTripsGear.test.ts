// #1839 — клиент чеклиста снаряжения поверх контракта бэкенда #1837
// (`/api/trips/planned/{id}/gear/`, статусы buy|owned|packed).
import {
  addTripGearItem,
  applyTripGearTemplate,
  deleteTripGearItem,
  editTripGearItem,
  fetchTripGear,
  mapGearItem,
  updateTripGearItem,
} from '@/api/plannedTripsGear';
import { ApiError } from '@/api/clientErrors';

jest.mock('@/api/client', () => ({
  apiClient: {
    request: jest.fn(),
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
  ApiError: class ApiError extends Error {},
}));

const { apiClient } = jest.requireMock('@/api/client') as {
  apiClient: { request: jest.Mock; get: jest.Mock; post: jest.Mock; patch: jest.Mock; delete: jest.Mock };
};

const serverItem = {
  id: 12,
  title: 'Треккинговые ботинки',
  category: 'footwear',
  status: 'owned',
  sort_order: 3,
  created_at: '2026-09-06T10:00:00Z',
  updated_at: '2026-09-06T10:00:00Z',
};

beforeEach(() => {
  jest.resetAllMocks();
});

describe('чтение чеклиста', () => {
  it('читает приватный список поездки и переводит его в доменную форму', async () => {
    apiClient.get.mockResolvedValue([serverItem]);

    await expect(fetchTripGear(8001)).resolves.toEqual([
      { id: 12, title: 'Треккинговые ботинки', category: 'footwear', status: 'owned', sortOrder: 3 },
    ]);
    expect(apiClient.get).toHaveBeenCalledWith('/trips/planned/8001/gear/');
  });

  it('не теряет вещь из-за незнакомых status и category', () => {
    expect(mapGearItem({ id: 4, title: ' Аптечка ', category: 'unknown', status: 'lost' })).toEqual({
      id: 4,
      title: 'Аптечка',
      category: 'other',
      status: 'buy',
      sortOrder: 0,
    });
  });
});

describe('запись в чеклист', () => {
  it('добавляет вещь очищенным названием и своей категорией', async () => {
    apiClient.post.mockResolvedValue(serverItem);

    await addTripGearItem({ tripId: 8001, title: '  Дождевик  ', category: 'clothing' });

    expect(apiClient.post).toHaveBeenCalledWith('/trips/planned/8001/gear/', {
      title: 'Дождевик',
      category: 'clothing',
    });
  });

  it('просит шаблон хайкинга ровно одним полем: лишнее бэк отклоняет', async () => {
    apiClient.post.mockResolvedValue([serverItem]);

    await expect(applyTripGearTemplate(8001)).resolves.toHaveLength(1);
    expect(apiClient.post).toHaveBeenCalledWith('/trips/planned/8001/gear/', { template: 'hiking' });
  });

  it('шлёт новый статус PATCH-ом по адресу вещи', async () => {
    apiClient.patch.mockResolvedValue({ ...serverItem, status: 'packed' });

    await expect(updateTripGearItem({ tripId: 8001, itemId: 12, status: 'packed' })).resolves
      .toMatchObject({ status: 'packed' });
    expect(apiClient.patch).toHaveBeenCalledWith('/trips/planned/8001/gear/12/', { status: 'packed' });
  });

  it('удаляет вещь по её адресу', async () => {
    apiClient.delete.mockResolvedValue(null);

    await expect(deleteTripGearItem({ tripId: 8001, itemId: 12 })).resolves.toEqual({ id: 12 });
    expect(apiClient.delete).toHaveBeenCalledWith('/trips/planned/8001/gear/12/');
  });
});


test('#4704 sends only title/category; preserves packed status and denies stale scope', async () => {
  let current = true
  const scope = { owner: '1', isCurrent: () => current, beforeFetch: () => { if (!current) throw new Error('stale') } }
  apiClient.patch.mockResolvedValue({ ...serverItem, title: 'Helmet', category: 'other', status: 'packed' })
  const input = { tripId: 8001, itemId: 12, title: 'Helmet', category: 'other' as const, scope }
  await expect(editTripGearItem(input)).resolves.toMatchObject({ id: 12, title: 'Helmet', category: 'other', status: 'packed' })
  expect(apiClient.patch).toHaveBeenCalledWith('/trips/planned/8001/gear/12/', { title: 'Helmet', category: 'other' }, undefined, { scopedMutation: true, beforeFetch: scope.beforeFetch })
  current = false
  await expect(editTripGearItem(input)).rejects.toThrow('stale')
  expect(apiClient.patch).toHaveBeenCalledTimes(1)
})


it('binds every scoped gear method to the captured expected owner, exact request body and no unscoped fallback', async () => {
  const scope = { owner: '104', cacheKey: 'session-A', isCurrent: () => true, beforeFetch: jest.fn() }
  const signal = new AbortController().signal
  apiClient.request.mockImplementation(async (_endpoint: string, options: { method: string; beforeFetch: () => void; body?: string }) => {
    options.beforeFetch()
    return options.method === 'GET' || options.body === JSON.stringify({ template: 'hiking' })
      ? [serverItem] : options.method === 'DELETE' ? null : serverItem
  })
  await expect(fetchTripGear(8001, scope, signal)).resolves.toHaveLength(1)
  await addTripGearItem({ tripId: 8001, title: '  Helmet  ', category: 'other', scope })
  await expect(applyTripGearTemplate(8001, scope)).resolves.toHaveLength(1)
  await updateTripGearItem({ tripId: 8001, itemId: 12, status: 'packed', scope })
  await editTripGearItem({ tripId: 8001, itemId: 12, title: 'Helmet', category: 'other', scope })
  await expect(deleteTripGearItem({ tripId: 8001, itemId: 12, scope })).resolves.toEqual({ id: 12 })
  const collection = '/trips/planned/8001/gear/'
  const detail = '/trips/planned/8001/gear/12/'
  const expected = [
    [collection, 'GET', undefined],
    [collection, 'POST', JSON.stringify({ title: 'Helmet', category: 'other' })],
    [collection, 'POST', JSON.stringify({ template: 'hiking' })],
    [detail, 'PATCH', JSON.stringify({ status: 'packed' })],
    [detail, 'PATCH', JSON.stringify({ title: 'Helmet', category: 'other' })],
    [detail, 'DELETE', undefined],
  ]
  expect(apiClient.request).toHaveBeenCalledTimes(expected.length)
  expected.forEach(([endpoint, method, body], index) => {
    expect(apiClient.request).toHaveBeenNthCalledWith(index + 1, endpoint, {
      method, body, signal: index === 0 ? signal : undefined,
      headers: { 'X-MeTravel-Expected-Owner': '104' }, scopedMutation: true,
      beforeFetch: expect.any(Function),
    })
  })
  expect(scope.beforeFetch).toHaveBeenCalledTimes(20) // 3 per request plus edit's validation boundaries
  for (const legacy of [apiClient.get, apiClient.post, apiClient.patch, apiClient.delete]) expect(legacy).not.toHaveBeenCalled()
})

it('rejects a stale captured owner before dispatch and rejects a body settling after scope retirement without retry', async () => {
  let current = true
  const scope = { owner: '104', cacheKey: 'session-A', isCurrent: () => current,
    beforeFetch: () => { if (!current) throw Object.assign(new Error('retired gear session'), { name: 'AbortError' }) } }
  let finish!: (rows: typeof serverItem[]) => void
  apiClient.request.mockImplementationOnce(async (_endpoint: string, options: { beforeFetch: () => void }) => {
    options.beforeFetch() // the dispatch boundary of the actual guarded options
    return new Promise<typeof serverItem[]>(resolve => { finish = resolve })
  })
  const pending = fetchTripGear(8001, scope)
  expect(apiClient.request).toHaveBeenCalledTimes(1)
  current = false
  finish([serverItem])
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  await expect(addTripGearItem({ tripId: 8001, title: 'Helmet', category: 'other', scope })).rejects.toMatchObject({ name: 'AbortError' })
  expect(apiClient.request).toHaveBeenCalledTimes(1)
  for (const legacy of [apiClient.get, apiClient.post, apiClient.patch, apiClient.delete]) expect(legacy).not.toHaveBeenCalled()
})


it.each([401, 403, 409])('retires current gear access on definitive scoped HTTP %s, no replay', async status => {
  const retireAccess = jest.fn()
  const scope = { owner: '104', cacheKey: 'session-A', isCurrent: () => true, beforeFetch: jest.fn(), retireAccess }
  const denial = new ApiError(status, 'Synthetic denied')
  apiClient.request.mockRejectedValueOnce(denial)
  await expect(fetchTripGear(8001, scope)).rejects.toBe(denial)
  expect(retireAccess).toHaveBeenCalledTimes(1)
  expect(apiClient.request).toHaveBeenCalledTimes(1)
  expect(apiClient.get).not.toHaveBeenCalled()
})
