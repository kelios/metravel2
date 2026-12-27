import { renderHook, act, waitFor } from '@testing-library/react-native';
import { focusManager } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { createQueryWrapper } from '../helpers/testQueryClient';

// Mock the API module
const mockFetchMessageThreads = jest.fn();
const mockSetMessageThreadArchived = jest.fn();
const mockFetchMessages = jest.fn();
const mockFetchMessageChanges = jest.fn();
const mockFetchAvailableUsers = jest.fn();
const mockFetchThreadByUser = jest.fn();
const mockSendMessage = jest.fn();
const mockDeleteMessage = jest.fn();
const mockDeleteThread = jest.fn();
const mockMarkThreadRead = jest.fn();
const mockFetchUnreadCount = jest.fn();

jest.mock('@/api/messages', () => ({
  MESSAGE_PAGE_SIZE: 50,
  fetchMessageChanges: (...args: unknown[]) => mockFetchMessageChanges(...args),
  fetchMessageThreads: (...args: any[]) => mockFetchMessageThreads(...args),
  canArchiveMessageThread: (t: any) => Boolean(t && t.id > 0 && t.trip_id === null),
  setMessageThreadArchived: (...args: any[]) => mockSetMessageThreadArchived(...args),
  fetchMessages: (...args: any[]) => mockFetchMessages(...args),
  fetchAvailableUsers: (...args: any[]) => mockFetchAvailableUsers(...args),
  fetchThreadByUser: (...args: any[]) => mockFetchThreadByUser(...args),
  sendMessage: (...args: any[]) => mockSendMessage(...args),
  deleteMessage: (...args: any[]) => mockDeleteMessage(...args),
  deleteThread: (...args: any[]) => mockDeleteThread(...args),
  markThreadRead: (...args: any[]) => mockMarkThreadRead(...args),
  fetchUnreadCount: (...args: any[]) => mockFetchUnreadCount(...args),
}));

jest.mock('@/utils/logger', () => ({
  devError: jest.fn(),
}));

import {
  useThreads,
  useThreadMessages,
  useSendMessage,
  useDeleteMessage,
  useDeleteThread,
  useAvailableUsers,
  useThreadByUser,
  useMarkThreadRead,
  usePrivateDialogReadGate,
  useUnreadCount,
} from '@/hooks/useMessages';

const mockAuth = { authReady: true, isAuthenticated: true, userId: 'A' as string | null };
let mockGeneration = 0;
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((selector: (state: typeof mockAuth) => unknown) => selector(mockAuth), { getState: () => mockAuth, subscribe: () => () => {} }),
  getAuthSessionGeneration: () => mockGeneration,
}));
beforeEach(() => { mockAuth.userId = 'A'; mockAuth.isAuthenticated = true; mockGeneration = 0; });

// ---- Fixtures ----

const THREAD_1 = {
  id: 1,
  participants: [1, 2],
  created_at: '2024-01-01T00:00:00Z',
  last_message_created_at: '2024-06-15T14:30:00Z',
};

const THREAD_2 = {
  id: 2,
  participants: [1, 3],
  created_at: '2024-01-02T00:00:00Z',
  last_message_created_at: '2024-06-14T10:00:00Z',
};

const MSG_1 = { id: 1, thread: 1, sender: 1, text: 'Hi', created_at: '2024-06-15T10:00:00Z' };
const MSG_2 = { id: 2, thread: 1, sender: 2, text: 'Hello', created_at: '2024-06-15T10:01:00Z' };

const PAGINATED_MESSAGES = {
  count: 2,
  next: null,
  previous: null,
  results: [MSG_1, MSG_2],
};

function changes(cursor: string, messages = [MSG_1, MSG_2], removed_ids: number[] = [], has_more = false) {
  return { cursor, messages, removed_ids, has_more };
}

function newestMessages(count: number, thread = 1) {
  return Array.from({ length: count }, (_, i) => ({ ...MSG_1, thread, id: count - i }));
}

async function advance(ms: number) {
  await act(async () => { await jest.advanceTimersByTimeAsync(ms); });
}

const USER_1 = { id: 1, first_name: 'John', last_name: 'Doe', avatar: null, user: 10 };

