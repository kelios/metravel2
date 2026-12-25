import { act, renderHook } from '@testing-library/react-native/pure';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { beginAuthPublication } from '@/utils/authTransition';
import { useQuestProgressSync } from '@/hooks/useQuestsApi';
import { ApiError } from '@/api/clientErrors';
import { __resetQuestProgressQueue, flushQuestProgressQueue, enqueueQuestProgress, deleteOrEnqueueQuestProgress, QUEST_PROGRESS_QUEUE_KEY, questProgressUpgradeRequired } from '@/utils/questProgressQueue';

let mockOwner = '101';
const mockFetch = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockRow = (owner: string) => ({ id: Number(owner), user: Number(owner), quest: 1, answers: {}, attempts: {}, hints: {}, skipped: {}, current_index: 0, unlocked_index: 0, show_map: false, completed: false, updated_at: '2026-01-01T00:00:00Z' });
jest.mock('@/stores/authStore', () => ({ useAuthStore: { getState: () => ({ userId: mockOwner, isAuthenticated: true }) } }));
jest.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: true }) }));
jest.mock('@/api/activeQueryClient', () => ({ getActiveQueryClient: () => null }));
jest.mock('@/api/quests', () => ({ fetchQuestProgress: (...args: unknown[]) => mockFetch(...args), withQuestProgress: async (_id: string, task: (row: unknown) => unknown) => task(mockRow(mockOwner)), updateProgress: (...args: unknown[]) => mockUpdate(...args), deleteProgress: (...args: unknown[]) => mockDelete(...args) }));
const upgrade = () => new ApiError(426, 'update', { code: 'quest_client_upgrade_required', minimum_protocol: 2 });
const snapshot = (answer: string) => ({ currentIndex: 1, unlockedIndex: 1, answers: { step: answer }, attempts: {}, hints: {}, showMap: true });
const settle = async () => { await act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); }); };
const advance = async (ms: number) => { await act(() => { jest.advanceTimersByTime(ms); }); await settle(); };
const switchOwner = async (owner: string) => {
  await act(() => { const publication = beginAuthPublication('issuance')!; mockOwner = owner; publication.finish(true); });
  await settle();
};
const stored = async () => JSON.parse(await AsyncStorage.getItem(QUEST_PROGRESS_QUEUE_KEY) ?? '[]');

beforeEach(async () => {
  jest.useFakeTimers();
  mockOwner = '101';
  __resetQuestProgressQueue();
  await AsyncStorage.removeItem(QUEST_PROGRESS_QUEUE_KEY);
  mockFetch.mockReset().mockImplementation(async () => mockRow(mockOwner));
  mockDelete.mockReset().mockResolvedValue(undefined);
  mockUpdate.mockReset().mockImplementation(async (id, payload) => ({ ...mockRow(String(id)), ...payload }));
});
afterEach(() => { __resetQuestProgressQueue(); jest.clearAllTimers(); jest.useRealTimers(); });

it('queues the old A rejection only for A after B has saved the same quest', async () => {
  let rejectA!: (error: unknown) => void;
  mockUpdate.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectA = reject; }));
  const screen = await renderHook(() => useQuestProgressSync('same-quest', true));
  await settle();
  await act(() => screen.result.current.saveProgress(snapshot('A-only')));
  await advance(2000);
  expect(rejectA).toEqual(expect.any(Function));
  await switchOwner('202');
  await act(() => screen.result.current.saveProgress(snapshot('B-only')));
  await act(async () => { rejectA(upgrade()); });
  await settle();
  expect(screen.result.current.progress?.id).toBe(202);
  expect(screen.result.current.progressUpgradeRequired).toBe(false);
  const queue = await stored();
  expect(queue).toEqual(expect.arrayContaining([expect.objectContaining({ ownerId: '101', snapshot: expect.objectContaining({ answers: { step: 'A-only' } }) })]));
  expect(queue.filter((entry: any) => entry.ownerId === '202').every((entry: any) => entry.snapshot.answers.step !== 'A-only')).toBe(true);
  await advance(2000);
  expect(mockUpdate).toHaveBeenLastCalledWith(202, expect.objectContaining({ answers: { step: 'B-only' } }), expect.any(Function));
  expect(screen.result.current.progress?.answers).toEqual({ step: 'B-only' });
  await screen.unmount();
});

