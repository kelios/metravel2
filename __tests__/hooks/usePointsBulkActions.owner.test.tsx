import { useLayoutEffect } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient } from '@tanstack/react-query';
import { usePointsBulkActions } from '@/components/UserPoints/usePointsBulkActions';
import { userPointsApi } from '@/api/userPoints';
import { ApiError } from '@/api/clientErrors';
import { userPointDetailsStore } from '@/components/UserPoints/userPointDetailsStore';
import { queryKeys } from '@/api/queryKeys';
import { PointStatus } from '@/types/userPoints';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';

jest.mock('@/services/nativeLogoutPush', () => ({
  unregisterNativePushBeforeLogout: jest.fn(async () => undefined),
  cancelNativeQuestReminders: jest.fn(async () => undefined),
  cancelNativeQuestReturnReminder: jest.fn(async () => undefined),
}));
jest.mock('@/api/userPoints', () => ({
  userPointsApi: { purgePoints: jest.fn(), updatePoint: jest.fn(), deletePoint: jest.fn(), readPointForBulkRetry: jest.fn() },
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
  api.readPointForBulkRetry.mockReset().mockImplementation(async (id, guard) => {
    guard();
    return {id,latitude:50,longitude:20,color:'blue',status:'planned',name:null};
  });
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
    expect(api.updatePoint).not.toHaveBeenCalled();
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
    const removeConfirmed = jest.spyOn(userPointDetailsStore,'removeConfirmed');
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
    api.updatePoint.mockImplementation(async (id, updates, guard) => {
      guard!();
      await new Promise<void>(resolve => releases.push(resolve));
      return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
    });
    const view = await renderModel();
    await open(view.result,mode);
    let pending!: Promise<void>;
    await act(async () => { pending = confirm(view.result,mode)(); await Promise.resolve(); });
    await waitFor(() => expect(releases).toHaveLength(mode === 'all' ? 1 : 5));
    expect(view.result.current.isBulkWorking).toBe(true);
    await act(async () => {
      rotate(rotation);
      releases.forEach(release => release());
      await pending;
    });
    expect(api.purgePoints).toHaveBeenCalledTimes(mode === 'all' ? 1 : 0);
    expect(api.updatePoint).toHaveBeenCalledTimes(mode === 'edit' ? 5 : 0);
    expect(api.deletePoint).toHaveBeenCalledTimes(mode === 'selected' ? 5 : 0);
    expect(clear).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(removeConfirmed).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows);
    expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
    await view.unmount();
    clear.mockRestore(); remove.mockRestore(); removeConfirmed.mockRestore(); patch.mockRestore(); invalidate.mockRestore();
  }
});

it('preserves current-owner selected delete success: two batches, scoped guards and exact owner cache', async () => {
  api.deletePoint.mockImplementation(async (_id, guard) => { guard!(); });
  const view = await renderModel();
  await open(view.result,'selected');
  await act(async () => { await view.result.current.deleteSelected(); });
  expect(api.deletePoint.mock.calls.map(([id])=>id)).toEqual([1,2,3,4,5,6]);
  expect(api.deletePoint.mock.calls.every(([,guard,owner])=>typeof guard==='function' && owner===A)).toBe(true);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([]);
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
});

it('waits for all in-flight requests in a rejected batch, never starts the next batch or pretends to roll back', async () => {
  client.setQueryData(queryKeys.userPointsSearch(A, 'a'), rows);
  client.setQueryData(queryKeys.userPointsSearch(B, 'a'), [{id:9,color:'green'}]);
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
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([rows[0],rows[5]]);
  expect(client.getQueryData(queryKeys.userPointsSearch(A, 'a'))).toEqual([rows[0],rows[5]]);
  expect(client.getQueryData(queryKeys.userPointsSearch(B, 'a'))).toEqual([{id:9,color:'green'}]);
  expect(view.result.current.selectedIds).toEqual([1,6]);
  expect(view.result.current.partialDeleteResult).toEqual({confirmed:4,unconfirmed:1,notAttempted:1});
});