// ---- Tests ----

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('personal thread archive folder', () => {
  const thread = {...THREAD_1, trip_id:null, unread_count:3, last_message_preview:{text:'Hello',sender_id:2,is_deleted:false}};
  beforeEach(() => {
    jest.clearAllMocks(); mockAuth.userId='1';
  });
  afterEach(()=>{ mockFetchMessageThreads.mockReset(); mockSetMessageThreadArchived.mockReset(); mockFetchMessageChanges.mockReset(); });
  it('moves server-authoritative thread, reopens archive, restores same id and preview', async () => {
    let archived=false;
    mockFetchMessageThreads.mockImplementation((_signal,_guard,_owner,folder) =>
      Promise.resolve((folder==='archive')===archived ? [thread] : []));
    mockSetMessageThreadArchived.mockImplementation(async (id,value,guard,owner) => {
      guard(); expect(id).toBe(1); expect(owner).toBe('1'); archived=value;
    });
    const first=await renderHook(() => useThreads(true,false,undefined,'inbox'));
    await waitFor(()=>expect(first.result.current.threads).toEqual([thread]));
    await act(async()=>{expect(await first.result.current.archiveThread(1)).toBe('accepted')});
    await waitFor(()=>expect(first.result.current.threads).toEqual([]));
    await first.unmount();
    const second=await renderHook(() => useThreads(true,false,undefined,'archive'));
    await waitFor(()=>expect(second.result.current.threads).toEqual([thread]));
    mockFetchMessageChanges.mockResolvedValueOnce(changes('archive-checkpoint'));
    const history=await renderHook(()=>useThreadMessages(second.result.current.threads[0].id,false,'1'));
    await waitFor(()=>expect(history.result.current.messages).toEqual([MSG_1,MSG_2]));
    await history.unmount();
    await act(async()=>{expect(await second.result.current.archiveThread(1)).toBe('accepted')});
    await waitFor(()=>expect(second.result.current.threads).toEqual([]));
    await second.unmount();
    const third=await renderHook(() => useThreads(true,false,undefined,'inbox'));
    await waitFor(()=>expect(third.result.current.threads).toEqual([thread]));
    mockFetchMessageChanges.mockResolvedValueOnce(changes('restore-checkpoint'));
    const restored=await renderHook(()=>useThreadMessages(third.result.current.threads[0].id,false,'1'));
    await waitFor(()=>expect(restored.result.current.messages).toEqual([MSG_1,MSG_2]));
    await restored.unmount();
    expect(mockSetMessageThreadArchived.mock.calls.map(call=>call.slice(0,2))).toEqual([[1,true],[1,false]]);
  });
  it('does not send a foreign, trip or unconfirmed direct id; failed write retains row', async () => {
    mockFetchMessageThreads.mockResolvedValue([thread,{...thread,id:2,participants:[5,6]}, {...thread,id:3,trip_id:8}]);
    mockSetMessageThreadArchived.mockRejectedValueOnce(new Error('offline'));
    const {result}=await renderHook(()=>useThreads(true,false,undefined,'inbox'));
    await waitFor(()=>expect(result.current.threads).toHaveLength(2));
    await act(async()=>{
      expect(await result.current.archiveThread(2)).toBe('stale');
      expect(await result.current.archiveThread(3)).toBe('stale');
      expect(await result.current.archiveThread(9)).toBe('stale');
      expect(await result.current.archiveThread(1)).toBe('failed');
    });
    expect(result.current.threads).toHaveLength(2);
    expect(mockSetMessageThreadArchived).toHaveBeenCalledTimes(1);
  });
  it('accepts delayed PUT once even if current-folder refresh already excludes the row', async () => {
    mockFetchMessageThreads.mockResolvedValueOnce([thread]).mockResolvedValue([]);
    const pending=createDeferred<void>();
    mockSetMessageThreadArchived.mockImplementationOnce(async (_id,_value,dispatch,_owner,receipt)=>{
      dispatch(); await pending.promise; receipt();
    });
    const {result}=await renderHook(()=>useThreads(true,false,undefined,'inbox'));
    await waitFor(()=>expect(result.current.threads).toEqual([thread]));
    let move!:Promise<unknown>;
    await act(async()=>{move=result.current.archiveThread(1)});
    await act(async()=>{await result.current.refresh()});
    expect(result.current.threads).toEqual([]);
    await act(async()=>{pending.resolve();expect(await move).toBe('accepted')});
    expect(result.current.threads).toEqual([]);
    expect(mockSetMessageThreadArchived).toHaveBeenCalledTimes(1);
  });
  it.each(['folder','owner'])('rejects a stale %s receipt after ABA without publishing', async change => {
    mockFetchMessageThreads.mockResolvedValue([thread]);
    const pending=createDeferred<void>();
    mockSetMessageThreadArchived.mockReturnValueOnce(pending.promise);
    const {result,rerender}=await renderHook(({folder})=>useThreads(true,false,undefined,folder),{initialProps:{folder:'inbox' as 'inbox'|'archive'}});
    await waitFor(()=>expect(result.current.threads).toEqual([thread]));
    let operation!:Promise<unknown>;
    await act(async()=>{operation=result.current.archiveThread(1)});
    if(change==='owner'){
      mockAuth.userId='2';mockGeneration++; await rerender({folder:'inbox'});
      mockAuth.userId='1';mockGeneration++; await rerender({folder:'inbox'});
    }else{ await rerender({folder:'archive'}); await rerender({folder:'inbox'}); }
    await waitFor(()=>expect(result.current.threads).toEqual([thread]));
    await act(async()=>{pending.resolve();expect(await operation).toBe('stale')});
    expect(result.current.threads).toEqual([thread]);
  });
});

