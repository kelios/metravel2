import { useEffect } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { TravelFormData } from '@/types/types';
import { Platform } from 'react-native';

import { useDraftRecovery } from '@/hooks/useDraftRecovery';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
      clear: jest.fn(async () => {
        store.clear();
      }),
    },
  };
});

const AsyncStorage = require('@react-native-async-storage/async-storage').default as {
  getItem: jest.Mock;
  setItem: jest.Mock;
  removeItem: jest.Mock;
  clear: jest.Mock;
};

describe('useDraftRecovery', () => {
  const travelId = '443';
  const ownerId = '7';
  const draftKey = `metravel_travel_draft_u${ownerId}_${travelId}`;
  const originalPlatform = Platform.OS;

  const setPlatformOs = (os: string) => {
    Object.defineProperty(Platform, 'OS', {
      value: os,
      configurable: true,
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    setPlatformOs('ios');
    localStorage.clear();
    void AsyncStorage.clear();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  afterAll(() => {
    setPlatformOs(originalPlatform);
  });

  it('changes the lifetime of pending and durable snapshots without changing their edit date', async () => {
    const { result } = await renderHook(() => useDraftRecovery({ ownerId, travelId, isNew: false }));
    const time = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(time);
    await act(() => result.current.saveDraft({ name: 'first' } as TravelFormData));
    clock.mockReturnValue(time + 500);
    await act(() => result.current.changeRetention(7));
    expect(JSON.parse(await AsyncStorage.getItem(draftKey))).toEqual({ data: { name: 'first' }, timestamp: time, retentionDays: 7 });
    clock.mockReturnValue(time + 1000);
    await act(() => result.current.changeRetention(1));
    expect(JSON.parse(await AsyncStorage.getItem(draftKey))).toEqual({ data: { name: 'first' }, timestamp: time, retentionDays: 1 });
  });

  it.each([undefined, 7, 999])('checks expiry again at the boundary for retention %s', async (retentionDays) => {
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const timestamp = now - (retentionDays === 7 ? 7 : 1) * 86400000 + 1;
    await AsyncStorage.setItem(draftKey, JSON.stringify({ data: { name: 'text' }, timestamp, retentionDays }));
    const { result } = await renderHook(() => useDraftRecovery({ ownerId, travelId, isNew: false }));
    await waitFor(() => expect(result.current.hasPendingDraft).toBe(true));
    clock.mockReturnValue(now + 1);
    await act(async () => { expect(await result.current.recoverDraft()).toBeNull(); });
    expect(await AsyncStorage.getItem(draftKey)).toBeNull();
    expect(result.current.hasPendingDraft).toBe(false);
  });

  it('discards only the offered bytes and preserves subsequent queued edits', async () => {
    await AsyncStorage.setItem(draftKey, JSON.stringify({ data: { name: 'old' }, timestamp: Date.now() }));
    const { result } = await renderHook(() => useDraftRecovery({ ownerId, travelId, isNew: false }));
    await waitFor(() => expect(result.current.hasPendingDraft).toBe(true));
    const replacement = JSON.stringify({ data: { name: 'newer' }, timestamp: Date.now() });
    await AsyncStorage.setItem(draftKey, replacement);
    await act(() => result.current.saveDraft({ name: 'latest' } as TravelFormData));
    await act(() => result.current.dismissDraft());
    expect(await AsyncStorage.getItem(draftKey)).toBe(replacement);
    await act(async () => { await result.current.flushDraft(); });
    expect(JSON.parse(await AsyncStorage.getItem(draftKey)).data.name).toBe('latest');
  });

  it('keeps delete failure visible on web and allows retry', async () => {
    setPlatformOs('web');
    localStorage.setItem(draftKey, JSON.stringify({ data: { name: 'old' }, timestamp: Date.now() }));
    const { result } = await renderHook(() => useDraftRecovery({ ownerId, travelId, isNew: false }));
    await waitFor(() => expect(result.current.hasPendingDraft).toBe(true));
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementationOnce(() => { throw new Error('denied'); });
    await act(() => result.current.dismissDraft());
    expect(result.current.hasPendingDraft).toBe(true);
    expect(result.current.recoveryFailed).toBe(true);
    await act(() => result.current.dismissDraft());
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  it('retains a recovered snapshot for a week without resetting the original edit date', async () => {
    const time = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(time);
    const timestamp = time - 60000;
    await AsyncStorage.setItem(draftKey, JSON.stringify({ data: { name: 'recovered' }, timestamp }));
    const mount = () => renderHook(() => useDraftRecovery({ ownerId, travelId, isNew: false }));
    const first = await mount();
    await waitFor(() => expect(first.result.current.hasPendingDraft).toBe(true));
    await act(async () => {
      const restored = await first.result.current.recoverDraft();
      expect(restored?.name).toBe('recovered');
      first.result.current.saveDraft({ ...restored, publication_status: 'draft' } as TravelFormData);
    });
    await act(() => first.result.current.changeRetention(7));
    await first.unmount();
    clock.mockReturnValue(time + 2 * 86400000);
    const second = await mount();
    await waitFor(() => expect(second.result.current.hasPendingDraft).toBe(true));
    expect(second.result.current.draftTimestamp).toBe(timestamp);
    expect(second.result.current.retentionDays).toBe(7);
    await act(async () => { await second.result.current.recoverDraft(); });
    await act(() => second.result.current.changeRetention(1));
    expect(await AsyncStorage.getItem(draftKey)).toBeNull();
    await act(() => second.result.current.changeRetention(7));
    expect(await AsyncStorage.getItem(draftKey)).toBeNull();
  });

  it('invalidates old operations even after an A to B to A transition', async () => {
    await AsyncStorage.setItem(draftKey, JSON.stringify({ data: { name: 'old' }, timestamp: Date.now() }));
    const { result, rerender } = await renderHook((id: string) => useDraftRecovery({ ownerId: id, travelId, isNew: false }), { initialProps: ownerId });
    await waitFor(() => expect(result.current.hasPendingDraft).toBe(true));
    const first = result.current;
    await rerender('99');
    await rerender(ownerId);
    expect(first.isCurrent()).toBe(false);
    await act(() => first.dismissDraft());
    expect(await AsyncStorage.getItem(draftKey)).not.toBeNull();
    await act(() => first.changeRetention(7));
    expect(result.current.retentionDays).toBe(1);
  });
});

it('keeps the edit date and chosen duration across a temporary auth barrier for the same dirty editor', async () => {
  const data = { name: 'unsaved text', id: '45' } as TravelFormData;
  const options = { ownerId: '23', travelId: '45', isNew: false, currentData: data };
  const key = 'metravel_travel_draft_u23_45';
  const time = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(time);
  const screen = await renderHook((enabled: boolean) => {
    const draft = useDraftRecovery({ ...options, enabled });
    // The dirty, interacted, unsaved controller runs this effect when the callback changes.
    const { saveDraft } = draft;
    useEffect(() => { saveDraft(data); }, [saveDraft]);
    return draft;
  }, { initialProps: true });
  await act(() => screen.result.current.changeRetention(7));
  const read = async () => JSON.parse(Platform.OS === 'web' ? localStorage.getItem(key)! : await AsyncStorage.getItem(key));
  expect(await read()).toMatchObject({ timestamp: time, retentionDays: 7 });
  await screen.rerender(false);
  clock.mockReturnValue(time + 60000);
  await screen.rerender(true);
  await act(async () => { await screen.result.current.flushDraft(); });
  expect(await read()).toMatchObject({ timestamp: time, retentionDays: 7 });
  clock.mockRestore();
});