it('preserves confirmed earlier and later batch successes and stops after an uncertain deletion', async () => {
  const many = Array.from({length:11}, (_,i) => ({id:i+1,color:'blue'}));
  client.setQueryData(queryKeys.userPointsAll(A), many);
  api.deletePoint.mockImplementation(async (id, guard) => {
    guard!();
    if (id === 7) throw new Error('timeout');
  });
  const {result} = await renderHook(() => usePointsBulkActions({filteredPoints:many,queryClient:client}));
  await act(async () => { result.current.startSelectionMode(); });
  await act(async () => { many.forEach(result.current.toggleSelect); });
  await act(async () => { result.current.setShowConfirmDeleteSelected(true); });
  await act(async () => { await result.current.deleteSelected(); });
  expect(api.deletePoint.mock.calls.map(([id]) => id)).toEqual([1,2,3,4,5,6,7,8,9,10]);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([many[6],many[10]]);
  expect(result.current.selectedIds).toEqual([7,11]);
  expect(result.current.partialDeleteResult).toEqual({confirmed:9,unconfirmed:1,notAttempted:1});
  await act(async () => { result.current.setShowConfirmDeleteSelected(true); });
  expect(result.current.showConfirmDeleteSelected).toBe(false);
  await act(async () => { result.current.closePartialDeleteResult(); });
  expect(result.current.partialDeleteResult).toBeNull();
  await act(async () => { result.current.setShowConfirmDeleteSelected(true); });
  expect(result.current.showConfirmDeleteSelected).toBe(true);
  expect(api.deletePoint).toHaveBeenCalledTimes(10);
  api.deletePoint.mockImplementation(async (_id, guard) => { guard!(); });
  await act(async () => { await result.current.deleteSelected(); });
  expect(api.deletePoint.mock.calls.slice(0,10).map(([id])=>id)).toEqual([1,2,3,4,5,6,7,8,9,10]);
  expect(api.deletePoint.mock.calls.slice(10).map(([id])=>id).sort((a,b)=>a-b)).toEqual([7,11]);
  const retry7=api.deletePoint.mock.calls.findIndex(([id],index)=>index>=10&&id===7);
  expect(api.readPointForBulkRetry.mock.invocationCallOrder[0]).toBeLessThan(api.deletePoint.mock.invocationCallOrder[retry7]);
  expect(api.readPointForBulkRetry.mock.calls.map(([id,,owner])=>[id,owner])).toEqual([[7,A]]);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([]);
});

it('does not remove any row or dispatch the next batch when all dispatched deletes fail', async () => {
  api.deletePoint.mockImplementation(async (id, guard) => { guard!(); throw Object.assign(new Error('not confirmed'), {status:id % 2 ? 404 : 503}); });
  const view = await renderModel();
  await open(view.result,'selected');
  await act(async () => { await view.result.current.deleteSelected(); });
  expect(api.deletePoint.mock.calls.map(([id])=>id)).toEqual([1,2,3,4,5]);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows);
  expect(view.result.current.selectedIds).toEqual([1,2,3,4,5,6]);
  expect(view.result.current.partialDeleteResult).toEqual({confirmed:0,unconfirmed:5,notAttempted:1});
  expect(view.result.current.menuScope).toBeNull();
  const staleClose = view.result.current.closePartialDeleteResult;
  await act(async () => { view.result.current.closePartialDeleteResult(); });
  await act(async () => { view.result.current.setShowConfirmDeleteSelected(true); });
  await act(async () => { await view.result.current.deleteSelected(); });
  const newer = view.result.current.partialDeleteResult;
  expect(newer).not.toBeNull();
  await act(async () => { staleClose(); });
  expect(view.result.current.partialDeleteResult).toBe(newer);
});

it('does not write caches when owner changes while a successful batch cancels stale reads', async () => {
  const releases: Array<() => void> = [];
  api.deletePoint.mockImplementation(async (_id, guard) => { guard!(); });
  const cancel = jest.spyOn(client,'cancelQueries').mockImplementation(() => new Promise<void>(resolve => releases.push(resolve)));
  const view = await renderModel();
  await open(view.result,'selected');
  let pending!: Promise<void>;
  await act(async () => { pending = view.result.current.deleteSelected(); await Promise.resolve(); });
  await waitFor(() => expect(releases).toHaveLength(2));
  await act(async () => { rotate('different owner'); releases.forEach(release => release()); await pending; });
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows);
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
  expect(api.deletePoint).toHaveBeenCalledTimes(5);
  expect(view.result.current.partialDeleteResult).toBeNull();
  cancel.mockRestore();
});

