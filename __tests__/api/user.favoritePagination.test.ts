import { apiClient } from '@/api/client';
import { fetchUserFavoriteTravels } from '@/api/user';

jest.mock('@/api/client', () => ({ apiClient: { request: jest.fn() } }));
jest.mock('@/api/achievements', () => ({ mapRank: jest.fn() }));

const request = jest.mocked(apiClient.request);
const row = (id: number) => ({ id, name: `Fixture ${id}` });
let controller: AbortController;
let assertOwner: jest.Mock;
const read = () => fetchUserFavoriteTravels(7, assertOwner, controller.signal);
beforeEach(() => {
  request.mockReset();
  controller = new AbortController();
  assertOwner = jest.fn();
});
it('collects every page from the same authorized endpoint without following server URLs', async () => {
  request.mockResolvedValueOnce({ results: Array.from({ length: 100 }, (_, i) => row(i + 1)), count: 101, next: 'https://fixture.invalid/api/user/7/favorite-travels/?page=2' });
  request.mockResolvedValueOnce({ results: [row(101)], count: 101, next: null });
  const result = await read();
  expect(result).toHaveLength(101);
  expect(result.at(-1)?.id).toBe(101);
  expect(request.mock.calls.map(call => call[0])).toEqual(['/user/7/favorite-travels/?perPage=100&page=1', '/user/7/favorite-travels/?perPage=100&page=2']);
  for (const [, options] of request.mock.calls) expect(options).toMatchObject({ method: 'GET', signal: controller.signal, beforeFetch: expect.any(Function) });
});
it('rejects a repeated incomplete page rather than pretending the search corpus is complete', async () => {
  request.mockResolvedValue({ results: [row(1)], count: 2, next: 'next' });
  await expect(read()).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(2);
});
it('retains the legacy unpaginated array response', async () => {
  request.mockResolvedValue([row(1), row(2)]);
  expect(await read()).toEqual([row(1), row(2)]);
});
it.each([null, {}, { results: [] }, { count: 0, results: [] }, { count: 1, results: [], next: null },
  { count: 1, results: [row(1)], next: 'next' }, { count: 2, results: [row(1), row(1)], next: null },
  { count: 1, results: [{ id: 0 }], next: null }])('fails closed on malformed envelope or IDs (%#)', async payload => {
  request.mockResolvedValue(payload);
  await expect(read()).rejects.toThrow();
});
it('does not dispatch page 2 after owner changes while first page is pending', async () => {
  let finish!: (value: unknown) => void;
  request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = read();
  assertOwner.mockImplementation(() => { throw Object.assign(new Error('owner changed'), { name: 'AbortError' }); });
  finish({ count: 2, results: [row(1)], next: 'next' });
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(request).toHaveBeenCalledTimes(1);
});
it('checks session at actual transport dispatch even after awaited setup', async () => {
  let resume!: () => void;
  const wire = jest.fn();
  request.mockImplementationOnce(async (_path, options) => {
    await new Promise<void>(resolve => { resume = resolve; });
    await options?.beforeFetch?.();
    wire();
    return [] as never;
  });
  const pending = read();
  assertOwner.mockImplementation(() => { throw Object.assign(new Error('owner changed'), { name: 'AbortError' }); });
  resume();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(wire).not.toHaveBeenCalled();
});
it('rejects after cancellation rather than merging a late response', async () => {
  let finish!: (value: unknown) => void;
  request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = read();
  controller.abort();
  finish([row(1)]);
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});
