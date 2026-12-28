import { apiClient } from '@/api/client';
import { listTravelRouteFiles, uploadTravelRouteFile } from '@/api/travelRoutes';

jest.mock('@/api/client', () => ({ apiClient: { get: jest.fn(), uploadFormDataWithProgress: jest.fn() } }));

const receipt = { id: 8, original_name: 'day.gpx', ext: 'gpx' };
const scope = {
  signal: new AbortController().signal, expectedOwner: '17',
  assertCurrent: jest.fn(), beforeDispatch: jest.fn(), onProgress: jest.fn(),
};

it('sends one scoped multipart with progress and no automatic retries', async () => {
  const file = new File(['<gpx/>'], 'day.gpx');
  jest.mocked(apiClient.uploadFormDataWithProgress).mockResolvedValueOnce(receipt);
  await expect(uploadTravelRouteFile(133, file, scope)).resolves.toMatchObject(receipt);
  expect(apiClient.uploadFormDataWithProgress).toHaveBeenCalledWith(
    '/travels/133/routes/', expect.any(FormData), scope.onProgress, 'POST', 30000,
    { signal: scope.signal, expectedOwner: '17', assertCurrent: scope.assertCurrent,
      beforeDispatch: scope.beforeDispatch, retryAuth: false, retryTransient: false },
  );
  expect(jest.mocked(apiClient.uploadFormDataWithProgress).mock.calls[0][1].get('file')).toBe(file);
});

it.each([{ id: true }, { id: 1 }, { id: 'NaN', original_name: 'day.gpx' }])(
  'treats a malformed receipt as uncertain and refuses a partial inventory', async bad => {
    jest.mocked(apiClient.uploadFormDataWithProgress).mockResolvedValueOnce(bad);
    await expect(uploadTravelRouteFile(133, new File(['data'], 'day.gpx'), scope)).resolves.toBeNull();
    jest.mocked(apiClient.get).mockResolvedValueOnce([receipt, bad]);
    await expect(listTravelRouteFiles(133, { requireInventory: true })).rejects.toThrow();
  });

it('keeps paginated reading compatible without using a page as full inventory', async () => {
  jest.mocked(apiClient.get).mockResolvedValue({ results: [receipt] });
  await expect(listTravelRouteFiles(133, { requireInventory: true })).rejects.toThrow();
  await expect(listTravelRouteFiles(133)).resolves.toMatchObject([receipt]);
  jest.mocked(apiClient.get).mockResolvedValueOnce([]);
  await expect(listTravelRouteFiles(133, { requireInventory: true })).resolves.toEqual([]);
});
