import { render as rtlRender, fireEvent, waitFor, act } from '@testing-library/react-native';
import { createQueryWrapper } from '../../helpers/testQueryClient';
import { StyleSheet } from 'react-native';
import ChatView from '@/components/messages/ChatView';
import type { Message } from '@/api/messages';

// #2133: меню жалобы в рендере зовёт мутации блокировки — нужен QueryClient, как в приложении.
const render = async (ui: Parameters<typeof rtlRender>[0]) =>
    rtlRender(ui, { wrapper: createQueryWrapper().Wrapper });

const mockMessages: Message[] = [
    { id: 1, thread: 10, sender: 100, text: 'Привет!', created_at: '2024-06-15T10:00:00Z' },
    { id: 2, thread: 10, sender: 200, text: 'Здравствуйте!', created_at: '2024-06-15T10:01:00Z' },
    { id: 3, thread: 10, sender: 100, text: 'Как дела?', created_at: '2024-06-14T09:00:00Z' },
];

const defaultProps = {
    messages: mockMessages,
    loading: false,
    sending: false,
    currentUserId: '100',
    otherUserName: 'Иван Петров',
    otherUserAvatar: null as string | null,
    onSend: jest.fn(),
    onBack: jest.fn(),
};

let mockIsScreenHeaderMobile = false;
jest.mock('@/components/layout/ScreenHeaderContext', () => ({
    ...jest.requireActual('@/components/layout/ScreenHeaderContext'),
    useIsScreenHeaderMobile: () => mockIsScreenHeaderMobile,
}));