describe('useThreads', () => {
  beforeEach(() => jest.clearAllMocks());

  it('loads threads on mount when enabled', async () => {
    const request = createDeferred<Array<typeof THREAD_1>>();
    mockFetchMessageThreads.mockReturnValueOnce(request.promise);

    const { result } = await renderHook(() => useThreads(true, false));

    expect(result.current.loading).toBe(true);

    await act(() => request.resolve([THREAD_1, THREAD_2]));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.threads).toHaveLength(2);
    expect(result.current.threads[0].id).toBe(1);
    expect(result.current.error).toBeNull();
    expect(mockFetchMessageThreads).toHaveBeenCalledTimes(1);
  });

  it('uses captured inbox owner and retires warm rows after mismatch without same-scope replay', async () => {
    mockFetchMessageThreads.mockResolvedValueOnce([THREAD_1]);
    const { result } = await renderHook(() => useThreads(true, false));
    await waitFor(() => expect(result.current.threads).toHaveLength(1));
    expect(mockFetchMessageThreads).toHaveBeenCalledWith(expect.anything(), expect.any(Function), 'A');
    mockFetchMessageThreads.mockRejectedValueOnce(new ApiError(409, 'Account changed', {code:'session_owner_mismatch'}));
    await act(async () => { await result.current.refresh(); });
    expect(result.current.accessDenied).toBe(true);
    expect(result.current.threads).toEqual([]);
    await act(async () => { await result.current.refresh(); });
    expect(mockFetchMessageThreads).toHaveBeenCalledTimes(2);
  });

  it('does not load when disabled', async () => {
    const { result } = await renderHook(() => useThreads(false, false));

    // Give it a tick
    await act(async () => {});

    expect(mockFetchMessageThreads).not.toHaveBeenCalled();
    expect(result.current.threads).toEqual([]);
  });

  it('sets error on failure', async () => {
    mockFetchMessageThreads.mockRejectedValueOnce(new Error('Network error'));

    const { result } = await renderHook(() => useThreads(true, false));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('Network error');
    expect(result.current.threads).toEqual([]);
  });

  // #2267: пустой `threads` до первого ответа — «ещё не знаем», а не «диалогов нет».
  it('reports loaded only after the first load settles — success, empty and error alike', async () => {
    const emptyRequest = createDeferred<Array<typeof THREAD_1>>();
    mockFetchMessageThreads.mockReturnValueOnce(emptyRequest.promise);
    const empty = await renderHook(() => useThreads(true, false));
    expect(empty.result.current.loaded).toBe(false);
    await act(() => emptyRequest.resolve([]));
    await waitFor(() => expect(empty.result.current.loaded).toBe(true));
    expect(empty.result.current.threads).toEqual([]);

    const failedRequest = createDeferred<Array<typeof THREAD_1>>();
    mockFetchMessageThreads.mockReturnValueOnce(failedRequest.promise);
    const failed = await renderHook(() => useThreads(true, false));
    expect(failed.result.current.loaded).toBe(false);
    await act(() => failedRequest.reject(new Error('Network error')));
    await waitFor(() => expect(failed.result.current.loaded).toBe(true));
    expect(failed.result.current.error).toBe('Network error');
  });

  it('stays not loaded while disabled, then loads once enabled', async () => {
    mockFetchMessageThreads.mockResolvedValueOnce([THREAD_1]);
    const { result, rerender } = await renderHook(({ enabled }: { enabled: boolean }) => useThreads(enabled, false), {
      initialProps: { enabled: false },
    });

    await act(async () => {});
    expect(result.current).toMatchObject({ loaded: false, loading: false, threads: [] });

    await rerender({ enabled: true });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.threads).toHaveLength(1);
  });

  it('refresh reloads data', async () => {
    mockFetchMessageThreads.mockResolvedValueOnce([THREAD_1]);

    const { result } = await renderHook(() => useThreads(true, false));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.threads).toHaveLength(1);

    mockFetchMessageThreads.mockResolvedValueOnce([THREAD_1, THREAD_2]);
    await act(async () => { await result.current.refresh(); });

    expect(result.current.threads).toHaveLength(2);
  });

  it('handles non-array response gracefully', async () => {
    mockFetchMessageThreads.mockResolvedValueOnce(null);

    const { result } = await renderHook(() => useThreads(true, false));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.threads).toEqual([]);
  });

  it('optimistically removes a thread and can roll it back in the original position', async () => {
    mockFetchMessageThreads.mockResolvedValueOnce([THREAD_1, THREAD_2]);

    const { result } = await renderHook(() => useThreads(true, false));
    await waitFor(() => expect(result.current.threads).toHaveLength(2));

    let rollback: () => void;
    await act(() => {
      rollback = result.current.optimisticRemove(THREAD_1.id);
    });
    expect(result.current.threads.map((thread) => thread.id)).toEqual([THREAD_2.id]);

    await act(() => rollback());
    expect(result.current.threads.map((thread) => thread.id)).toEqual([THREAD_1.id, THREAD_2.id]);
  });

  it('does not restore an optimistically deleted thread from a stale refresh response', async () => {
    mockFetchMessageThreads.mockResolvedValueOnce([THREAD_1, THREAD_2]);
    const { result } = await renderHook(() => useThreads(true, false));
    await waitFor(() => expect(result.current.threads).toHaveLength(2));

    let resolveRefresh: (threads: Array<typeof THREAD_1>) => void = () => undefined;
    mockFetchMessageThreads.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRefresh = resolve;
      })
    );

    let refreshPromise: Promise<void>;
    await act(() => {
      refreshPromise = result.current.refresh();
      result.current.optimisticRemove(THREAD_1.id);
    });

    await act(async () => {
      resolveRefresh([THREAD_1, THREAD_2]);
      await refreshPromise!;
    });

    expect(result.current.threads.map((thread) => thread.id)).toEqual([THREAD_2.id]);
  });
});

