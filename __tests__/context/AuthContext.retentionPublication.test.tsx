import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { AuthProvider } from '@/context/AuthContext';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';
import { rememberQuestFinish, readQuestFinishRecord } from '@/utils/questReturnVisit';
import { cancelNativeQuestReminders, cancelNativeQuestReturnReminder } from '@/services/nativeLogoutPush';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-native-async-storage/async-storage');
jest.mock('@/services/nativeLogoutPush', () => ({
    unregisterNativePushBeforeLogout: jest.fn(async () => undefined),
    cancelNativeQuestReminders: jest.fn(async () => undefined),
    cancelNativeQuestReturnReminder: jest.fn(async () => undefined),
}));

beforeEach(async () => {
    resetAuthStoreForTests();
    jest.clearAllMocks();
    await AsyncStorage.clear();
    useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '1' });
    await rememberQuestFinish({ ownerId: 'user:1', questId: 'fixture-a', finishedAt: 123 });
    await rememberQuestFinish({ ownerId: 'guest', questId: 'fixture-guest', finishedAt: 123 });
});

it.each(['2', null])('preserves A on a temporary mask and retires only on settled %s', async nextOwner => {
    const screen = await render(<AuthProvider>{null}</AuthProvider>);
    let lease!: NonNullable<ReturnType<typeof beginAuthPublication>>;
    await act(async () => { lease = beginAuthPublication()!; });
    expect(useAuthStore.getState().userId).toBeNull();
    expect(cancelNativeQuestReminders).not.toHaveBeenCalled();
    expect(cancelNativeQuestReturnReminder).not.toHaveBeenCalled();
    await act(async () => { lease.finish(true); });
    expect(useAuthStore.getState().userId).toBe('1');
    expect((await readQuestFinishRecord('user:1'))?.questId).toBe('fixture-a');
    expect((await readQuestFinishRecord('guest'))?.questId).toBe('fixture-guest');
    expect(cancelNativeQuestReturnReminder).not.toHaveBeenCalled();

    await act(async () => {
        lease = beginAuthPublication()!;
        useAuthStore.setState({ authReady: true, isAuthenticated: nextOwner !== null, userId: nextOwner });
        lease.finish(true);
    });
    await waitFor(async () => expect(await readQuestFinishRecord('user:1')).toBeNull());
    expect(cancelNativeQuestReturnReminder).toHaveBeenCalledTimes(1);
    expect(cancelNativeQuestReturnReminder).toHaveBeenCalledWith('user:1', 'fixture-a', expect.any(Function));
    expect((await readQuestFinishRecord('guest'))?.questId).toBe('fixture-guest');
    await screen.unmount();
});

it.each(['3', '2'])('retries retired reminder cleanup across rapid settlement to %s, never the active owner', async next => {
    const cancel = jest.mocked(cancelNativeQuestReminders);
    const calls: Array<{ current: () => boolean; retired: string; legacy: boolean }> = [];
    let release!: () => void;
    cancel.mockImplementationOnce((current = () => true, scope) => {
        calls.push({ current, retired: scope!.retiredOwnerId, legacy: scope!.includeLegacyOwnerless });
        return new Promise<void>(resolve => { release = resolve; });
    }).mockImplementation(async (current = () => true, scope) => {
        calls.push({ current, retired: scope!.retiredOwnerId, legacy: scope!.includeLegacyOwnerless });
    });
    const settle = (owner: string) => {
        const lease = beginAuthPublication()!;
        useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: owner });
        lease.finish(true);
    };
    await act(async () => { settle('2'); });
    expect(calls.map(x => x.retired)).toEqual(['user:1']);
    await act(async () => { settle(next); });
    expect(calls[0].current()).toBe(false);
    await act(async () => { release(); });
    await waitFor(() => expect(calls.map(x => x.retired)).toEqual(next === '3' ? ['user:1', 'user:1', 'user:2'] : ['user:1', 'user:1']));
    expect(calls.every(x => !x.legacy)).toBe(true);
    expect(calls.some(x => x.retired === `user:${next}`)).toBe(false);
    cancel.mockImplementation(async () => undefined);
});
