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
  userPointsApi: { purgePoints: jest.fn(), updatePoint: jest.fn(), deleteSelectedPoint: jest.fn() },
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
    expect(api.deleteSelectedPoint).not.toHaveBeenCalled();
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
    const patch = jest.spyOn(userPointDetailsStore,'patch');
    const invalidate = jest.spyOn(client,'invalidateQueries');
    const releases: Array<() => void> = [];
    api.purgePoints.mockImplementation(async guard => {
      guard();
      await new Promise<void>(resolve => releases.push(resolve));
      return {deleted:6};
    });
    api.deleteSelectedPoint.mockImplementation(async (_id, guard) => {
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
    expect(api.deleteSelectedPoint).toHaveBeenCalledTimes(mode === 'selected' ? 5 : 0);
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
  api.deleteSelectedPoint.mockImplementation(async (_id, guard) => { guard!(); });
  const view = await renderModel();
  await open(view.result,'selected');
  await act(async () => { await view.result.current.deleteSelected(); });
  expect(api.deleteSelectedPoint.mock.calls.map(([id])=>id)).toEqual([1,2,3,4,5,6]);
  expect(api.deleteSelectedPoint.mock.calls.every(([,guard])=>typeof guard==='function')).toBe(true);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([]);
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
});

it('waits for all in-flight requests in a rejected batch, never starts the next batch or pretends to roll back', async () => {
  const finishes: Array<() => void> = [];
  api.deleteSelectedPoint.mockImplementation(async (id, guard) => {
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
  expect(api.deleteSelectedPoint).toHaveBeenCalledTimes(5);
  expect(view.result.current.isBulkWorking).toBe(false);
  expect(view.result.current.showConfirmDeleteSelected).toBe(true);
  expect(view.result.current.selectedIds).toEqual([1,6]);
  expect(view.result.current.bulkFailure).toEqual({confirmed:4,total:6,rejected:0,unconfirmed:1,notAttempted:1});
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([rows[0],rows[5]]);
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
  rows.forEach(({id})=>expect(api.updatePoint).toHaveBeenCalledWith(id,{color:'red'},expect.any(Function)));
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows.map(row=>({...row,color:'red'})));
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
});


it('partial edit only accepts exact ID and fields, keeps uncertain, rejected and undispatched points for explicit retry', async () => {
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
  expect(patch).toHaveBeenCalledWith([1,5], {color:'red'});
  expect(view.result.current.showBulkEdit).toBe(true);
  expect(view.result.current.selectedIds).toEqual([2,3,4,6]);
  expect(view.result.current.bulkFailure).toEqual({confirmed:2,total:6,rejected:0,unconfirmed:3,notAttempted:1});
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows.map(row=>[1,5].includes(row.id)?{...row,color:'red'}:row));
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
  await act(async()=>{ await first(); });
  expect(api.updatePoint).toHaveBeenCalledTimes(5);
  api.updatePoint.mockImplementation(async (id, updates, guard)=>{guard!();return {id,...updates} as Awaited<ReturnType<typeof api.updatePoint>>});
  await act(async()=>{await view.result.current.applyBulkEdit()});
  expect(api.updatePoint.mock.calls.slice(5).map(([id])=>id)).toEqual([2,3,4,6]);
  expect(view.result.current.showBulkEdit).toBe(false);
  expect(view.result.current.selectedIds).toEqual([]);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows.map(row=>({...row,color:'red'})));
  patch.mockRestore();
});

it.each(['edit','selected'] as const)('all attempted %s fail: retain all selected, no mutation or next batch, error visible', async mode => {
  const remove=jest.spyOn(userPointDetailsStore,'remove'), patch=jest.spyOn(userPointDetailsStore,'patch');
  api.updatePoint.mockRejectedValue(new Error('network'));
  api.deleteSelectedPoint.mockRejectedValue(Object.assign(new Error('404'),{status:404}));
  const view=await renderModel();await open(view.result,mode);
  await act(async()=>{await confirm(view.result,mode)()});
  expect(view.result.current.selectedIds).toEqual([1,2,3,4,5,6]);
  expect(view.result.current.bulkFailure).toEqual({confirmed:0,total:6,rejected:mode==='selected'?5:0,unconfirmed:mode==='edit'?5:0,notAttempted:1});
  expect(view.result.current[mode==='edit'?'showBulkEdit':'showConfirmDeleteSelected']).toBe(true);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual(rows);
  expect(remove).not.toHaveBeenCalled();expect(patch).not.toHaveBeenCalled();
  remove.mockRestore();patch.mockRestore();
});

it('partial delete only removes exact successful IDs and retries 404/503 + undispatched after explicit click', async()=>{
  const remove=jest.spyOn(userPointDetailsStore,'remove');
  api.deleteSelectedPoint.mockImplementation(async(id,guard)=>{guard();if(id===2||id===4)throw Object.assign(new Error('failed'),{status:id===2?404:503})});
  const view=await renderModel();await open(view.result,'selected');
  const first=view.result.current.deleteSelected;
  await act(async()=>{await first()});
  expect(remove).toHaveBeenCalledWith([1,3,5]);
  expect(view.result.current.selectedIds).toEqual([2,4,6]);
  expect(view.result.current.bulkFailure).toEqual({confirmed:3,total:6,rejected:1,unconfirmed:1,notAttempted:1});
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([rows[1],rows[3],rows[5]]);
  await act(async()=>{await first()});
  expect(api.deleteSelectedPoint).toHaveBeenCalledTimes(5);
  api.deleteSelectedPoint.mockImplementation(async(_id,guard)=>guard());
  await act(async()=>{await view.result.current.deleteSelected()});
  expect(api.deleteSelectedPoint.mock.calls.slice(5).map(([id])=>id)).toEqual([2,4,6]);
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([]);
  expect(client.getQueryData(queryKeys.userPointsAll(B))).toEqual([{id:9,color:'green'}]);
  expect(view.result.current.showConfirmDeleteSelected).toBe(false);
  expect(view.result.current.bulkFailure).toBeNull();
  remove.mockRestore();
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
  expect(view.result.current.bulkFailure).toEqual({confirmed:1,total:3,rejected:1,unconfirmed:1,notAttempted:0});
  expect(client.getQueryData(queryKeys.userPointsAll(A))).toEqual([{...rows[0],color:'red'},...rows.slice(1)]);
});