describe('useThreadMessages', () => {
  beforeEach(() => jest.clearAllMocks());

  it('loads messages for a thread', async () => {
    mockFetchMessageChanges.mockResolvedValueOnce(changes('checkpoint'));

    const { result } = await renderHook(() => useThreadMessages(1, false, 'A'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.messages).toHaveLength(2);
    expect(result.current.hasMore).toBe(false);
    expect(mockFetchMessageChanges).toHaveBeenCalledWith(1, null, expect.any(AbortSignal), expect.any(Function), 'A');
  });

  it.each(['thread', 'owner'])('ignores late messages after changing %s', async (change) => {
    const first = createDeferred<ReturnType<typeof changes>>();
    const nextId = change === 'thread' ? 2 : 1;
    const currentPage = newestMessages(51, nextId);
    mockFetchMessageChanges.mockReturnValueOnce(first.promise).mockResolvedValueOnce(changes('current', currentPage));

    const { result, rerender } = await renderHook(
      ({ id, owner }) => useThreadMessages(id, false, owner),
      { initialProps: { id: 1, owner: 'A' } },
    );
    const oldSignal = mockFetchMessageChanges.mock.calls[0][2] as AbortSignal;
    if (change === 'owner') { mockAuth.userId = 'B'; mockGeneration++; }
    await rerender({ id: nextId, owner: change === 'owner' ? 'B' : 'A' });
    await waitFor(() => expect(result.current.messages).toEqual(currentPage.slice(0, 50)));
    expect(oldSignal.aborted).toBe(true);

    await act(async () => first.resolve(changes('stale')));
    expect(result.current.messages).toEqual(currentPage.slice(0, 50));
    expect(result.current.hasMore).toBe(true);
    expect(result.current.loading).toBe(false);

    mockFetchMessageChanges.mockResolvedValueOnce(changes('current', []));
    mockFetchMessages.mockResolvedValueOnce({ ...PAGINATED_MESSAGES, results: [] });
    await act(async () => result.current.loadMore());
    expect(mockFetchMessages).toHaveBeenLastCalledWith(nextId, 2, 50, expect.any(AbortSignal), expect.any(Function), change === 'owner' ? 'B' : 'A');
  });

  it('lets explicit pagination preempt a pending poll', async () => {
    jest.useFakeTimers();
    const poll = createDeferred<ReturnType<typeof changes>>();
    const newest = newestMessages(51);
    const older = { ...MSG_1, id: 999 };
    mockFetchMessageChanges.mockResolvedValueOnce(changes('start', newest)).mockReturnValueOnce(poll.promise)
      .mockResolvedValueOnce(changes('start', []));
    mockFetchMessages.mockResolvedValueOnce({ ...PAGINATED_MESSAGES, results: [newest[50], older] });

    try {
      const { result, unmount } = await renderHook(() => useThreadMessages(1, true, 'A'));
      await advance(10_000);
      const pollSignal = mockFetchMessageChanges.mock.calls[1][2] as AbortSignal;
      await act(async () => result.current.loadMore());
      expect(pollSignal.aborted).toBe(true);
      expect(mockFetchMessages).toHaveBeenLastCalledWith(1, 2, 50, expect.any(AbortSignal), expect.any(Function), 'A');
      await act(async () => poll.resolve(changes('stale', [{ ...MSG_1, id: 1000 }])));
      expect(result.current.messages.map((m) => m.id).sort((a, b) => a - b)).toEqual([
        ...newest.map((m) => m.id).reverse(), older.id,
      ]);
      await unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not load for null threadId', async () => {
    const { result } = await renderHook(() => useThreadMessages(null, false, 'A'));

    await act(async () => {});

    expect(mockFetchMessageChanges).not.toHaveBeenCalled();
    expect(mockFetchMessages).not.toHaveBeenCalled();
    expect(result.current.messages).toEqual([]);
  });

  it('does not load for virtual thread (id < 0)', async () => {
    const { result } = await renderHook(() => useThreadMessages(-1, false, 'A'));

    await act(async () => {});

    expect(mockFetchMessageChanges).not.toHaveBeenCalled();
    expect(mockFetchMessages).not.toHaveBeenCalled();
    expect(result.current.messages).toEqual([]);
  });

  it('reports failed initial history, retries the actual initial read and permits successful empty', async () => {
    mockFetchMessageChanges.mockRejectedValueOnce(new ApiError(503, 'synthetic unavailable'))
      .mockResolvedValueOnce(changes('empty', []));
    const { result } = await renderHook(() => useThreadMessages(1, false, 'A'));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.messages).toEqual([]);
    expect(result.current.accessDenied).toBe(false);
    await act(async () => { await result.current.retryHistory(); });
    expect(result.current.error).toBeNull();
    expect(result.current.messages).toEqual([]);
  });

  it('keeps visible history on older page failure and retries that page explicitly', async () => {
    const newest = newestMessages(51);
    mockFetchMessageChanges.mockResolvedValueOnce(changes('start', newest))
      .mockResolvedValue(changes('start', []));
    mockFetchMessages.mockRejectedValueOnce(new ApiError(503, 'synthetic older page error'))
      .mockResolvedValueOnce({ ...PAGINATED_MESSAGES, results: [newest[50]], next: null });
    const { result } = await renderHook(() => useThreadMessages(1, false, 'A'));
    await waitFor(() => expect(result.current.messages).toHaveLength(50));
    await act(async () => { await result.current.loadMore(); });
    expect(result.current.error).toBeTruthy();
    expect(result.current.messages).toHaveLength(50);
    await act(async () => { await result.current.loadMore(); });
    expect(mockFetchMessages).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.retryHistory(); });
    expect(result.current.error).toBeNull();
    expect(result.current.messages).toHaveLength(51);
    expect(mockFetchMessages.mock.calls.map(([, page]) => page)).toEqual([2, 2]);
  });

  it('sets error on failure', async () => {
    mockFetchMessageChanges.mockRejectedValueOnce(new Error('Server error'));

    const { result } = await renderHook(() => useThreadMessages(1, false, 'A'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('Server error');
  });

  it('tracks hasMore from pagination', async () => {
    mockFetchMessageChanges.mockResolvedValueOnce(changes('start', newestMessages(51)));

    const { result } = await renderHook(() => useThreadMessages(1, false, 'A'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.hasMore).toBe(true);
  });

  it('clears messages when threadId changes to null', async () => {
    mockFetchMessageChanges.mockResolvedValueOnce(changes('checkpoint'));

    const { result, rerender } = await renderHook(
      ({ id }) => useThreadMessages(id, false, 'A'),
      { initialProps: { id: 1 as number | null } }
    );

    await waitFor(() => expect(result.current.messages).toHaveLength(2));

    await rerender({ id: null });

    await waitFor(() => expect(result.current.messages).toEqual([]));
  });

  it('optimisticRemove removes message from list immediately', async () => {
    mockFetchMessageChanges.mockResolvedValueOnce(changes('checkpoint'));

    const { result } = await renderHook(() => useThreadMessages(1, false, 'A'));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));

    await act(() => {
      result.current.optimisticRemove(1);
    });

    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0].id).toBe(2);
  });

  it('optimisticRemove rollback restores message', async () => {
    mockFetchMessageChanges.mockResolvedValueOnce(changes('checkpoint'));

    const { result } = await renderHook(() => useThreadMessages(1, false, 'A'));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));

    let rollback: () => void;
    await act(() => {
      rollback = result.current.optimisticRemove(1);
    });

    expect(result.current.messages).toHaveLength(1);

    await act(() => {
      rollback();
    });

    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages.find((m: any) => m.id === 1)).toBeTruthy();
  });
});