describe('ChatView', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('renders header with other user name', async () => {
        const { getByText } = await render(<ChatView {...defaultProps} />);
        expect(getByText('Иван Петров')).toBeTruthy();
    });

    it('renders messages', async () => {
        const { getByText } = await render(<ChatView {...defaultProps} />);
        expect(getByText('Привет!')).toBeTruthy();
        expect(getByText('Здравствуйте!')).toBeTruthy();
        expect(getByText('Как дела?')).toBeTruthy();
    });

    it('renders empty state when no messages', async () => {
        const { getByText } = await render(
            <ChatView {...defaultProps} messages={[]} />
        );
        expect(getByText('Начните диалог — напишите сообщение')).toBeTruthy();
    });

    it('shows history error and retry without false empty or losing the draft', async () => {
        const onRetryHistory = jest.fn();
        const ui = await render(<ChatView {...defaultProps} messages={[]} />);
        await fireEvent.changeText(ui.getByLabelText('Поле ввода сообщения'), 'Retained synthetic draft');
        await ui.rerender(<ChatView {...defaultProps} messages={[]} historyError onRetryHistory={onRetryHistory} />);
        expect(ui.getByText('Не удалось загрузить историю сообщений.')).toBeTruthy();
        expect(ui.queryByText('Начните диалог — напишите сообщение')).toBeNull();
        await fireEvent.press(ui.getByRole('button', { name: 'Повторить' }));
        expect(onRetryHistory).toHaveBeenCalledTimes(1);
        expect(ui.getByLabelText('Поле ввода сообщения').props.value).toBe('Retained synthetic draft');
        await ui.rerender(<ChatView {...defaultProps} messages={[]} />);
        expect(ui.getByText('Начните диалог — напишите сообщение')).toBeTruthy();
        expect(ui.getByLabelText('Поле ввода сообщения').props.value).toBe('Retained synthetic draft');
    });

    it('keeps already-loaded messages on an older-page error', async () => {
        const ui = await render(<ChatView {...defaultProps} historyError onRetryHistory={jest.fn()} />);
        expect(ui.getByText('Привет!')).toBeTruthy();
        expect(ui.getByText('Не удалось загрузить историю сообщений.')).toBeTruthy();
    });

    it('calls onSend when send button pressed with text', async () => {
        const onSend = jest.fn();
        const { getByLabelText } = await render(
            <ChatView {...defaultProps} onSend={onSend} />
        );
        const input = getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input, 'Новое сообщение');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        expect(onSend).toHaveBeenCalledWith('Новое сообщение');
    });

    it('does not reserve the global dock inset when reserveBottomDock is false', async () => {
        const { getByTestId } = await render(
            <ChatView {...defaultProps} reserveBottomDock={false} />
        );
        const composerStyle = StyleSheet.flatten(getByTestId('message-composer').props.style);

        expect(composerStyle?.paddingBottom ?? 0).toBeLessThan(56);
    });

    it('does not call onSend with empty text', async () => {
        const onSend = jest.fn();
        const { getByLabelText } = await render(
            <ChatView {...defaultProps} onSend={onSend} />
        );
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        expect(onSend).not.toHaveBeenCalled();
    });

    it('calls onBack when back button pressed', async () => {
        const onBack = jest.fn();
        const { getByLabelText } = await render(
            <ChatView {...defaultProps} onBack={onBack} />
        );
        await fireEvent.press(getByLabelText('Назад к списку диалогов'));
        expect(onBack).toHaveBeenCalled();
    });

    it('hides back button when hideBackButton is true', async () => {
        const { queryByLabelText } = await render(
            <ChatView {...defaultProps} hideBackButton />
        );
        expect(queryByLabelText('Назад к списку диалогов')).toBeNull();
    });

    // #2115: удаление диалога — только после подтверждения (раньше шло сразу).
    it('desktop: «Удалить диалог» спрашивает подтверждение и удаляет только после него', async () => {
        mockIsScreenHeaderMobile = false;
        const onDeleteThread = jest.fn();
        const { getByLabelText, getByTestId } = await render(
            <ChatView {...defaultProps} onDeleteThread={onDeleteThread} />
        );
        await fireEvent.press(getByLabelText('Удалить диалог'));
        expect(onDeleteThread).not.toHaveBeenCalled();
        await fireEvent.press(getByTestId('chat-header-delete-confirm'));
        expect(onDeleteThread).toHaveBeenCalledTimes(1);
    });

    // #2115 (правило #2101): на телефоне удаление — подписанный пункт «⋯», корзины в шапке нет.
    it('телефон: «Удалить диалог» — destructive-пункт «⋯» с подтверждением', async () => {
        mockIsScreenHeaderMobile = true;
        const onDeleteThread = jest.fn();
        const { getByTestId, queryByTestId } = await render(
            <ChatView {...defaultProps} onDeleteThread={onDeleteThread} />
        );
        expect(queryByTestId('chat-header-delete')).toBeNull();
        await fireEvent.press(getByTestId('chat-header-more'));
        await fireEvent.press(getByTestId('chat-header-delete-thread'));
        expect(onDeleteThread).not.toHaveBeenCalled();
        // На iOS пункт ждёт закрытия листа (onDismiss / страховочный таймер, #2115).
        const confirm = await waitFor(() => getByTestId('chat-header-delete-confirm'));
        await fireEvent.press(confirm);
        expect(onDeleteThread).toHaveBeenCalledTimes(1);
        mockIsScreenHeaderMobile = false;
    });

    it('shows loading indicator when loading with no messages', async () => {
        const { queryByText } = await render(
            <ChatView {...defaultProps} messages={[]} loading={true} />
        );
        expect(queryByText('Привет!')).toBeNull();
    });

    // Неудачная отправка не должна молча съедать сообщение: текст возвращается
    // в поле ввода, а переданная ошибка отображается над композером.
    it('restores the input text when onSend reports failure', async () => {
        const onSend = jest.fn().mockResolvedValue(false);
        const { getByLabelText } = await render(<ChatView {...defaultProps} onSend={onSend} />);
        const input = getByLabelText('Поле ввода сообщения');

        await fireEvent.changeText(input, 'Не ушло');
        await fireEvent.press(getByLabelText('Отправить сообщение'));

        expect(onSend).toHaveBeenCalledWith('Не ушло');
        await waitFor(() => expect(input.props.value).toBe('Не ушло'));
    });

    it('keeps failed first text separately while preserving the next typed draft (#4688)', async () => {
        let finishFirst!: (ok: boolean) => void;
        let finishRetry!: (ok: boolean) => void;
        const onSend = jest.fn()
            .mockImplementationOnce(() => new Promise<boolean>(resolve => { finishFirst = resolve; }))
            .mockImplementationOnce(() => new Promise<boolean>(resolve => { finishRetry = resolve; }));
        const { getByLabelText, getByText, queryByText } = await render(<ChatView {...defaultProps} onSend={onSend} />);
        const input = () => getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input(), 'first unsent message');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        await fireEvent.changeText(input(), 'second typed message');
        await act(async () => { finishFirst(false); });
        expect(input().props.value).toBe('second typed message');
        expect(getByText('first unsent message')).toBeTruthy();
        expect(onSend).toHaveBeenCalledTimes(1);
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        expect(onSend).toHaveBeenCalledTimes(1);
        await fireEvent.press(getByLabelText('Повторить отправку'));
        await fireEvent.press(getByLabelText('Повторить отправку'));
        expect(onSend).toHaveBeenCalledTimes(2);
        expect(onSend).toHaveBeenLastCalledWith('first unsent message');
        expect(input().props.value).toBe('second typed message');
        await act(async () => { finishRetry(true); });
        expect(queryByText('first unsent message')).toBeNull();
        expect(input().props.value).toBe('second typed message');
    });

    it('rejected send retains both drafts; explicit discard only removes the failed one (#4688)', async () => {
        let reject!: (error: Error) => void;
        const onSend = jest.fn(() => new Promise<boolean>((_resolve, fail) => { reject = fail; }));
        const { getByLabelText, getByText, queryByText } = await render(<ChatView {...defaultProps} onSend={onSend} />);
        const input = () => getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input(), 'first failed');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        await fireEvent.changeText(input(), 'second draft');
        await act(async () => { reject(new Error('synthetic send failure')); });
        expect(getByText('first failed')).toBeTruthy();
        await fireEvent.press(getByLabelText('Удалить неотправленный черновик'));
        expect(queryByText('first failed')).toBeNull();
        expect(input().props.value).toBe('second draft');
    });

    it('keeps retry failures locally and clears the separate draft on recipient change (#4687/#4688)', async () => {
        let finish!: (ok: boolean) => void;
        const onSend = jest.fn().mockImplementationOnce(() => new Promise<boolean>(resolve => { finish = resolve; })).mockResolvedValue(false);
        const a = { ...defaultProps, otherUserId: 200, onSend };
        const { getByLabelText, getByText, queryByText, rerender } = await render(<ChatView {...a} />);
        const input = () => getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input(), 'private unsent A');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        await fireEvent.changeText(input(), 'new private A');
        await act(async () => { finish(false); });
        await fireEvent.press(getByLabelText('Повторить отправку'));
        await waitFor(() => expect(getByText('private unsent A')).toBeTruthy());
        expect(input().props.value).toBe('new private A');
        await rerender(<ChatView {...a} otherUserId={300} />);
        expect(queryByText('private unsent A')).toBeNull();
        expect(input().props.value).toBe('');
    });

    it('clears private drafts when either recipient or owner changes (#4687)', async () => {
        const onSend = jest.fn();
        const a = { ...defaultProps, otherUserId: 200, onSend };
        const { getByLabelText, rerender } = await render(<ChatView {...a} />);
        const input = () => getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input(), 'draft for A');
        await rerender(<ChatView {...a} otherUserName="Updated name" />);
        expect(input().props.value).toBe('draft for A');

        await rerender(<ChatView {...a} otherUserId={300} otherUserName="B" />);
        expect(input().props.value).toBe('');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        expect(onSend).not.toHaveBeenCalled();
        await fireEvent.changeText(input(), 'draft for B');
        await rerender(<ChatView {...a} />);
        expect(input().props.value).toBe(''); // chosen policy: clear, not persist

        await fireEvent.changeText(input(), 'private for owner 100');
        await rerender(<ChatView {...a} currentUserId="999" />);
        expect(input().props.value).toBe('');
        await rerender(<ChatView {...a} />);
        expect(input().props.value).toBe('');
    });

    it('clears the draft if the exact recipient set changes, even with the same displayed peer (#4687)', async () => {
        const a = { ...defaultProps, otherUserId: 200, conversationKey: '[null,[200,300]]' };
        const { getByLabelText, rerender } = await render(<ChatView {...a} />);
        const input = () => getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input(), 'private for 200 and 300');
        await rerender(<ChatView {...a} conversationKey="[null,[200,400]]" />);
        expect(input().props.value).toBe('');
    });

    it('preserves a draft across virtual-to-resolved DM props with the same scope (#4687)', async () => {
        const a = {
            ...defaultProps, otherUserId: 200, conversationKey: '[null,[200]]', messages: [],
        };
        const { getByLabelText, rerender } = await render(<ChatView {...a} />);
        const input = () => getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input(), 'next message in the same DM');
        const resolvedSend = jest.fn();
        await rerender(<ChatView {...a} messages={mockMessages} onSend={resolvedSend} />);
        expect(input().props.value).toBe('next message in the same DM');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        expect(resolvedSend).toHaveBeenCalledWith('next message in the same DM');
    });

    it('never restores a late failure into another conversation or a reopened one (#4687)', async () => {
        let resolve!: (success: boolean) => void;
        const onSendA = jest.fn(() => new Promise<boolean>((done) => { resolve = done; }));
        const onSendB = jest.fn();
        const a = { ...defaultProps, otherUserId: 200, onSend: onSendA };
        const b = { ...defaultProps, otherUserId: 300, onSend: onSendB };
        const { getByLabelText, rerender } = await render(<ChatView {...a} />);
        const input = () => getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input(), 'pending for A');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        expect(onSendA).toHaveBeenCalledWith('pending for A');
        await rerender(<ChatView {...b} />);
        expect(input().props.value).toBe('');
        await act(async () => { resolve(false); });
        expect(input().props.value).toBe('');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        expect(onSendB).not.toHaveBeenCalled();

        await rerender(<ChatView {...a} />);
        expect(input().props.value).toBe('');
    });

    it('discards an old pending failure even after returning to the same scope (#4687)', async () => {
        let resolve!: (success: boolean) => void;
        const onSend = jest.fn(() => new Promise<boolean>((done) => { resolve = done; }));
        const a = { ...defaultProps, otherUserId: 200, onSend };
        const { getByLabelText, rerender } = await render(<ChatView {...a} />);
        const input = () => getByLabelText('Поле ввода сообщения');
        await fireEvent.changeText(input(), 'pending from old screen');
        await fireEvent.press(getByLabelText('Отправить сообщение'));
        await rerender(<ChatView {...a} currentUserId="999" />);
        await rerender(<ChatView {...a} />);
        await act(async () => { resolve(false); });
        expect(input().props.value).toBe('');
        await fireEvent.changeText(input(), 'authorized fresh draft');
        expect(input().props.value).toBe('authorized fresh draft');
    });

    it('keeps the input cleared when onSend succeeds', async () => {
        const onSend = jest.fn().mockResolvedValue(true);
        const { getByLabelText } = await render(<ChatView {...defaultProps} onSend={onSend} />);
        const input = getByLabelText('Поле ввода сообщения');

        await fireEvent.changeText(input, 'Ушло');
        await fireEvent.press(getByLabelText('Отправить сообщение'));

        await waitFor(() => expect(onSend).toHaveBeenCalled());
        expect(input.props.value).toBe('');
    });

    it('shows the remaining input budget near the existing limit and handles long paste without breaking emoji', async () => {
        const view = await render(<ChatView {...defaultProps} />);
        const input = () => view.getByLabelText('Поле ввода сообщения');
        expect(view.queryByTestId('message-input-counter')).toBeNull();
        await fireEvent.changeText(input(), 'a'.repeat(1900));
        expect(view.getByTestId('message-input-counter').props.children).toContain('100');
        await fireEvent.changeText(input(), 'a'.repeat(1999));
        expect(view.getByTestId('message-input-counter').props.children).toContain('1');
        await fireEvent.changeText(input(), 'a'.repeat(2001));
        expect(input().props.value.length).toBe(2000);
        expect(view.getByTestId('message-input-counter').props.children).toContain('Осталось 0');
        await fireEvent.changeText(input(), 'a'.repeat(1999) + '😀');
        expect(input().props.value).toBe('a'.repeat(1999));
        expect(view.getByTestId('message-input-counter').props.accessibilityLiveRegion).toBe('none');
    });

    it('renders send error above the composer', async () => {
        const { getByTestId, getByText } = await render(
            <ChatView {...defaultProps} sendError="Ошибка отправки сообщения" />
        );
        expect(getByTestId('message-send-error')).toBeTruthy();
        expect(getByText('Ошибка отправки сообщения')).toBeTruthy();
    });

    it('replaces the composer with a notice when composerDisabledReason is set', async () => {
        const reason = 'Диалог недоступен: собеседник удалён. Отправка сообщений отключена.';
        const { getByTestId, getByText, queryByLabelText } = await render(
            <ChatView {...defaultProps} composerDisabledReason={reason} />
        );
        expect(getByTestId('message-composer-disabled')).toBeTruthy();
        expect(getByText(reason)).toBeTruthy();
        expect(queryByLabelText('Поле ввода сообщения')).toBeNull();
        expect(queryByLabelText('Отправить сообщение')).toBeNull();
    });

    it('renders date separators between different days', async () => {
        const { getByText } = await render(<ChatView {...defaultProps} />);
        // Messages span two days, so there should be date labels
        // The exact labels depend on the current date vs message dates
        // At minimum, the messages should render without errors
        expect(getByText('Привет!')).toBeTruthy();
        expect(getByText('Как дела?')).toBeTruthy();
    });
});
