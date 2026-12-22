import { render, fireEvent } from '@testing-library/react-native';
import NewConversationPicker from '@/components/messages/NewConversationPicker';
import type { MessagingUser } from '@/api/messages';

const mockUsers: MessagingUser[] = [
    { id: 1, first_name: 'Иван', last_name: 'Петров', avatar: 'https://example.com/avatar1.jpg', user: 10, email: 'ivan@example.com', username: 'ivan-travel' },
    { id: 2, first_name: 'Мария', last_name: 'Сидорова', avatar: null, user: 20, email: 'maria@example.com', nickname: 'masha' },
    { id: 3, first_name: 'Алексей', last_name: null, avatar: null, user: 30, nick: 'alex-map' },
];

const defaultProps = {
    users: mockUsers,
    loading: false,
    onSelectUser: jest.fn(),
    onClose: jest.fn(),
};

describe('NewConversationPicker', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('renders header with title', async () => {
        const { getByText } = await render(<NewConversationPicker {...defaultProps} />);
        expect(getByText('Новый диалог')).toBeTruthy();
    });

    it('renders user list', async () => {
        const { getByText } = await render(<NewConversationPicker {...defaultProps} />);
        expect(getByText('Иван Петров')).toBeTruthy();
        expect(getByText('Мария Сидорова')).toBeTruthy();
        expect(getByText('Алексей')).toBeTruthy();
    });

    it('calls onSelectUser with correct userId when user pressed', async () => {
        const onSelectUser = jest.fn();
        const { getByLabelText } = await render(
            <NewConversationPicker {...defaultProps} onSelectUser={onSelectUser} />
        );
        await fireEvent.press(getByLabelText('Написать Иван Петров'));
        expect(onSelectUser).toHaveBeenCalledWith(10);
    });

    it('calls onClose when back button pressed', async () => {
        const onClose = jest.fn();
        const { getByLabelText } = await render(
            <NewConversationPicker {...defaultProps} onClose={onClose} />
        );
        await fireEvent.press(getByLabelText('Назад к списку диалогов'));
        expect(onClose).toHaveBeenCalled();
    });

    it('filters users by search query', async () => {
        const { getByLabelText, queryByText } = await render(
            <NewConversationPicker {...defaultProps} />
        );
        const searchInput = getByLabelText('Поиск пользователя');
        await fireEvent.changeText(searchInput, 'Мария');
        expect(queryByText('Мария Сидорова')).toBeTruthy();
        expect(queryByText('Иван Петров')).toBeNull();
    });

    it('filters users by email, username and nickname', async () => {
        const { getByLabelText, queryByText } = await render(
            <NewConversationPicker {...defaultProps} />
        );

        const searchInput = getByLabelText('Поиск пользователя');

        await fireEvent.changeText(searchInput, 'ivan@example.com');
        expect(queryByText('Иван Петров')).toBeTruthy();
        expect(queryByText('Мария Сидорова')).toBeNull();

        await fireEvent.changeText(searchInput, 'masha');
        expect(queryByText('Мария Сидорова')).toBeTruthy();
        expect(queryByText('Иван Петров')).toBeNull();

        await fireEvent.changeText(searchInput, 'alex-map');
        expect(queryByText('Алексей')).toBeTruthy();
        expect(queryByText('Мария Сидорова')).toBeNull();
    });

    it('shows empty state when no users match search', async () => {
        const { getByLabelText, getByText } = await render(
            <NewConversationPicker {...defaultProps} />
        );
        await fireEvent.changeText(getByLabelText('Поиск пользователя'), 'несуществующий');
        expect(getByText('Пользователи не найдены')).toBeTruthy();
    });

    it('shows loading then failed retry, never a false empty list', async () => {
        const onRetry = jest.fn();
        const ui = await render(<NewConversationPicker {...defaultProps} users={[]} loading onRetry={onRetry} />);
        expect(ui.getByText('Загружаем пользователей…')).toBeTruthy();
        expect(ui.queryByText('Нет доступных пользователей')).toBeNull();
        await ui.rerender(<NewConversationPicker {...defaultProps} users={[]} loading={false} error onRetry={onRetry} />);
        expect(ui.getByRole('alert')).toHaveTextContent('Не удалось загрузить пользователей');
        expect(ui.queryByText('Нет доступных пользователей')).toBeNull();
        await fireEvent.press(ui.getByRole('button', { name: 'Повторить' }));
        expect(onRetry).toHaveBeenCalledTimes(1);
        await ui.rerender(<NewConversationPicker {...defaultProps} users={[]} loading={false} />);
        expect(ui.getByText('Нет доступных пользователей')).toBeTruthy();
    });

    it('shows empty state when no users available', async () => {
        const { getByText } = await render(
            <NewConversationPicker {...defaultProps} users={[]} />
        );
        expect(getByText('Нет доступных пользователей')).toBeTruthy();
    });

    it('clears search when X button pressed', async () => {
        const { getByLabelText, getByText, queryByText } = await render(
            <NewConversationPicker {...defaultProps} />
        );
        await fireEvent.changeText(getByLabelText('Поиск пользователя'), 'Мария');
        expect(queryByText('Иван Петров')).toBeNull();
        await fireEvent.press(getByLabelText('Очистить поиск'));
        expect(getByText('Иван Петров')).toBeTruthy();
    });
});
