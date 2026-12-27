// #4237: отказ удаления диалога откатывает оптимистичное удаление и сообщает
// пользователю об ошибке; успех проходит молча.
import { act, render, waitFor } from '@testing-library/react-native';

import MessagesScreen from '@/components/screens/messages/MessagesScreen';
import { i18n } from '@/i18n';
import type { MessageThread } from '@/api/messages';
import { showToastMessage } from '@/utils/toast';

const mockRemoveThread = jest.fn<Promise<boolean>, [number | string]>();
const mockDeleteDispatch=jest.fn(async (guard?:()=>void)=>{guard?.()});
const mockRollback = jest.fn();
const mockOptimisticRemove = jest.fn(() => mockRollback);
let mockThreadListProps: {
  onDeleteThread: (id: number) => Promise<void> | void;
  onSelectThread: (thread: MessageThread) => void;
  onArchiveThread: (id: number) => Promise<void>;
} | null = null;
let mockChatProps: { currentUserId: string | null; conversationKey?: string; onSend: (text: string) => Promise<boolean>; onDeleteThread?: () => void } | null = null;
const mockThread:MessageThread={id:7,participants:[1,2],created_at:'2026-12-01T00:00:00Z',last_message_created_at:null,unread_count:0,trip_id:null};
let mockRows:MessageThread[]=[mockThread];
let mockParams:Record<string,string>={};
const mockArchiveThread=jest.fn();
const mockFetchThreadByUser=jest.fn();
const mockSend=jest.fn();
const mockRefreshThreads=jest.fn();
const mockHistoryThread=jest.fn();
let mockOwnerId: string | null = '1';
let mockMarkDenied = false;
let mockInboxDenied = false;
const mockCurrent = () => !mockMarkDenied && !mockInboxDenied;
const mockGate = { isCurrent: mockCurrent, isDenied: () => !mockCurrent(), deny: jest.fn() };

jest.mock('@/utils/toast', () => ({ showToastMessage: jest.fn(), showToast: jest.fn() }));
jest.mock('@/hooks/useWebHydrationGate', () => ({ useWebHydrationGate: () => true }));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true, authReady: true, userId: mockOwnerId }),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => false,
}));
jest.mock('@/hooks/useAndroidBackHandler', () => ({ useAndroidBackHandler: jest.fn() }));
jest.mock('@/hooks/useResponsive', () => ({ useResponsive: () => ({ isMobile: true }) }));
jest.mock('@/components/screens/messages/useMessagesViewportHeight', () => ({
  useMessagesViewportHeight: () => ({ screenRef: { current: null }, viewportHeight: null }),
}));
jest.mock('@/components/screens/messages/useThreadResolution', () => ({
  useThreadResolution: () => ({
    otherUserId: 2,
    mergedNames: {},
    mergedAvatars: {},
    otherUserName: 'Other',
    otherUserAvatar: null,
  }),
}));
jest.mock('@/hooks/useMessages', () => ({
  usePrivateDialogReadGate: () => mockGate,
  useThreads: () => ({
    threads: mockRows,
    loading: false,
    loaded: true,
    error: null,
    scopeReady: true, accessDenied: mockInboxDenied, isScopeCurrent: mockCurrent,
    refresh: mockRefreshThreads,
    archiveThread: mockArchiveThread, archivePending:false,
    setThreadUnreadCount: jest.fn(),
    optimisticRemove: mockOptimisticRemove,
  }),
  useThreadMessages: (id: number | null) => { mockHistoryThread(id); return ({
    messages: [],
    loading: false,
    refresh: jest.fn(),
    hasMore: false,
    loadMore: jest.fn(),
    optimisticRemove: jest.fn(() => jest.fn()),
  }); },
  useSendMessage: () => ({ send: mockSend, sending: false, error: null }),
  useDeleteMessage: () => ({ remove: jest.fn() }),
  useDeleteThread: () => ({ remove: async (id:number,guard?:()=>void)=>{try {await mockDeleteDispatch(guard);return await mockRemoveThread(id)} catch{return false}}, deleting: false }),
  useAvailableUsers: () => ({ users: [] }),
  useMarkThreadRead: () => ({ mark: jest.fn(), scopeReady: true, accessDenied: mockMarkDenied, isScopeCurrent: mockCurrent }),
}));
jest.mock('@/api/messages', () => ({
  canDeleteMessageThread: () => true,
  fetchThreadByUser: (...args:unknown[])=>mockFetchThreadByUser(...args),
  isDeadOrphanedMessageThread: () => false,
}));
jest.mock('@/components/messages/ThreadList', () => ({
  __esModule: true,
  default: (props: NonNullable<typeof mockThreadListProps>) => {
    mockThreadListProps = props;
    return null;
  },
}));
jest.mock('@/components/messages/ChatView', () => ({
  __esModule: true,
  default: (props: NonNullable<typeof mockChatProps>) => {
    mockChatProps = props;
    return require("react").createElement(require("react-native").View,{testID:"mock-chat"});
  },
}));
jest.mock('@/components/messages/NewConversationPicker', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: () => null }));