describe('useSendMessage', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sends message successfully', async () => {
    mockSendMessage.mockResolvedValueOnce({});

    const { result } = await renderHook(() => useSendMessage());

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.send([2], 'Hello!');
    });

    expect(success).toBe(true);
    expect(result.current.sending).toBe(false);
    expect(result.current.error).toBeNull();
    expect(mockSendMessage).toHaveBeenCalledWith({ participants: [2], text: 'Hello!' });
  });

  it('returns false and sets error on failure', async () => {
    mockSendMessage.mockRejectedValueOnce(new Error('Send failed'));

    const { result } = await renderHook(() => useSendMessage());

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.send([2], 'Hi');
    });

    expect(success).toBe(false);
    expect(result.current.error).toBe('Send failed');
  });

  it('sets sending=true during request', async () => {
    let resolvePromise: (v: any) => void;
    mockSendMessage.mockReturnValueOnce(new Promise(r => { resolvePromise = r; }));

    const { result } = await renderHook(() => useSendMessage());

    let sendPromise: Promise<boolean>;
    await act(() => {
      sendPromise = result.current.send([2], 'Test');
    });

    expect(result.current.sending).toBe(true);

    await act(async () => {
      resolvePromise!({});
      await sendPromise!;
    });

    expect(result.current.sending).toBe(false);
  });
});

describe('useDeleteMessage', () => {
  beforeEach(() => jest.clearAllMocks());

  it('deletes message successfully', async () => {
    mockDeleteMessage.mockResolvedValueOnce(null);

    const { result } = await renderHook(() => useDeleteMessage());

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.remove(5);
    });

    expect(success).toBe(true);
    expect(result.current.deleting).toBe(false);
    expect(mockDeleteMessage).toHaveBeenCalledWith(5);
  });

  it('returns false on failure', async () => {
    mockDeleteMessage.mockRejectedValueOnce(new Error('Delete failed'));

    const { result } = await renderHook(() => useDeleteMessage());

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.remove(5);
    });

    expect(success).toBe(false);
  });
});

describe('useDeleteThread', () => {
  beforeEach(() => jest.clearAllMocks());

  it('deletes a thread successfully', async () => {
    mockDeleteThread.mockResolvedValueOnce(null);
    const { result } = await renderHook(() => useDeleteThread());

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.remove(7);
    });

    expect(success).toBe(true);
    expect(result.current.deleting).toBe(false);
    expect(mockDeleteThread).toHaveBeenCalledWith(7);
  });

  it('reports failure so the screen can roll back its optimistic removal', async () => {
    mockDeleteThread.mockRejectedValueOnce(new Error('Delete failed'));
    const { result } = await renderHook(() => useDeleteThread());

    let success: boolean | undefined;
    await act(async () => {
      success = await result.current.remove(7);
    });

    expect(success).toBe(false);
  });
});

describe('useAvailableUsers', () => {
  beforeEach(() => jest.clearAllMocks());

  it('loads users when enabled', async () => {
    mockFetchAvailableUsers.mockResolvedValueOnce([USER_1]);

    const { result } = await renderHook(() => useAvailableUsers(true));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.users).toHaveLength(1);
    expect(result.current.users[0].first_name).toBe('John');
  });

  it('does not load when disabled', async () => {
    const { result } = await renderHook(() => useAvailableUsers(false));

    await act(async () => {});

    expect(mockFetchAvailableUsers).not.toHaveBeenCalled();
    expect(result.current.users).toEqual([]);
  });

  it('reports malformed non-array response as error', async () => {
    mockFetchAvailableUsers.mockResolvedValueOnce(null);

    const { result } = await renderHook(() => useAvailableUsers(true));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(true);
    expect(result.current.users).toEqual([]);
  });

  it('keeps waiting, failed and successful empty distinct on retry', async () => {
    let reject!: (error: Error) => void;
    mockFetchAvailableUsers.mockImplementationOnce(() => new Promise((_res, rej) => { reject = rej; }));
    const { result } = await renderHook(() => useAvailableUsers(true));
    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBe(false);
    await act(async () => reject(new Error('synthetic offline')));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe(true);
    mockFetchAvailableUsers.mockResolvedValueOnce([]);
    await act(async () => { await result.current.refresh(); });
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe(false);
    expect(result.current.users).toEqual([]);
  });

  it('cancels the old request when disabled and does not restore its users', async () => {
    let resolve!: (value: (typeof USER_1)[]) => void;
    mockFetchAvailableUsers.mockImplementationOnce(() => new Promise(res => { resolve = res; }));
    const { result, rerender } = await renderHook(({ enabled }) => useAvailableUsers(enabled), { initialProps: { enabled: true } });
    const signal = mockFetchAvailableUsers.mock.calls[0][0] as AbortSignal;
    await rerender({ enabled: false });
    expect(signal.aborted).toBe(true);
    await act(async () => resolve([USER_1]));
    expect(result.current.users).toEqual([]);
    expect(result.current.error).toBe(false);
  });

});

describe('useThreadByUser', () => {
  beforeEach(() => jest.clearAllMocks());

  it('finds existing thread', async () => {
    mockFetchThreadByUser.mockResolvedValueOnce({ thread_id: 42 });

    const { result } = await renderHook(() => useThreadByUser(10));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.threadId).toBe(42);
    expect(mockFetchThreadByUser).toHaveBeenCalledWith(10);
  });

  it('returns null when no thread exists', async () => {
    mockFetchThreadByUser.mockResolvedValueOnce({ thread_id: null });

    const { result } = await renderHook(() => useThreadByUser(10));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.threadId).toBeNull();
  });

  it('does not fetch when userId is null', async () => {
    const { result } = await renderHook(() => useThreadByUser(null));

    await act(async () => {});

    expect(mockFetchThreadByUser).not.toHaveBeenCalled();
    expect(result.current.threadId).toBeNull();
  });

  it('handles error gracefully', async () => {
    mockFetchThreadByUser.mockRejectedValueOnce(new Error('Not found'));

    const { result } = await renderHook(() => useThreadByUser(10));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.threadId).toBeNull();
  });
});

