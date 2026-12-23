// Travel mutation operations extracted from travelsApi.ts (task A2).
import { apiClient } from '@/api/client';
import { expectedOwnerHeaders, type ExpectedOwnerScope } from '@/api/expectedOwnerRequest';

/** Destructive command must carry the session guard AND expected owner captured
 * before confirmation. Server compares actual authenticated principal atomically. */
export const deleteTravel = async (travelId: string | number, scope: ExpectedOwnerScope): Promise<null> => {
    scope.beforeFetch();
    const response = await apiClient.request<null>(`/travels/${travelId}/`, {
        method: 'DELETE', headers: expectedOwnerHeaders(scope.owner), beforeFetch: scope.beforeFetch, scopedMutation: true,
    });
    scope.beforeFetch();
    return response;
};