it('applies the exact confirmed bulk edit to the current owner only', async () => {
  api.updatePoint.mockImplementation(async (id, updates, guard) => {
    guard!();
    return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
  });
  const view = await renderModel();
  await open(view.result,'edit');
  await act(async () => { await view.result.current.applyBulkEdit(); });
  expect(api.updatePoint.mock.calls.map(([id])=>id)).toEqual([1,2,3,4,5,6]);
  rows.forEach(({id})=>expect(api.updatePoint).toHaveBeenCalledWith(id,{color:'red'},expect.any(Function),A));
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

it('partial edit only accepts exact ID and fields, keeps uncertain, rejected and undispatched points for explicit retry', async () => {
  client.setQueryData(queryKeys.userPointsSearch(A, 'a'), rows);
  client.setQueryData(queryKeys.userPointsSearch(B, 'a'), [{id:9,color:'green'}]);
  const patch = jest.spyOn(userPointDetailsStore, 'patch');
  api.updatePoint.mockImplementation(async (id, updates, guard) => {
    guard!();
    if (id === 2) throw Object.assign(new Error('503'),{status:503});
    if (id === 3) return {id:99,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
    if (id === 4) return {id,color:'blue'} as Awaited<ReturnType<typeof api.updatePoint>>;
    return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
  });
  const view = await renderModel();
  await open(view.result,'edit');
  const first = view.result.current.applyBulkEdit;
  await act(async () => { await first(); });
  expect(api.updatePoint.mock.calls.map(([id])=>id)).toEqual([1,2,3,4,5]);
  expect(patch).toHaveBeenCalledWith([1,5], {color:'red'},A);
  expect(view.result.current.showBulkEdit).toBe(true);
  expect(view.result.current.selectedIds).toEqual([2,3,4,6]);
  expect(view.result.current.bulkEditFailure).toEqual({confirmed:2,total:6,rejected:0,unconfirmed:3,notAttempted:1});
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows.map(row=>[1,5].includes(row.id)?{...row,color:'red'}:row));
  expect(client.getQueryData(queryKeys.userPointsSearch(A, 'a'))).toEqual(rows.map(row=>[1,5].includes(row.id)?{...row,color:'red'}:row));
  expect(client.getQueryData(queryKeys.userPointsSearch(B, 'a'))).toEqual([{id:9,color:'green'}]);
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
  await act(async()=>{ await first(); });
  expect(api.updatePoint).toHaveBeenCalledTimes(5);
  api.updatePoint.mockImplementation(async (id, updates, guard)=>{guard!();return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>});
  await act(async()=>{await view.result.current.applyBulkEdit()});
  expect(api.updatePoint.mock.calls.slice(5).map(([id])=>id).sort((a,b)=>a-b)).toEqual([2,3,4,6]);
  for (const id of [2,3,4]) {
    const read=api.readPointForBulkRetry.mock.calls.findIndex(([readId])=>readId===id);
    const retry=api.updatePoint.mock.calls.findIndex(([updatedId],index)=>index>=5&&updatedId===id);
    expect(api.readPointForBulkRetry.mock.invocationCallOrder[read]).toBeLessThan(api.updatePoint.mock.invocationCallOrder[retry]);
  }
  expect(api.readPointForBulkRetry.mock.calls.map(([id,,owner])=>[id,owner])).toEqual([2,3,4].map(id=>[id,A]));
  expect(view.result.current.showBulkEdit).toBe(false);
  expect(view.result.current.selectedIds).toEqual([]);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows.map(row=>({...row,color:'red'})));
  patch.mockRestore();
});


it('explicit retry reconciles already applied uncertain PATCH and never resends missing or malformed reads', async () => {
  api.updatePoint.mockImplementation(async (id, updates, guard) => {
    guard!();
    if ([1,2,3].includes(id)) throw new Error('uncertain');
    return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
  });
  const view = await renderModel(); await open(view.result,'edit');
  await act(async()=>{ await view.result.current.applyBulkEdit(); });
  api.readPointForBulkRetry.mockImplementation(async (id, guard) => {
    guard();
    if (id===1) return {id,latitude:50,longitude:20,color:'red',status:'planned',name:null};
    if (id===2) throw new ApiError(404,'missing');
    return {id:99,latitude:50,longitude:20,color:'blue',status:'planned'};
  });
  api.updatePoint.mockImplementation(async (id,updates,guard)=>{guard!();return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;});
  await act(async()=>{ await view.result.current.applyBulkEdit(); });
  expect(api.readPointForBulkRetry.mock.calls.map(([id,,owner])=>[id,owner])).toEqual([1,2,3].map(id=>[id,A]));
  expect(api.updatePoint.mock.calls.slice(5).map(([id])=>id)).toEqual([6]);
  expect(view.result.current.selectedIds).toEqual([2,3]);
  expect(view.result.current.bulkEditFailure).toEqual({confirmed:2,total:4,rejected:0,unconfirmed:2,notAttempted:0});
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows.map(row=>[1,4,5,6].includes(row.id)?{...row,color:'red'}:row));
});

