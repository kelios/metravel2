import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useFavoriteCollections } from '@/hooks/useFavoriteCollections';
import type { FavoriteCollections } from '@/utils/localFavoriteCollections';

let mockMark = 0;
const mockListeners = new Set<() => void>();
const mockAuth = { isAuthenticated: true, userId: 'A' };
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => 1,
  useAuthStore: Object.assign((select: (state: typeof mockAuth) => unknown) => select(mockAuth), { getState: () => mockAuth }) }));
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockMark,
  subscribeSessionWriteMark: (listener: () => void) => { mockListeners.add(listener); return () => { mockListeners.delete(listener); }; } }));
const mockRead = jest.fn(); const mockUpdate = jest.fn();
jest.mock('@/utils/localFavoriteCollections', () => ({ EMPTY_FAVORITE_COLLECTIONS: { nextId: 1, groups: [] }, favoriteCollectionsStorageKey: (owner: string) => owner,
  readFavoriteCollections: (...args: unknown[]) => mockRead(...args), updateFavoriteCollections: (...args: unknown[]) => mockUpdate(...args) }));
const data = (name: string): FavoriteCollections => ({ nextId: 2, groups: [{ id: 1, name, members: [] }] });

beforeEach(() => { mockMark = 0; mockRead.mockReset(); mockUpdate.mockReset(); });

test('#4486 a mark-only session rotation hides stale collections and denies obsolete controls', async () => {
  mockRead.mockResolvedValueOnce(data('Old')).mockResolvedValueOnce(data('New'));
  const { result } = await renderHook(() => useFavoriteCollections('A'));
  await waitFor(() => expect(result.current.collections[0]?.name).toBe('Old'));
  const staleEdit = result.current.edit;
  await act(() => { mockMark++; mockListeners.forEach(listener => listener()); });
  await act(async () => { expect(await staleEdit({ kind: 'create', name: 'Stale' })).toBe(false); });
  expect(mockUpdate).not.toHaveBeenCalled();
  await waitFor(() => expect(result.current.collections[0]?.name).toBe('New'));
});

test('#4486 late same-owner hydration does not overwrite a newer accepted collection edit', async () => {
  let finishOldRead: (value: FavoriteCollections) => void = () => undefined;
  mockRead.mockResolvedValueOnce(data('Old')).mockReturnValueOnce(new Promise<FavoriteCollections>(resolve => { finishOldRead = resolve; })).mockResolvedValue(data('Accepted'));
  mockUpdate.mockResolvedValue(data('Accepted'));
  const { result } = await renderHook(() => useFavoriteCollections('A'));
  await waitFor(() => expect(result.current.collections[0]?.name).toBe('Old'));
  await act(() => result.current.retry());
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(2));
  await act(async () => { expect(await result.current.edit({ kind: 'create', name: 'Accepted' })).toBe(true); });
  await act(async () => { finishOldRead(data('Old')); });
  await waitFor(() => expect(result.current.collections[0]?.name).toBe('Accepted'));
});
