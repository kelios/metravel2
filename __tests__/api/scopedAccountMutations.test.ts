import { apiClient } from '@/api/client';
import { markTravelAsFavorite, unmarkTravelAsFavorite } from '@/api/travelsFavorites';
import { blockUser, unblockUser } from '@/api/userSafety';

jest.mock('@/api/client', () => ({
  apiClient: { request: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

describe('session-bound account writes', () => {
  beforeEach(() => jest.clearAllMocks());
  it('routes all guarded writes through no-refresh/no-retry transport, preserving guards', async () => {
    const beforeFetch = jest.fn();
    const request = apiClient.request as jest.Mock;
    request.mockRejectedValue(Object.assign(new Error('Unauthorized'), { status: 401 }));
    for (const [run, endpoint, method] of [
      [() => markTravelAsFavorite(10, beforeFetch), '/travels/10/mark-as-favorite/', 'PATCH'],
      [() => unmarkTravelAsFavorite(10, beforeFetch), '/travels/10/unmark-as-favorite/', 'PATCH'],
      [() => blockUser(20, beforeFetch), '/user/20/block/', 'POST'],
      [() => unblockUser(20, beforeFetch), '/user/20/block/', 'DELETE'],
    ] as const) {
      await expect(run()).rejects.toMatchObject({ status: 401 });
      expect(request).toHaveBeenLastCalledWith(endpoint, { method, beforeFetch, scopedMutation: true });
    }
    expect(apiClient.post).not.toHaveBeenCalled();
    expect(apiClient.patch).not.toHaveBeenCalled();
    expect(apiClient.delete).not.toHaveBeenCalled();
  });

  it('passes captured expected owner on signed favorite add/remove and refuses missing guard', async () => {
    const guard = jest.fn();
    jest.mocked(apiClient.request).mockRejectedValue(Object.assign(new Error('Account changed'), {status:409}));
    await expect(markTravelAsFavorite(10, guard, '104')).rejects.toMatchObject({status:409});
    expect(apiClient.request).toHaveBeenLastCalledWith('/travels/10/mark-as-favorite/', {
      method:'PATCH', beforeFetch:guard, scopedMutation:true, expectedStatus:200, headers:{'X-MeTravel-Expected-Owner':'104'},
    });
    await expect(unmarkTravelAsFavorite(10, guard, '104')).rejects.toMatchObject({status:409});
    expect(apiClient.request).toHaveBeenLastCalledWith('/travels/10/unmark-as-favorite/', {
      method:'PATCH', beforeFetch:guard, scopedMutation:true, expectedStatus:200, headers:{'X-MeTravel-Expected-Owner':'104'},
    });
    await expect(markTravelAsFavorite(10, undefined, '104')).rejects.toMatchObject({name:'AbortError'});
    expect(apiClient.request).toHaveBeenCalledTimes(2);
    expect(apiClient.patch).not.toHaveBeenCalled();
  });
});