it('fresh legacy planned status is a valid existing row, but not a confirmation of desired visited status', async () => {
  api.updatePoint.mockImplementation(async(id,updates,guard)=>{
    guard!(); if(id===1)throw new Error('uncertain'); return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
  });
  const view=await renderModel(); await open(view.result,'edit');
  await act(async()=>{view.result.current.setBulkColor(null);view.result.current.setBulkStatus(PointStatus.VISITED);});
  await act(async()=>{await view.result.current.applyBulkEdit();});
  api.updatePoint.mockImplementation(async(id,updates,guard)=>{guard!();return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;});
  await act(async()=>{await view.result.current.applyBulkEdit();});
  expect(api.readPointForBulkRetry.mock.calls.map(([id])=>id)).toEqual([1]);
  expect(api.updatePoint.mock.calls.slice(5).sort((a,b)=>a[0]-b[0]).map(([id,updates])=>[id,updates])).toEqual([[1,{status:PointStatus.VISITED}],[6,{status:PointStatus.VISITED}]]);
  const retry=api.updatePoint.mock.calls.findIndex(([id],index)=>index>=5&&id===1);
  expect(api.readPointForBulkRetry.mock.invocationCallOrder[0]).toBeLessThan(api.updatePoint.mock.invocationCallOrder[retry]);
});

it('retry can resend a definite refusal but does not mutate an uncertain ID if fresh read is unavailable', async () => {
  api.updatePoint.mockImplementation(async (id, updates, guard)=>{
    guard!();
    if(id===1)throw new ApiError(400,'bad');
    if(id===2)throw new Error('timeout');
    return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
  });
  const view=await renderModel(); await open(view.result,'edit');
  await act(async()=>{await view.result.current.applyBulkEdit();});
  api.readPointForBulkRetry.mockRejectedValue(new Error('offline'));
  api.updatePoint.mockImplementation(async(id,updates,guard)=>{guard!();return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;});
  await act(async()=>{await view.result.current.applyBulkEdit();});
  expect(api.readPointForBulkRetry.mock.calls.map(([id])=>id)).toEqual([2]);
  expect(api.updatePoint.mock.calls.slice(5).map(([id])=>id)).toEqual([1,6]);
  expect(view.result.current.selectedIds).toEqual([2]);
  expect(view.result.current.bulkEditFailure?.unconfirmed).toBe(1);
});

