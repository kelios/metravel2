// #4237: отказ удаления диалога откатывает оптимистичное удаление и сообщает
// пользователю об ошибке; успех проходит молча.
import { act, render } from '@testing-library/react-native';

import MessagesScreen from '@/components/screens/messages/MessagesScreen';
import { i18n } from '@/i18n';
import type { MessageThread } from '@/api/messages';
import { showToastMessage } from '@/utils/toast';

const mockRemoveThread = jest.fn<Promise<boolean>, [number | string]>();
const mockRollback = jest.fn();
const mockOptimisticRemove = jest.fn(() => mockRollback);
let mockThreadListProps: {
  onDeleteThread: (id: number) => Promise<void> | void;
  onSelectThread: (thread: MessageThread) => void;
} | null = null;
let mockChatProps: { currentUserId: string | null; conversationKey?: string } | null = null;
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
  useLocalSearchParams: () => ({}),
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
    threads: [{ id: 7, participants: [1, 2], created_at: '2026-12-01T00:00:00Z', last_message_created_at: null, unread_count: 0 }],
    loading: false,
    loaded: true,
    error: null,
    scopeReady: true, accessDenied: mockInboxDenied, isScopeCurrent: mockCurrent,
    refresh: jest.fn(),
    setThreadUnreadCount: jest.fn(),
    optimisticRemove: mockOptimisticRemove,
  }),
  useThreadMessages: () => ({
    messages: [],
    loading: false,
    refresh: jest.fn(),
    hasMore: false,
    loadMore: jest.fn(),
    optimisticRemove: jest.fn(() => jest.fn()),
  }),
  useSendMessage: () => ({ send: jest.fn(), sending: false, error: null }),
  useDeleteMessage: () => ({ remove: jest.fn() }),
  useDeleteThread: () => ({ remove: mockRemoveThread, deleting: false }),
  useAvailableUsers: () => ({ users: [] }),
  useMarkThreadRead: () => ({ mark: jest.fn(), scopeReady: true, accessDenied: mockMarkDenied, isScopeCurrent: mockCurrent }),
}));
jest.mock('@/api/messages', () => ({
  canDeleteMessageThread: () => true,
  fetchThreadByUser: jest.fn(),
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
    return null;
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
    await i18n.changeLanguage('ru');
  });

  const deleteThread = async (id: number) => {
    await render(<MessagesScreen />);
    expect(mockThreadListProps).not.toBeNull();
    await act(async () => {
      await mockThreadListProps!.onDeleteThread(id);
    });
  };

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
    mockOwnerId = '1';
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
    mockOwnerId = '3';
    await rerender(<MessagesScreen />);
    const newOwner = await select(thread(46, [2, 3]));
    expect(newOwner.currentUserId).toBe('3');
    expect(newOwner.conversationKey).toBe('[null,[2]]');
  });

  it('does not render a private chat for authenticated state without an owner (#4687)', async () => {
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
    mockMarkDenied = false; mockInboxDenied = false; mockOwnerId = '1';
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
