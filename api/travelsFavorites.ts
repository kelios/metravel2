import { apiClient } from '@/api/client';
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest';

// Legacy calls remain unchanged. An explicit captured guard must use the
// scoped transport (no refresh, retry, or fallback to another credential).
const updateFavorite = (endpoint: string, beforeFetch?: () => void, expectedOwner?: string): Promise<unknown> => {
    if (expectedOwner && !beforeFetch) throw Object.assign(new Error('Missing favorite owner guard'), { name: 'AbortError' });
    if (!beforeFetch) return apiClient.patch<unknown>(endpoint);
    beforeFetch();
    return apiClient.request<unknown>(endpoint, {
        method: 'PATCH', beforeFetch, scopedMutation: true,
        ...(expectedOwner ? { headers: expectedOwnerHeaders(expectedOwner), expectedStatus: 200 } : {}),
    });
};

export const markTravelAsFavorite = async (travelId: string | number, beforeFetch?: () => void, expectedOwner?: string): Promise<unknown> =>
    updateFavorite(`/travels/${travelId}/mark-as-favorite/`, beforeFetch, expectedOwner);

export const unmarkTravelAsFavorite = async (travelId: string | number, beforeFetch?: () => void, expectedOwner?: string): Promise<unknown> =>
    updateFavorite(`/travels/${travelId}/unmark-as-favorite/`, beforeFetch, expectedOwner);
