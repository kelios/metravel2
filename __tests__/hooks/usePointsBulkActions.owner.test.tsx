import { useLayoutEffect } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient } from '@tanstack/react-query';
import { usePointsBulkActions } from '@/components/UserPoints/usePointsBulkActions';
import { userPointsApi } from '@/api/userPoints';
import { userPointDetailsStore } from '@/components/UserPoints/userPointDetailsStore';
import { queryKeys } from '@/api/queryKeys';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';

jest.mock('@/services/nativeLogoutPush', () => ({
  unregisterNativePushBeforeLogout: jest.fn(async () => undefined),
  cancelNativeQuestReminders: jest.fn(async () => undefined),
  cancelNativeQuestReturnReminder: jest.fn(async () => undefined),
}));
jest.mock('@/api/userPoints', () => ({
  userPointsApi: { purgePoints: jest.fn(), bulkUpdatePoints: jest.fn(), deletePoint: jest.fn() },
}));

const api = jest.mocked(userPointsApi);
const A = '7', B = '8';
const rows = Array.from({length: 6}, (_, i) => ({id: i + 1, color: 'blue'}));
type Mode = 'all' | 'selected' | 'edit';
type Rotation = 'different owner' | 'same owner ABA';
let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  resetAuthStoreForTests();
  useAuthStore.setState({authReady:true,isAuthenticated:true,userId:A});
  client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  client.setQueryData(queryKeys.userPointsAll(A), rows);
  client.setQueryData(queryKeys.userPointsAll(B), [{id: 9, color: 'green'}]);
});

afterEach(() => { client.clear(); });

const rotate = (rotation: Rotation) => {
  if (rotation === 'different owner') useAuthStore.setState({ userId: B });
  else { const publication = beginAuthPublication()!; publication.finish(true); }
};
const renderModel = () => renderHook(() => usePointsBulkActions({filteredPoints:rows,queryClient:client}));
type Model = Awaited<ReturnType<typeof renderModel>>['result'];
const open = async (result: Model, mode: Mode) => {
  if (mode === 'all') {
    await act(async () => { result.current.setShowConfirmDeleteAll(true); });
    expect(result.current.showConfirmDeleteAll).toBe(true);
    return;
  }
  await act(async () => { result.current.startSelectionMode(); });
  await act(async () => { rows.forEach(row => result.current.toggleSelect(row)); });
  await act(async () => {
    if (mode === 'selected') result.current.setShowConfirmDeleteSelected(true);
    else result.current.setShowBulkEdit(true);
  });
  if (mode === 'selected') expect(result.current.showConfirmDeleteSelected).toBe(true);
  else {
    expect(result.current.showBulkEdit).toBe(true);
    await act(async () => { result.current.setBulkColor('red'); });
  }
};
const confirm = (result: Model, mode: Mode) =>
  mode === 'all' ? result.current.deleteAll : mode === 'selected' ? result.current.deleteSelected : result.current.applyBulkEdit;

it.each(['all','selected','edit'] as const)('rejects open and retained %s confirmations after owner A→B and same-owner ABA', async mode => {
  for (const rotation of ['different owner','same owner ABA'] as const) {
    await act(async () => { useAuthStore.setState({userId:A}); });
    const view = await renderModel();
    await open(view.result, mode);
    const retained = confirm(view.result, mode);
    await act(async () => { rotate(rotation); });
    expect(view.result.current.showBulkEdit).toBe(false);
    expect(view.result.current.showConfirmDeleteAll).toBe(false);
    expect(view.result.current.showConfirmDeleteSelected).toBe(false);
    await act(async () => { await retained(); await confirm(view.result, mode)(); });
    expect(api.purgePoints).not.toHaveBeenCalled();
    expect(api.deletePoint).not.toHaveBeenCalled();
    expect(api.bulkUpdatePoints).not.toHaveBeenCalled();
    expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows);
    expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
    await view.unmount();
  }
});