describe('useMarkThreadRead', () => {
  beforeEach(() => jest.clearAllMocks());

  it('calls markThreadRead API', async () => {
    mockMarkThreadRead.mockResolvedValueOnce(null);

    const { result } = await renderHook(() => useMarkThreadRead());

    await act(async () => {
      await result.current.mark(7);
    });

    expect(mockMarkThreadRead).toHaveBeenCalledWith(7, undefined, expect.any(Function), 'A');
  });

  it('does not dispatch retained mark-read after same-owner generation change', async () => {
    const { result, rerender } = await renderHook(() => useMarkThreadRead());
    const old = result.current.mark;
    mockGeneration += 1;
    await act(async () => { await old(7); });
    expect(mockMarkThreadRead).not.toHaveBeenCalled();
    await rerender();
    mockMarkThreadRead.mockResolvedValueOnce(null);
    await act(async () => { await result.current.mark(7); });
    expect(mockMarkThreadRead).toHaveBeenCalledWith(7, undefined, expect.any(Function), 'A');
  });

  it('publishes definitive read denial and refuses a second mark in the same scope', async () => {
    mockMarkThreadRead.mockRejectedValueOnce(new ApiError(409, 'Account changed', { code:'session_owner_mismatch' }));
    const { result } = await renderHook(() => useMarkThreadRead());
    await act(async () => { await result.current.mark(7); });
    expect(result.current.accessDenied).toBe(true);
    expect(result.current.isScopeCurrent()).toBe(false);
    await act(async () => { await result.current.mark(8); });
    expect(mockMarkThreadRead).toHaveBeenCalledTimes(1);
  });

  it('synchronously fences in-flight inbox and history transport when automatic mark is refused', async () => {
    const inbox = createDeferred<Array<typeof THREAD_1>>();
    const history = createDeferred<ReturnType<typeof changes>>();
    mockFetchMessageThreads.mockReturnValueOnce(inbox.promise);
    mockFetchMessageChanges.mockReturnValueOnce(history.promise);
    mockMarkThreadRead.mockRejectedValueOnce(new ApiError(409, 'Account changed', {code:'session_owner_mismatch'}));
    const { result } = await renderHook(() => {
      const gate = usePrivateDialogReadGate('A');
      return { threads: useThreads(true, false, gate), history: useThreadMessages(1, false, 'A', gate), read: useMarkThreadRead(gate) };
    });
    await waitFor(() => expect(mockFetchMessageThreads).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockFetchMessageChanges).toHaveBeenCalledTimes(1));
    const listGuard = mockFetchMessageThreads.mock.calls[0][1] as () => void;
    const historyGuard = mockFetchMessageChanges.mock.calls[0][3] as () => void;
    await act(async () => { await result.current.read.mark(7); });
    expect(listGuard).toThrow();
    expect(historyGuard).toThrow();
    await act(async () => { inbox.resolve([THREAD_1]); history.resolve(changes('stale')); });
    expect(result.current.threads.threads).toEqual([]);
    expect(result.current.history.messages).toEqual([]);
  });

  it('does not call API for virtual thread (id < 0)', async () => {
    const { result } = await renderHook(() => useMarkThreadRead());

    await act(async () => {
      await result.current.mark(-1);
    });

    expect(mockMarkThreadRead).not.toHaveBeenCalled();
  });

  it('handles error silently', async () => {
    mockMarkThreadRead.mockRejectedValueOnce(new Error('Server error'));

    const { result } = await renderHook(() => useMarkThreadRead());

    // Should not throw
    await act(async () => {
      await result.current.mark(7);
    });

    expect(mockMarkThreadRead).toHaveBeenCalledWith(7, undefined, expect.any(Function), 'A');
  });
});

describe('useUnreadCount (stubbed — backend not deployed)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 0 when enabled (stub)', async () => {
    mockFetchUnreadCount.mockResolvedValueOnce({ count: 0 });

    const { result } = await renderHook(() => useUnreadCount(true, false), {
      wrapper: createQueryWrapper().Wrapper,
    });

    await waitFor(() => expect(mockFetchUnreadCount).toHaveBeenCalled());

    expect(result.current.count).toBe(0);
  });

  it('does not load when disabled', async () => {
    const { result } = await renderHook(() => useUnreadCount(false, false), {
      wrapper: createQueryWrapper().Wrapper,
    });

    await act(async () => {});

    expect(mockFetchUnreadCount).not.toHaveBeenCalled();
    expect(result.current.count).toBe(0);
  });
});