const toast = jest.mocked(showToastMessage);

describe('MessagesScreen — удаление диалога', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockThreadListProps = null;
    mockChatProps = null;
    mockOwnerId = '1'; mockMarkDenied = false; mockInboxDenied = false;
    mockRows=[mockThread]; mockParams={}; mockArchiveThread.mockReset(); mockFetchThreadByUser.mockReset(); mockSend.mockReset(); mockRefreshThreads.mockReset().mockResolvedValue(undefined); mockHistoryThread.mockClear(); mockDeleteDispatch.mockReset().mockImplementation(async guard=>{guard?.()});
    await i18n.changeLanguage('ru');
  });

  const deleteThread = async (id: number) => {
    await render(<MessagesScreen />);
    expect(mockThreadListProps).not.toBeNull();
    await act(async () => {
      await mockThreadListProps!.onDeleteThread(id);
    });
  };

  it('clears selected chat when folder poll removes it before accepted archive receipt, without false error', async()=>{
    let resolve!:(value:string)=>void;
    mockArchiveThread.mockReturnValueOnce(new Promise(r=>{resolve=r}));
    const view=await render(<MessagesScreen/>);
    await act(async()=>{mockThreadListProps!.onSelectThread(mockThread)});
    expect(view.getByTestId('mock-chat')).toBeTruthy();
    let pending!:Promise<void>;
    await act(async()=>{pending=mockThreadListProps!.onArchiveThread(7)});
    mockRows=[];
    await view.rerender(<MessagesScreen/>);
    expect(view.queryByTestId('mock-chat')).toBeNull();
    await act(async()=>{resolve('accepted');await pending});
    expect(view.queryByTestId('mock-chat')).toBeNull();
    expect(mockArchiveThread).toHaveBeenCalledTimes(1);expect(toast).not.toHaveBeenCalled();
  });

  it('does not open a stale by-user response after current-folder poll removes the id',async()=>{
    mockParams={userId:'2'};
    let resolve!:(value:unknown)=>void;
    mockFetchThreadByUser.mockReturnValueOnce(new Promise(r=>{resolve=r}));
    const view=await render(<MessagesScreen/>);
    await waitFor(()=>expect(mockFetchThreadByUser).toHaveBeenCalledTimes(1));
    mockRows=[];await view.rerender(<MessagesScreen/>);
    await act(async()=>{resolve({thread_id:7,thread:mockThread})});
    expect(view.queryByTestId('mock-chat')).toBeNull();
    expect(toast).toHaveBeenCalledTimes(1);
    mockRows=[mockThread];await view.rerender(<MessagesScreen/>);
    expect(view.queryByTestId('mock-chat')).toBeNull();
    expect(mockFetchThreadByUser).toHaveBeenCalledTimes(1);
  });

  it('keeps explicit virtual send until the new server id is reconciled by its list refresh',async()=>{
    mockParams={userId:'2'}; mockRows=[];
    mockFetchThreadByUser.mockResolvedValueOnce({thread_id:null,thread:null}).mockResolvedValueOnce({thread_id:8,thread:null});
    mockSend.mockResolvedValueOnce(true);
    let resolve!:()=>void;
    mockRefreshThreads.mockReturnValue(new Promise<void>(r=>{resolve=r}));
    const view=await render(<MessagesScreen/>);
    await waitFor(()=>expect(view.getByTestId('mock-chat')).toBeTruthy());
    await act(async()=>{expect(await mockChatProps!.onSend('hello')).toBe(true)});
    expect(view.getByTestId('mock-chat')).toBeTruthy();
    expect(mockHistoryThread).not.toHaveBeenCalledWith(8);
    expect(mockChatProps!.onDeleteThread).toBeUndefined();
    mockRows=[{...mockThread,id:8}];
    await view.rerender(<MessagesScreen/>);
    await act(async()=>{resolve()});
    expect(view.getByTestId('mock-chat')).toBeTruthy();
    expect(mockHistoryThread).toHaveBeenCalledWith(8);
  });

  it('retained send and delete confirmation cannot dispatch after current folder removes the row',async()=>{
    const view=await render(<MessagesScreen/>);
    const listDelete=mockThreadListProps!.onDeleteThread;
    await act(async()=>{mockThreadListProps!.onSelectThread(mockThread)});
    const sendOld=mockChatProps!.onSend, deleteOld=mockChatProps!.onDeleteThread;
    mockRows=[]; await view.rerender(<MessagesScreen/>);
    await act(async()=>{expect(await sendOld('stale')).toBe(false);await listDelete(7);deleteOld?.()});
    expect(mockSend).not.toHaveBeenCalled();expect(mockRemoveThread).not.toHaveBeenCalled();
    expect(view.queryByTestId('mock-chat')).toBeNull();
  });

  it('revalidates chat immediately before deferred send dispatch, not just at callback start',async()=>{
    const second={...mockThread,id:8,participants:[1,3]};mockRows=[mockThread,second];
    const view=await render(<MessagesScreen/>);const select=mockThreadListProps!.onSelectThread;
    await act(async()=>{select(mockThread)});
    let dispatch!:()=>void;
    mockSend.mockImplementationOnce((_ids,_text,guard)=>new Promise(resolve=>{dispatch=()=>{try{guard();resolve(true)}catch{resolve(false)}}}));
    let pending!:Promise<boolean>;
    await act(async()=>{pending=mockChatProps!.onSend('waiting')});
    await act(async()=>{select(second)});
    await act(async()=>{dispatch();expect(await pending).toBe(false)});
    expect(view.getByTestId('mock-chat')).toBeTruthy();
  });

  it('revalidates row immediately before deferred delete dispatch and never removes a moved row',async()=>{
    const view=await render(<MessagesScreen/>);
    let dispatch!:()=>void;
    mockDeleteDispatch.mockImplementationOnce(guard=>new Promise((resolve,reject)=>{dispatch=()=>{try{guard?.();resolve()}catch(e){reject(e)}}}));
    let pending!:Promise<void>|void;
    await act(async()=>{pending=mockThreadListProps!.onDeleteThread(7)});
    mockRows=[];await view.rerender(<MessagesScreen/>);
    await act(async()=>{dispatch();await pending});
    expect(mockOptimisticRemove).not.toHaveBeenCalled();expect(mockRemoveThread).not.toHaveBeenCalled();expect(toast).not.toHaveBeenCalled();
  });

  it('retained send cannot dispatch after selection ABA, even with same row object',async()=>{
    const second={...mockThread,id:8,participants:[1,3]};
    mockRows=[mockThread,second];
    const view=await render(<MessagesScreen/>);
    const select=mockThreadListProps!.onSelectThread;
    await act(async()=>{select(mockThread)});
    const oldSend=mockChatProps!.onSend;
    await act(async()=>{select(second)});
    await act(async()=>{select(mockThread)});
    await act(async()=>{expect(await oldSend('stale')).toBe(false)});
    expect(mockSend).not.toHaveBeenCalled();
    expect(view.getByTestId('mock-chat')).toBeTruthy();
  });

  it.each([
    {thread_id:-1,thread:null},
    {thread_id:'8',thread:null},
    {thread_id:8,thread:{...mockThread,id:9}},
    {thread_id:8,thread:{...mockThread,id:8,participants:[1,3]}},
    {thread_id:8,thread:{...mockThread,id:8,trip_id:99}},
    {thread_id:8,thread:null},
  ])('does not expose malformed, wrong or missing new-thread receipt %p',async receipt=>{
    mockParams={userId:'2'}; mockRows=[];
    mockFetchThreadByUser.mockResolvedValueOnce({thread_id:null,thread:null}).mockResolvedValueOnce(receipt);
    mockSend.mockResolvedValueOnce(true);
    const view=await render(<MessagesScreen/>);
    await waitFor(()=>expect(view.getByTestId('mock-chat')).toBeTruthy());
    await act(async()=>{expect(await mockChatProps!.onSend('hello')).toBe(true)});
    await waitFor(()=>expect(toast).toHaveBeenCalled());
    expect(mockHistoryThread).not.toHaveBeenCalledWith(8);
    expect(mockChatProps!.onDeleteThread).toBeUndefined();
  });

  it('refuses a correctly-shaped receipt when authoritative row has different participants',async()=>{
    mockParams={userId:'2'};mockRows=[];
    mockFetchThreadByUser.mockResolvedValueOnce({thread_id:null,thread:null}).mockResolvedValueOnce({thread_id:8,thread:null});
    mockSend.mockResolvedValueOnce(true);
    let resolve!:()=>void;
    mockRefreshThreads.mockReturnValue(new Promise<void>(r=>{resolve=r}));
    const view=await render(<MessagesScreen/>);
    await waitFor(()=>expect(view.getByTestId('mock-chat')).toBeTruthy());
    await act(async()=>{expect(await mockChatProps!.onSend('hello')).toBe(true)});
    mockRows=[{...mockThread,id:8,participants:[1,3]}];await view.rerender(<MessagesScreen/>);
    await act(async()=>{resolve()});
    expect(mockHistoryThread).not.toHaveBeenCalledWith(8);
    expect(mockChatProps!.onDeleteThread).toBeUndefined();
  });

  it('успешное удаление убирает диалог без сообщений и без отката', async () => {
    mockRemoveThread.mockResolvedValueOnce(true);

    await deleteThread(7);

    expect(mockOptimisticRemove).toHaveBeenCalledWith(7);
    expect(mockRemoveThread).toHaveBeenCalledWith(7);
    expect(mockRollback).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('отказ сервера возвращает диалог и показывает понятную ошибку', async () => {
    mockRemoveThread.mockResolvedValueOnce(false);

    await deleteThread(7);

    expect(mockRollback).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      type: 'error',
      text1: 'Не удалось удалить диалог. Попробуйте ещё раз.',
    }));
  });

  it('текст ошибки локализован', async () => {
    await i18n.changeLanguage('en');
    mockRemoveThread.mockResolvedValueOnce(false);

    await deleteThread(7);

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      text1: 'Could not delete the conversation. Please try again.',
    }));
  });
});