it.each(['all','selected','edit'] as const)('rejects a retired %s completion and never dispatches another batch', async mode => {
  for (const rotation of ['different owner','same owner ABA'] as const) {
    jest.clearAllMocks();
    await act(async () => { useAuthStore.setState({userId:A}); });
    const clear = jest.spyOn(userPointDetailsStore,'clear');
    const remove = jest.spyOn(userPointDetailsStore,'remove');
    const patch = jest.spyOn(userPointDetailsStore,'patch');
    const invalidate = jest.spyOn(client,'invalidateQueries');
    const releases: Array<() => void> = [];
    api.purgePoints.mockImplementation(async guard => {
      guard();
      await new Promise<void>(resolve => releases.push(resolve));
      return {deleted:6};
    });
    api.deletePoint.mockImplementation(async (_id, guard) => {
      guard!();
      await new Promise<void>(resolve => releases.push(resolve));
    });
    api.bulkUpdatePoints.mockImplementation(async (_ids, _updates, guard) => {
      guard();
      await new Promise<void>(resolve => releases.push(resolve));
      return {updated:6,points:[]};
    });
    const view = await renderModel();
    await open(view.result,mode);
    let pending!: Promise<void>;
    await act(async () => { pending = confirm(view.result,mode)(); await Promise.resolve(); });
    await waitFor(() => expect(releases).toHaveLength(mode === 'selected' ? 5 : 1));
    expect(view.result.current.isBulkWorking).toBe(true);
    await act(async () => {
      rotate(rotation);
      releases.forEach(release => release());
      await pending;
    });
    expect(api.purgePoints).toHaveBeenCalledTimes(mode === 'all' ? 1 : 0);
    expect(api.bulkUpdatePoints).toHaveBeenCalledTimes(mode === 'edit' ? 1 : 0);
    expect(api.deletePoint).toHaveBeenCalledTimes(mode === 'selected' ? 5 : 0);
    expect(clear).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows);
    expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
    await view.unmount();
    clear.mockRestore(); remove.mockRestore(); patch.mockRestore(); invalidate.mockRestore();
  }
});

it('preserves current-owner selected delete success: two batches, scoped guards and exact owner cache', async () => {
  api.deletePoint.mockImplementation(async (_id, guard) => { guard!(); });
  const view = await renderModel();
  await open(view.result,'selected');
  await act(async () => { await view.result.current.deleteSelected(); });
  expect(api.deletePoint.mock.calls.map(([id])=>id)).toEqual([1,2,3,4,5,6]);
  expect(api.deletePoint.mock.calls.every(([,guard])=>typeof guard==='function')).toBe(true);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([]);
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
});

it('waits for all in-flight requests in a rejected batch, never starts the next batch or pretends to roll back', async () => {
  const finishes: Array<() => void> = [];
  api.deletePoint.mockImplementation(async (id, guard) => {
    guard!();
    await new Promise<void>((resolve, reject) => {
      finishes.push(() => id === 1 ? reject(new Error('rejected')) : resolve());
    });
  });
  const view = await renderModel();
  await open(view.result,'selected');
  let pending!: Promise<void>;
  await act(async () => { pending = view.result.current.deleteSelected(); await Promise.resolve(); });
  await waitFor(() => expect(finishes).toHaveLength(5));
  await act(async () => { finishes[0](); await Promise.resolve(); });
  expect(view.result.current.isBulkWorking).toBe(true);
  await act(async () => { finishes.slice(1).forEach(finish=>finish()); await pending; });
  expect(api.deletePoint).toHaveBeenCalledTimes(5);
  expect(view.result.current.isBulkWorking).toBe(false);
  expect(view.result.current.showConfirmDeleteSelected).toBe(false);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows);
});

it('applies the exact confirmed bulk edit to the current owner only', async () => {
  api.bulkUpdatePoints.mockImplementation(async (_ids, _updates, guard) => {
    guard();
    return {updated:6,points:[]};
  });
  const view = await renderModel();
  await open(view.result,'edit');
  await act(async () => { await view.result.current.applyBulkEdit(); });
  expect(api.bulkUpdatePoints).toHaveBeenCalledWith([1,2,3,4,5,6], {color:'red'}, expect.any(Function));
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows.map(row=>({...row,color:'red'})));
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
});