describe('open conversation polling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    focusManager.setFocused(true);
  });
  afterEach(() => {
    focusManager.setFocused(undefined);
    jest.useRealTimers();
  });

  it('keeps ten quiet minutes under 30 background reads and never rereads message bodies', async () => {
    const firstPage = newestMessages(50);
    mockFetchMessageChanges.mockImplementation((_threadId, cursor) =>
      Promise.resolve(changes('checkpoint', cursor === null ? firstPage : [])));
    mockFetchMessageThreads.mockResolvedValue([THREAD_1]);
    const { result } = await renderHook(() => {
      useThreads();
      return useThreadMessages(1, true, 'A');
    });
    expect(result.current.messages).toHaveLength(50);
    expect(result.current.hasMore).toBe(false);
    mockFetchMessageThreads.mockClear();
    mockFetchMessageChanges.mockClear();
    await advance(600_000);
    const polls = mockFetchMessageChanges.mock.calls;
    const listReads = mockFetchMessageThreads.mock.calls.length;
    expect(polls.length).toBeGreaterThan(0);
    expect(listReads).toBeGreaterThan(0);
    expect(polls.length + listReads).toBeLessThanOrEqual(30);
    expect(polls.every(([, cursor]) => cursor === 'checkpoint')).toBe(true);
    expect(mockFetchMessages).not.toHaveBeenCalled();
    expect(result.current.messages).toHaveLength(50);
  });

  it('drains a missed page, merges by id, and returns to the fast interval on activity', async () => {
    const edited = { ...MSG_2, text: 'edited' };
    const incoming = { ...MSG_1, id: 3 };
    mockFetchMessageChanges
      .mockResolvedValueOnce(changes('start'))
      .mockResolvedValueOnce(changes('quiet', []))
      .mockResolvedValueOnce(changes('more', [edited], [MSG_1.id], true))
      .mockResolvedValueOnce(changes('done', [edited, incoming]))
      .mockResolvedValueOnce(changes('done', []));
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    await advance(10_000);
    await advance(19_999);
    expect(mockFetchMessageChanges).toHaveBeenCalledTimes(2);
    await advance(1);
    expect(mockFetchMessageChanges.mock.calls.map(([, cursor]) => cursor)).toEqual([null, 'start', 'quiet', 'more']);
    expect([...result.current.messages].sort((a, b) => a.id - b.id)).toEqual([edited, incoming]);
    await advance(10_000);
    expect(mockFetchMessageChanges).toHaveBeenLastCalledWith(1, 'done', expect.any(AbortSignal), expect.any(Function), 'A');
  });

  it.each(['route', 'application'])('catches up on return to the %s and after sending', async (source) => {
    mockFetchMessageChanges
      .mockResolvedValueOnce(changes('start'))
      .mockResolvedValueOnce(changes('quiet', []))
      .mockResolvedValueOnce(changes('returned', []))
      .mockResolvedValueOnce(changes('sent', [{ ...MSG_1, id: 3 }]))
      .mockResolvedValueOnce(changes('sent', []));
    const { result, rerender } = await renderHook(({ visible }) => useThreadMessages(1, visible, 'A'),
      { initialProps: { visible: true } });
    await advance(10_000);
    if (source === 'route') await rerender({ visible: false });
    else await act(() => focusManager.setFocused(false));
    await advance(120_000);
    expect(mockFetchMessageChanges).toHaveBeenCalledTimes(2);
    if (source === 'route') await rerender({ visible: true });
    else await act(() => focusManager.setFocused(true));
    expect(mockFetchMessageChanges).toHaveBeenLastCalledWith(1, 'quiet', expect.any(AbortSignal), expect.any(Function), 'A');
    await act(async () => result.current.refresh());
    expect(mockFetchMessageChanges).toHaveBeenLastCalledWith(1, 'returned', expect.any(AbortSignal), expect.any(Function), 'A');
    expect(result.current.messages.map((m) => m.id)).toContain(3);
    await advance(10_000);
    expect(mockFetchMessageChanges).toHaveBeenLastCalledWith(1, 'sent', expect.any(AbortSignal), expect.any(Function), 'A');
  });

  it('retries an interrupted catch-up from the last applied cursor', async () => {
    const incoming = { ...MSG_1, id: 3 };
    mockFetchMessageChanges.mockResolvedValueOnce(changes('start', [MSG_1]))
      .mockResolvedValueOnce(changes('next-page', [MSG_2], [], true))
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(changes('caught-up', [incoming]));
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    await advance(10_000);
    expect(result.current.messages).toEqual([MSG_1, MSG_2]);
    await act(async () => result.current.refresh());
    expect(mockFetchMessageChanges.mock.calls.map(([, cursor]) => cursor)).toEqual([null, 'start', 'next-page', 'next-page']);
    expect(result.current.messages).toEqual([MSG_1, MSG_2, incoming]);
  });

  it('evicts the old audience before a reset bootstrap resolves', async () => {
    const bootstrap = createDeferred<ReturnType<typeof changes>>();
    mockFetchMessageChanges.mockResolvedValueOnce(changes('start'))
      .mockRejectedValueOnce(new ApiError(409, 'Reset required', { code: 'reset_required' }))
      .mockReturnValueOnce(bootstrap.promise);
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    await advance(10_000);
    expect(result.current.messages).toEqual([]);
    expect(mockFetchMessageChanges).toHaveBeenLastCalledWith(1, null, expect.any(AbortSignal), expect.any(Function), 'A');
    await act(async () => bootstrap.resolve(changes('new-scope', [MSG_2])));
    expect(result.current.messages).toEqual([MSG_2]);
  });

  it.each([403, 404])('evicts cached messages and invalidates delete rollback on HTTP %i', async (status) => {
    mockFetchMessageChanges.mockResolvedValueOnce(changes('start'))
      .mockRejectedValueOnce(new ApiError(status, 'Unavailable'));
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    let rollback!: () => void;
    await act(() => { rollback = result.current.optimisticRemove(MSG_1.id); });
    await advance(10_000);
    await act(() => rollback());
    expect(result.current.messages).toEqual([]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.accessDenied).toBe(true);
    expect(mockFetchMessages).not.toHaveBeenCalled();
  });

  it('keeps shifted history when a deletion races the last numbered page', async () => {
    const all = newestMessages(52);
    const remaining = all.slice(1);
    mockFetchMessageChanges.mockResolvedValueOnce(changes('before', all.slice(0, 51)))
      .mockResolvedValueOnce(changes('after', [], [all[0].id]))
      .mockResolvedValue(changes('after', []));
    mockFetchMessages.mockImplementation((_thread, page) => Promise.resolve({
      results: remaining.slice((page - 1) * 50, page * 50),
      next: page === 1 ? 'next-page' : null,
    }));
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    await act(async () => result.current.loadMore());
    await act(async () => result.current.loadMore());
    expect(mockFetchMessages.mock.calls.map(([, page]) => page)).toEqual([2, 1, 2]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.messages.map((m) => m.id)).toEqual(remaining.map((m) => m.id));
  });

  it('recovers a signed cursor rejected after rotation', async () => {
    mockFetchMessageChanges.mockResolvedValueOnce(changes('expired'))
      .mockRejectedValueOnce(new ApiError(400, 'Invalid cursor', { cursor: 'Invalid cursor.' }))
      .mockResolvedValueOnce(changes('fresh', [MSG_2]));
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    await advance(10_000);
    expect(mockFetchMessageChanges.mock.calls.map(([, cursor]) => cursor)).toEqual([null, 'expired', null]);
    expect(result.current.messages).toEqual([MSG_2]);
  });

  it('continues polling after a transient outage while the screen stays foregrounded', async () => {
    mockFetchMessageChanges.mockResolvedValueOnce(changes('saved', []))
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(changes('online-again', [MSG_1]));
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    await advance(130_000);
    expect(result.current.messages).toEqual([MSG_1]);
  });

  it('pauses a multi-page catch-up when the app backgrounds', async () => {
    const pending = createDeferred<ReturnType<typeof changes>>();
    mockFetchMessageChanges.mockResolvedValueOnce(changes('start', [MSG_1]))
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(changes('done', [MSG_2]));
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    await advance(10_000);
    await act(() => focusManager.setFocused(false));
    await act(async () => pending.resolve(changes('middle', [], [], true)));
    expect(mockFetchMessageChanges).toHaveBeenCalledTimes(2);
    await act(() => focusManager.setFocused(true));
    expect(mockFetchMessageChanges.mock.calls.map(([, cursor]) => cursor)).toEqual([null, 'start', 'middle']);
    expect(result.current.messages).toEqual([MSG_1, MSG_2]);
  });

  it('refocus replaces a still-pending background poll', async () => {
    const previous = createDeferred<ReturnType<typeof changes>>();
    mockFetchMessageChanges.mockResolvedValueOnce(changes('here', [MSG_1]))
      .mockReturnValueOnce(previous.promise)
      .mockResolvedValueOnce(changes('returned', [MSG_2]));
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    await advance(10_000);
    const signal = mockFetchMessageChanges.mock.calls[1][2] as AbortSignal;
    await act(() => focusManager.setFocused(false));
    await act(() => focusManager.setFocused(true));
    expect(signal.aborted).toBe(true);
    await act(() => previous.resolve(changes('old', [], [MSG_1.id])));
    expect(result.current.messages).toEqual([MSG_1, MSG_2]);
  });

  it('recognizes the old route only on unsupported bootstrap and polls legacy pages adaptively', async () => {
    mockFetchMessageChanges.mockRejectedValueOnce(new ApiError(405, 'Method not allowed'));
    mockFetchMessages.mockResolvedValue(PAGINATED_MESSAGES);
    const { result } = await renderHook(() => useThreadMessages(1, true, 'A'));
    expect(result.current.messages).toEqual(PAGINATED_MESSAGES.results);
    await advance(30_000);
    expect(mockFetchMessageChanges).toHaveBeenCalledTimes(1);
    expect(mockFetchMessages).toHaveBeenCalledTimes(3);
    expect(mockFetchMessages).toHaveBeenLastCalledWith(1, 1, 50, expect.any(AbortSignal), expect.any(Function), 'A');
  });
});