it('re-confirmed DELETE verifies uncertainty even after dismiss; missing or malformed reads do not resend', async () => {
  api.deletePoint.mockImplementation(async(id,guard)=>{guard!();if([1,2].includes(id))throw new Error('uncertain');});
  const view=await renderModel(); await open(view.result,'selected');
  await act(async()=>{await view.result.current.deleteSelected();});
  await act(async()=>{view.result.current.closePartialDeleteResult();});
  await act(async()=>{view.result.current.setShowConfirmDeleteSelected(true);});
  api.readPointForBulkRetry.mockImplementation(async(id,guard)=>{
    guard();
    if(id===1)throw new ApiError(404,'missing');
    return {id} as Awaited<ReturnType<typeof api.readPointForBulkRetry>>;
  });
  api.deletePoint.mockImplementation(async(_id,guard)=>{guard!();});
  await act(async()=>{await view.result.current.deleteSelected();});
  expect(api.readPointForBulkRetry.mock.calls.map(([id,,owner])=>[id,owner])).toEqual([[1,A],[2,A]]);
  expect(api.deletePoint.mock.calls.slice(5).map(([id])=>id)).toEqual([6]);
  expect(view.result.current.selectedIds).toEqual([1,2]);
  expect(view.result.current.partialDeleteResult).toEqual({confirmed:1,unconfirmed:2,notAttempted:0});
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows.slice(0,2));
});

it('retires retry GET when owner changes before the response, even for desired fields', async () => {
  api.updatePoint.mockRejectedValue(new Error('uncertain'));
  const view=await renderModel(); await open(view.result,'edit');
  await act(async()=>{await view.result.current.applyBulkEdit();});
  const releases: Array<()=>void>=[];
  api.readPointForBulkRetry.mockImplementation((id,guard)=>new Promise(resolve=>{guard();releases.push(()=>resolve({id,latitude:50,longitude:20,color:'red',status:'planned'}));}));
  let pending!:Promise<void>;
  await act(async()=>{pending=view.result.current.applyBulkEdit();await Promise.resolve();});
  await waitFor(()=>expect(api.readPointForBulkRetry).toHaveBeenCalled());
  await act(async()=>{rotate('different owner');releases.forEach(release=>release());await pending;});
  expect(api.updatePoint).toHaveBeenCalledTimes(5);
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
});

it('1/3 update: definite 400 refusal is distinct from statusless uncertain network failure', async()=>{
  api.updatePoint.mockImplementation(async(id,updates,guard)=>{
    guard!();
    if(id===2)throw Object.assign(new Error('validation'),{status:400});
    if(id===3)throw new Error('network');
    return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
  });
  const view=await renderModel();
  await act(async()=>{view.result.current.startSelectionMode()});
  await act(async()=>{rows.slice(0,3).forEach(row=>view.result.current.toggleSelect(row))});
  await act(async()=>{view.result.current.setShowBulkEdit(true)});
  await act(async()=>{view.result.current.setBulkColor('red')});
  await act(async()=>{await view.result.current.applyBulkEdit()});
  expect(view.result.current.selectedIds).toEqual([2,3]);
  expect(view.result.current.bulkEditFailure).toEqual({confirmed:1,total:3,rejected:1,unconfirmed:1,notAttempted:0});
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([{...rows[0],color:'red'},...rows.slice(1)]);
});

it('all edit receipts unconfirmed: retain every ID, stop after five, never patch', async () => {
  api.updatePoint.mockRejectedValue(new Error('network'));
  const patch = jest.spyOn(userPointDetailsStore, 'patch');
  const view = await renderModel(); await open(view.result,'edit');
  await act(async () => { await view.result.current.applyBulkEdit(); });
  expect(api.updatePoint.mock.calls.map(([id])=>id)).toEqual([1,2,3,4,5]);
  expect(view.result.current.selectedIds).toEqual([1,2,3,4,5,6]);
  expect(view.result.current.bulkEditFailure).toEqual({confirmed:0,total:6,rejected:0,unconfirmed:5,notAttempted:1});
  expect(patch).not.toHaveBeenCalled();
  patch.mockRestore();
});