it('pins menu leases to committed selection identity, idle state and owner/session; requires a new lease after each retirement', async () => {
  const {result} = await renderModel();
  await act(async () => { result.current.startSelectionMode(); });
  await act(async () => { result.current.toggleSelect(rows[0]); });
  const first = result.current.menuScope!;
  expect(first.isCurrent()).toBe(true);
  await act(async () => {
    result.current.toggleSelect(rows[1]);
    expect(first.isCurrent()).toBe(false);
    result.current.toggleSelect(rows[0]);
  });
  expect(result.current.selectedIds).toEqual([2]);
  const second = result.current.menuScope!;
  expect(second).not.toBe(first);
  expect(second.isCurrent()).toBe(true);
  await act(async () => {
    result.current.setIsBulkWorking(true);
    expect(second.isCurrent()).toBe(false);
    result.current.setIsBulkWorking(false);
  });
  expect(second.isCurrent()).toBe(false);
  const third = result.current.menuScope!;
  expect(third.isCurrent()).toBe(true);
  await act(async () => { rotate('same owner ABA'); });
  expect(third.isCurrent()).toBe(false);
  expect(result.current.menuScope).toBeNull();
  expect(api.deletePoint).not.toHaveBeenCalled();
});


it('retires a delayed menu before other layout callbacks when a committed filter hides one selected ID', async () => {
  let afterFilterCommit: () => void = () => {};
  const view = await renderHook(({visible}: {visible: typeof rows}) => {
    const model = usePointsBulkActions({filteredPoints:visible,queryClient:client});
    useLayoutEffect(() => { afterFilterCommit(); }, [visible]);
    return model;
  }, {initialProps:{visible:rows}});
  await act(async () => { view.result.current.startSelectionMode(); });
  await act(async () => { view.result.current.toggleSelect(rows[0]); view.result.current.toggleSelect(rows[1]); });
  const lease = view.result.current.menuScope!;
  const delayed = view.result.current.setShowConfirmDeleteSelected;
  expect(lease.isCurrent()).toBe(true);
  let observed = true;
  afterFilterCommit = () => {
    observed = lease.isCurrent();
    // Exercise both the protected menu path and the old retained opener
    // before waiting for a passive effect or a subsequent render.
    delayed(true);
  };
  await view.rerender({visible:[rows[1]]});
  expect(observed).toBe(false);
  expect(view.result.current.selectedIds).toEqual([2]);
  expect(view.result.current.showConfirmDeleteSelected).toBe(false);
  expect(view.result.current.menuScope?.isCurrent()).toBe(true);
  expect(api.deletePoint).not.toHaveBeenCalled();
});

it('keeps an unchanged visible selection menu and retires an unstarted confirm if the committed filter later hides its target', async () => {
  const view = await renderHook(({visible}: {visible: typeof rows}) => usePointsBulkActions({filteredPoints:visible,queryClient:client}),{initialProps:{visible:rows}});
  await act(async () => { view.result.current.startSelectionMode(); });
  await act(async () => { view.result.current.toggleSelect(rows[0]); });
  const lease = view.result.current.menuScope!;
  await view.rerender({visible:[rows[0],rows[2]]});
  expect(lease.isCurrent()).toBe(true);
  await act(async () => { view.result.current.setShowConfirmDeleteSelected(true); });
  expect(view.result.current.showConfirmDeleteSelected).toBe(true);
  const confirm = view.result.current.deleteSelected;
  await view.rerender({visible:[rows[2]]});
  expect(view.result.current.showConfirmDeleteSelected).toBe(false);
  expect(view.result.current.selectedIds).toEqual([]);
  await act(async () => { await confirm(); });
  expect(api.deletePoint).not.toHaveBeenCalled();
});