it('does not publish an in-flight old A completion after A→B→A and preserves the old A snapshot', async () => {
  let resolveA!: (row: unknown) => void;
  mockUpdate.mockImplementationOnce(() => new Promise(resolve => { resolveA = resolve; }));
  const screen = await renderHook(() => useQuestProgressSync('same-quest', true));
  await settle();
  await act(() => screen.result.current.saveProgress(snapshot('old-A')));
  await advance(2000);
  await switchOwner('202');
  await switchOwner('101');
  await act(() => screen.result.current.saveProgress(snapshot('new-A')));
  await act(async () => { resolveA({ ...mockRow('101'), id: 999, answers: { step: 'old-A' } }); });
  await settle();
  expect(screen.result.current.progress?.id).toBe(101);
  expect(screen.result.current.progress?.answers).toEqual({});
  expect(await stored()).toEqual(expect.arrayContaining([expect.objectContaining({ ownerId: '101', snapshot: expect.objectContaining({ answers: { step: 'old-A' } }) })]));
  await advance(2000);
  expect(mockUpdate).toHaveBeenLastCalledWith(101, expect.objectContaining({ answers: { step: 'new-A' } }), expect.any(Function));
  await screen.unmount();
});

it('exposes an exact progress-read 426 and blocks automatic replay without a bundle failure', async () => {
  mockFetch.mockRejectedValueOnce(upgrade());
  const screen = await renderHook(() => useQuestProgressSync('same-quest', true));
  await settle();
  expect(screen.result.current.progressUpgradeRequired).toBe(true);
  expect(questProgressUpgradeRequired('101')).toBe(true);
  await act(() => screen.result.current.saveProgress(snapshot('must-not-send')));
  await advance(10000);
  await flushQuestProgressQueue();
  expect(mockUpdate).not.toHaveBeenCalled();
  await screen.unmount();
});

it('exposes a progress-write 426, keeps the exact owner queue and does not retry', async () => {
  mockUpdate.mockRejectedValueOnce(upgrade());
  const screen = await renderHook(() => useQuestProgressSync('same-quest', true));
  await settle();
  await act(() => screen.result.current.saveProgress(snapshot('preserve')));
  await advance(2000);
  expect(screen.result.current.progressUpgradeRequired).toBe(true);
  expect(await stored()).toEqual(expect.arrayContaining([expect.objectContaining({ ownerId: '101', snapshot: expect.objectContaining({ answers: { step: 'preserve' } }) })]));
  await advance(30000);
  await flushQuestProgressQueue();
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  await screen.unmount();
});


it('a background queue 426 for another quest wakes only the mounted owner wizard', async () => {
  const screen = await renderHook(() => useQuestProgressSync('current-wizard', true));
  await settle();
  expect(screen.result.current.progressUpgradeRequired).toBe(false);
  await enqueueQuestProgress('background-quest', snapshot('old'), '101');
  mockUpdate.mockRejectedValueOnce(upgrade());
  await act(async () => { await flushQuestProgressQueue(); });
  await settle();
  expect(screen.result.current.progressUpgradeRequired).toBe(true);
  expect(await stored()).toEqual(expect.arrayContaining([expect.objectContaining({ ownerId: '101', questId: 'background-quest' })]));
  await switchOwner('202');
  expect(screen.result.current.progressUpgradeRequired).toBe(false);
  await screen.unmount();
});


it('a typed rejection of another quest deletion also wakes only the mounted owner', async () => {
  const screen = await renderHook(() => useQuestProgressSync('current-wizard', true));
  await settle();
  mockDelete.mockRejectedValueOnce(upgrade());
  await act(async () => { await deleteOrEnqueueQuestProgress('background-reset', 77, '101'); });
  await settle();
  expect(screen.result.current.progressUpgradeRequired).toBe(true);
  await switchOwner('202');
  expect(screen.result.current.progressUpgradeRequired).toBe(false);
  await screen.unmount();
});
