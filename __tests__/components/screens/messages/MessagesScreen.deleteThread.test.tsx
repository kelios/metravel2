// #4237: отказ удаления диалога откатывает оптимистичное удаление и сообщает
// пользователю об ошибке; успех проходит молча.
import { act, render } from '@testing-library/react-native';

import MessagesScreen from '@/components/screens/messages/MessagesScreen';
import { i18n } from '@/i18n';
import { showToastMessage } from '@/utils/toast';

const mockRemoveThread = jest.fn<Promise<boolean>, [number | string]>();
const mockRollback = jest.fn();
const mockOptimisticRemove = jest.fn(() => mockRollback);
let mockThreadListProps: { onDeleteThread: (id: number) => Promise<void> | void } | null = null;

jest.mock('@/utils/toast', () => ({ showToastMessage: jest.fn(), showToast: jest.fn() }));
jest.mock('@/hooks/useWebHydrationGate', () => ({ useWebHydrationGate: () => true }));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true, authReady: true, userId: '1' }),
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
  useThreads: () => ({
    threads: [{ id: 7, participants: [1, 2], created_at: '2026-12-01T00:00:00Z', last_message_created_at: null, unread_count: 0 }],
    loading: false,
    loaded: true,
    error: null,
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
  useMarkThreadRead: () => ({ mark: jest.fn() }),
}));
jest.mock('@/api/messages', () => ({
  canDeleteMessageThread: () => true,
  fetchThreadByUser: jest.fn(),
  isDeadOrphanedMessageThread: () => false,
}));
jest.mock('@/components/messages/ThreadList', () => ({
  __esModule: true,
  default: (props: { onDeleteThread: (id: number) => Promise<void> | void }) => {
    mockThreadListProps = props;
    return null;
  },
}));
jest.mock('@/components/messages/ChatView', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/messages/NewConversationPicker', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: () => null }));

const toast = jest.mocked(showToastMessage);

describe('MessagesScreen — удаление диалога', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockThreadListProps = null;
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