it.each(['A', 'B'])('#4696 retires old retry and late history across publication of %s', async (winner) => {
  const pending = createDeferred<ReturnType<typeof changes>>();
  mockFetchMessageChanges.mockReturnValueOnce(pending.promise);
  const { result } = await renderHook(() => useThreadMessages(1, false, 'A'));
  await waitFor(() => expect(mockFetchMessageChanges).toHaveBeenCalledTimes(1));
  const retry = result.current.retryHistory;
  const guard = mockFetchMessageChanges.mock.calls[0][3] as () => void;
  mockAuth.userId = winner; mockGeneration++;
  expect(() => guard()).toThrow('Settings owner changed');
  await act(async () => { await retry(); pending.resolve(changes('stale')); });
  expect(mockFetchMessageChanges).toHaveBeenCalledTimes(1);
  expect(result.current.messages).toEqual([]);
});

it('#4696 never dispatches history without a verified owner', async () => {
  mockAuth.isAuthenticated = false; mockAuth.userId = null;
  const { result } = await renderHook(() => useThreadMessages(1, false, null));
  await act(async () => { await result.current.retryHistory(); });
  expect(mockFetchMessageChanges).not.toHaveBeenCalled();
  expect(mockFetchMessages).not.toHaveBeenCalled();
});


it('#4696 owner mismatch clears warm rows without cursor rebootstrap or automatic replay', async () => {
  jest.clearAllMocks();
  mockFetchMessageChanges.mockReset().mockResolvedValueOnce(changes('start'))
    .mockRejectedValueOnce(new ApiError(409, 'Account changed', {code:'session_owner_mismatch'}));
  const {result}=await renderHook(()=>useThreadMessages(1,false,'A'));
  await waitFor(()=>expect(result.current.messages).toHaveLength(2));
  await act(async()=>{await result.current.refresh()});
  expect(result.current.messages).toEqual([]);
  expect(result.current.accessDenied).toBe(true);
  await act(async()=>{await result.current.retryHistory()});
  expect(mockFetchMessageChanges).toHaveBeenCalledTimes(2);
  expect(mockFetchMessages).not.toHaveBeenCalled();
});