// #4687: real MessagesScreen supplies the complete conversation scope to ChatView,
// including identities that the displayed first peer cannot distinguish.
describe('MessagesScreen — draft scope', () => {
  beforeEach(async () => {
    mockThreadListProps = null;
    mockChatProps = null;
    mockOwnerId = '1'; mockParams={}; mockRows=[mockThread]; mockMarkDenied=false; mockInboxDenied=false;
    await i18n.changeLanguage('ru');
  });

  const thread = (id: number, participants: number[], trip_id: number | null = null): MessageThread => ({
    id, participants, trip_id, created_at: null, last_message_created_at: null, unread_count: 0,
  });

  const select = async (target: MessageThread) => {
    await act(async () => { mockThreadListProps!.onSelectThread(target); });
    return mockChatProps!;
  };

  it('uses the owner and full canonical recipients, with distinct trip scopes (#4687)', async () => {
    // Current-folder admission is now intentional. Supply the actual rows
    // before invoking their retained callbacks; virtual send is tested above.
    mockRows=[thread(-1,[1,2]),thread(42,[2,1]),thread(43,[3,1,2],99),thread(44,[1,2,3],100),thread(45,[1,2,4],99)];
    const { rerender } = await render(<MessagesScreen />);
    const initial = await select(thread(-1, [1, 2]));
    expect(initial.currentUserId).toBe('1');
    expect(initial.conversationKey).toBe('[null,[2]]');
    // Backend resolves a virtual DM to a real ID without changing its recipient.
    expect((await select(thread(42, [2, 1]))).conversationKey).toBe(initial.conversationKey);
    const tripA = await select(thread(43, [3, 1, 2], 99));
    expect(tripA.conversationKey).toBe('[99,[2,3]]');
    expect((await select(thread(44, [1, 2, 3], 100))).conversationKey).toBe('[100,[2,3]]');
    expect((await select(thread(45, [1, 2, 4], 99))).conversationKey).toBe('[99,[2,4]]');
    mockOwnerId = '3'; mockRows=[thread(46,[2,3])];
    await rerender(<MessagesScreen />);
    const newOwner = await select(thread(46, [2, 3]));
    expect(newOwner.currentUserId).toBe('3');
    expect(newOwner.conversationKey).toBe('[null,[2]]');
  });

  it('does not render a private chat for authenticated state without an owner (#4687)', async () => {
    mockRows=[thread(42,[1,2])];
    const { rerender, getByText, getAllByRole } = await render(<MessagesScreen />);
    expect(getAllByRole('header').filter(node => node.props['aria-level'] === 1)).toHaveLength(1);
    await select(thread(42, [1, 2]));
    expect(mockChatProps?.currentUserId).toBe('1');
    mockOwnerId = null;
    mockChatProps = null;
    mockThreadListProps = null;
    await rerender(<MessagesScreen />);
    expect(mockThreadListProps).toBeNull();
    expect(mockChatProps).toBeNull();
    expect(getByText('Войдите в аккаунт')).toBeTruthy();
    expect(getAllByRole('header').filter(node => node.props['aria-level'] === 1)).toHaveLength(1);
  });
});


it.each(['mark', 'inbox'] as const)('hides selected chat after definitive %s refusal and fences retained action', async kind => {
    mockMarkDenied = false; mockInboxDenied = false; mockOwnerId = '1'; mockParams={}; mockRows=[mockThread];
    const ui = await render(<MessagesScreen />);
    const actions = mockThreadListProps!;
    await act(async () => actions.onSelectThread({ id: 7, participants: [1, 2], created_at: null, last_message_created_at: null, unread_count: 0 }));
    expect(mockChatProps).not.toBeNull();
    mockChatProps = null; mockThreadListProps = null;
    if (kind === 'mark') mockMarkDenied = true; else mockInboxDenied = true;
    await ui.rerender(<MessagesScreen />);
    expect(mockChatProps).toBeNull();
    expect(mockThreadListProps).toBeNull();
    mockRemoveThread.mockClear();
    await act(async () => { await actions.onDeleteThread(7); });
    expect(mockRemoveThread).not.toHaveBeenCalled();
    mockMarkDenied = false; mockInboxDenied = false;
});