it('partial edit freezes fields, retains summary when a filter hides residual IDs, and forbids hidden retry', async () => {
  api.updatePoint.mockImplementation(async (id, updates, guard) => {
    guard!();
    if (id===2) throw new Error('network');
    return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
  });
  const view = await renderHook(({visible}: {visible: typeof rows}) => usePointsBulkActions({filteredPoints:visible,queryClient:client}),{initialProps:{visible:rows}});
  await open(view.result,'edit');
  await act(async()=>{ await view.result.current.applyBulkEdit(); });
  expect(view.result.current.selectedIds).toEqual([2,6]);
  await act(async()=>{view.result.current.setBulkColor('green');});
  expect(view.result.current.bulkColor).toBe('red');
  await view.rerender({visible:[rows[5]]});
  expect(view.result.current.bulkEditFailure).toEqual({confirmed:4,total:6,rejected:0,unconfirmed:1,notAttempted:1});
  expect(view.result.current.bulkEditCanApply).toBe(false);
  await act(async()=>{await view.result.current.applyBulkEdit();});
  expect(api.updatePoint).toHaveBeenCalledTimes(5);
  await act(async()=>{view.result.current.setShowBulkEdit(false);});
  expect(view.result.current.selectedIds).toEqual([6]);
  expect(view.result.current.bulkEditFailure).toBeNull();
});

it('requires every requested field and exact numeric ID; cache-cancel failure never requeues confirmed IDs', async () => {
  api.updatePoint.mockImplementation(async (id, updates, guard) => {
    guard!();
    if (id===2) return {id,...updates,status:PointStatus.PLANNING} as Awaited<ReturnType<typeof api.updatePoint>>;
    if (id===3) return {id:String(id),...updates} as unknown as Awaited<ReturnType<typeof api.updatePoint>>;
    return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;
  });
  const cancel = jest.spyOn(client,'cancelQueries').mockRejectedValueOnce(new Error('cache failed'));
  const view = await renderModel(); await open(view.result,'edit');
  await act(async()=>{view.result.current.setBulkStatus(PointStatus.VISITED);});
  await act(async()=>{await view.result.current.applyBulkEdit();});
  expect(view.result.current.selectedIds).toEqual([2,3,6]);
  expect(view.result.current.bulkEditFailure).toEqual({confirmed:3,total:6,rejected:0,unconfirmed:2,notAttempted:1});
  expect(api.updatePoint).toHaveBeenCalledTimes(5);
  cancel.mockRestore();
});

it.each(['selected','edit'] as const)('server owner mismatch refuses %s without optimistic cache changes or next batch', async mode => {
  const mismatch = new ApiError(409,'Wrong owner',{code:'session_owner_mismatch'});
  api.deletePoint.mockRejectedValue(mismatch);
  api.updatePoint.mockRejectedValue(mismatch);
  const view = await renderModel(); await open(view.result,mode);
  await act(async()=>{ await confirm(view.result,mode)(); });
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows);
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
  expect(view.result.current.selectedIds).toEqual([1,2,3,4,5,6]);
  if(mode==='edit') {
    expect(api.updatePoint.mock.calls.map(([id,,,owner])=>[id,owner])).toEqual([1,2,3,4,5].map(id=>[id,A]));
    expect(view.result.current.bulkEditFailure).toEqual({confirmed:0,total:6,rejected:5,unconfirmed:0,notAttempted:1});
  } else {
    expect(api.deletePoint.mock.calls.map(([id,,owner])=>[id,owner])).toEqual([1,2,3,4,5].map(id=>[id,A]));
    expect(view.result.current.partialDeleteResult).toEqual({confirmed:0,unconfirmed:5,notAttempted:1});
  }
});

it.each(['selected','edit'] as const)('dispatches %s with captured old owner even if the global owner later changes', async mode => {
  const observed: string[] = [];
  const releases: Array<()=>void> = [];
  const delay = (owner?:string) => {
    observed.push(owner ?? '');
    return new Promise<void>(resolve=>releases.push(resolve));
  };
  api.deletePoint.mockImplementation(async (_id,guard,owner)=>{guard!();await delay(owner);});
  api.updatePoint.mockImplementation(async (id,updates,guard,owner)=>{guard!();await delay(owner);return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>;});
  const view = await renderModel(); await open(view.result,mode);
  let pending!:Promise<void>;
  await act(async()=>{pending=confirm(view.result,mode)(); await Promise.resolve();});
  await waitFor(()=>expect(releases).toHaveLength(5));
  await act(async()=>{rotate('different owner'); releases.forEach(fn=>fn()); await pending;});
  expect(observed).toEqual(Array(5).fill(A));
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
});
