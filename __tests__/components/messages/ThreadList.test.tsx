import { getOnlyHost } from '@/__tests__/helpers/hostQueries'
import { act, render, fireEvent, waitFor, within } from '@testing-library/react-native';
import { Alert, Platform, StyleSheet } from 'react-native';
import ThreadList from '@/components/messages/ThreadList';
import type { MessageThread } from '@/api/messages';
import * as imageOptimization from '@/utils/imageOptimization';
import { i18n } from '@/i18n';

jest.mock('@/utils/imageOptimization', () => ({
    ...jest.requireActual('@/utils/imageOptimization'),
    optimizeImageUrl: jest.fn(jest.requireActual('@/utils/imageOptimization').optimizeImageUrl),
}));

const mockThreads: MessageThread[] = [
    {
        id: 1,
        participants: [1, 2],
        created_at: '2024-01-01T00:00:00Z',
        last_message_created_at: '2024-06-15T14:30:00Z',
    },
    {
        id: 2,
        participants: [1, 3],
        created_at: '2024-01-02T00:00:00Z',
        last_message_created_at: '2024-06-14T10:00:00Z',
    },
];

const participantNames = new Map<number, string>([
    [2, 'Иван Петров'],
    [3, 'Мария Сидорова'],
]);

const participantAvatars = new Map<number, string | null>([
    [2, 'https://example.com/avatar1.jpg'],
    [3, null],
]);

const defaultProps = {
    threads: mockThreads,
    loading: false,
    error: null,
    currentUserId: '1',
    participantNames,
    participantAvatars,
    onSelectThread: jest.fn(),
    onRefresh: jest.fn(),
    showSearch: true,
};

describe('ThreadList', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it.each(['ru','be','uk','pl','en'])('shows separate localized archive and restore action in %s', async locale => {
        await act(async () => { await i18n.changeLanguage(locale); });
        try {
            const direct={...mockThreads[0],trip_id:null,unread_count:2};
            const trip={...mockThreads[1],trip_id:99,unread_count:0};
            const move=jest.fn(), deletion=jest.fn(), select=jest.fn();
            const view=await render(<ThreadList {...defaultProps} threads={[direct,trip]} folder="inbox"
                onArchiveThread={move} onDeleteThread={deletion} onSelectThread={select} />);
            const label=i18n.t('messages:archive.moveAction',{name:'Иван Петров'});
            expect(view.getByRole('button',{name:label})).toBeTruthy();
            expect(view.queryByTestId('thread-archive-2')).toBeNull();
            await fireEvent.press(view.getByRole('button',{name:label}));
            expect(move).toHaveBeenCalledWith(1);
            expect(deletion).not.toHaveBeenCalled();
            expect(select).not.toHaveBeenCalled();
            await view.rerender(<ThreadList {...defaultProps} threads={[direct]} folder="archive" onArchiveThread={move} />);
            await fireEvent.press(view.getByRole('button',{name:i18n.t('messages:archive.restoreAction',{name:'Иван Петров'})}));
            expect(move).toHaveBeenCalledTimes(2);
        } finally { await act(async()=>{await i18n.changeLanguage('ru')}); }
    });

    it.each(['ru', 'be', 'uk', 'pl', 'en'])('filters real unread dialogs and resets with locale %s', async locale => {
        await act(async () => { await i18n.changeLanguage(locale); });
        try {
            const read = { ...mockThreads[0], unread_count: 0 };
            const unread = { ...mockThreads[1], unread_count: 3 };
            const orphan = { ...mockThreads[0], id: 4, participants: [1], unread_count: 1, last_message_created_at: '2024-06-01T10:00:00Z' };
            const select = jest.fn();
            const deletion = jest.fn();
            const view = await render(<ThreadList {...defaultProps} threads={[read, unread, orphan]} onSelectThread={select} onDeleteThread={deletion} />);
            const all = i18n.t('sharedStatic:messages.threadFilter.all');
            const unreadLabel = i18n.t('sharedStatic:messages.threadFilter.unread');
            await fireEvent.press(view.getByRole('button', { name: `${unreadLabel} (2)` }));
            expect(view.queryByTestId('thread-item-1')).toBeNull();
            expect(view.getByTestId('thread-item-2')).toBeTruthy();
            expect(view.getByTestId('thread-item-4')).toBeTruthy();
            await fireEvent.changeText(view.getByLabelText(i18n.t('messages:components.messages.ThreadList.poisk_dialogov_8088fbb1')), 'Мария');
            expect(view.queryByTestId('thread-item-4')).toBeNull();
            expect(view.getByTestId('thread-item-2')).toBeTruthy();
            await view.rerender(<ThreadList {...defaultProps} threads={[read, { ...unread, unread_count: 0 }]} onSelectThread={select} onDeleteThread={deletion} />);
            expect(view.getByRole('button', { name: `${unreadLabel} (0)` })).toBeTruthy();
            expect(view.queryByTestId('thread-item-2')).toBeNull();
            await fireEvent.press(view.getByRole('button', { name: i18n.t('sharedStatic:messages.threadFilter.reset') }));
            expect(view.getByRole('button', { name: `${all} (2)` })).toBeTruthy();
            expect(view.getByTestId('thread-item-1')).toBeTruthy();
            expect(view.getByTestId('thread-item-2')).toBeTruthy();
            expect(view.queryByTestId('thread-item-4')).toBeNull();
            expect(select).not.toHaveBeenCalled();
            expect(deletion).not.toHaveBeenCalled();
            await view.unmount();
        } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
    });

    it.each([{ loading: true, error: null }, { loading: false, error: 'failure' }])('hides unknown zero counts on cold loading/error', async state => {
        const view = await render(<ThreadList {...defaultProps} threads={[]} {...state} />);
        const all = i18n.t('sharedStatic:messages.threadFilter.all');
        const unread = i18n.t('sharedStatic:messages.threadFilter.unread');
        expect(view.getByRole('button', { name: all })).toBeTruthy();
        expect(view.getByRole('button', { name: unread })).toBeTruthy();
        expect(view.queryByRole('button', { name: `${all} (0)` })).toBeNull();
        await view.rerender(<ThreadList {...defaultProps} threads={[]} />);
        expect(view.getByRole('button', { name: `${all} (0)` })).toBeTruthy();
        expect(view.getByRole('button', { name: `${unread} (0)` })).toBeTruthy();
    });

    it('renders thread list with participant names', async () => {
        const { getByText } = await render(<ThreadList {...defaultProps} />);
        expect(getByText('Иван Петров')).toBeTruthy();
        expect(getByText('Мария Сидорова')).toBeTruthy();
    });

    it('calls onSelectThread when thread is pressed', async () => {
        const onSelectThread = jest.fn();
        const { getByText } = await render(
            <ThreadList {...defaultProps} onSelectThread={onSelectThread} />
        );
        await fireEvent.press(getByText('Иван Петров'));
        expect(onSelectThread).toHaveBeenCalledWith(mockThreads[0]);
    });

    it('keeps an unchanged row memoized when another row is selected (#2284)', async () => {
        const optimize = imageOptimization.optimizeImageUrl as jest.Mock;
        const avatars = new Map([[2, 'https://example.com/a.jpg'], [3, 'https://example.com/b.jpg']]);
        const props = { ...defaultProps, participantAvatars: avatars, onDeleteThread: jest.fn() };
        const { rerender } = await render(<ThreadList {...props} />);
        optimize.mockClear();
        await rerender(<ThreadList {...props} selectedThreadId={1} />);
        expect(optimize.mock.calls.map(([url]) => url)).toEqual(['https://example.com/a.jpg']);
    });

    it('shows loading indicator when loading with no threads', async () => {
        const { queryByText } = await render(
            <ThreadList {...defaultProps} threads={[]} loading={true} />
        );
        expect(queryByText('Иван Петров')).toBeNull();
    });

    it('shows error state with retry button', async () => {
        const onRefresh = jest.fn();
        const { getByText, getByLabelText } = await render(
            <ThreadList {...defaultProps} error="Ошибка загрузки" onRefresh={onRefresh} />
        );
        expect(getByText('Ошибка загрузки')).toBeTruthy();
        await fireEvent.press(getByLabelText('Повторить'));
        expect(onRefresh).toHaveBeenCalled();
    });

    it('shows empty state when no threads', async () => {
        const { getByText } = await render(
            <ThreadList {...defaultProps} threads={[]} />
        );
        expect(getByText('Нет сообщений')).toBeTruthy();
    });

    it('shows new conversation button in empty state', async () => {
        const onNewConversation = jest.fn();
        const { getByTestId } = await render(
            <ThreadList {...defaultProps} threads={[]} onNewConversation={onNewConversation} />
        );
        await fireEvent.press(getByTestId('thread-list-empty-action'));
        expect(onNewConversation).toHaveBeenCalledTimes(1);
    });

    // #2267: «Новый диалог» — действие шапки панели рядом с поиском, а не первая
    // карточка списка той же формы, что строка диалога.
    describe('panel header (#2267)', () => {
        it('puts «Новый диалог» into the header next to the search, outside the thread rows', async () => {
            const onNewConversation = jest.fn();
            const { getByTestId, getByLabelText } = await render(
                <ThreadList {...defaultProps} onNewConversation={onNewConversation} />
            );

            const header = within(getByTestId('thread-list-header'));
            expect(header.getByLabelText('Поиск диалогов')).toBeTruthy();
            const button = header.getByTestId('thread-list-new-conversation');
            expect(button.props.accessibilityLabel).toBe('Новый диалог');
            // Единственный элемент с этой подписью: карточки-строки «Новый диалог» больше нет.
            expect(getByLabelText('Новый диалог')).toBe(button);
            for (const thread of mockThreads) {
                expect(within(getByTestId(`thread-item-${thread.id}`)).queryByLabelText('Новый диалог')).toBeNull();
            }

            await fireEvent.press(button);
            expect(onNewConversation).toHaveBeenCalledTimes(1);
        });

        it('keeps the header over the empty list and can leave the empty-state button to the screen', async () => {
            const { getByTestId, queryByTestId, getByText } = await render(
                <ThreadList {...defaultProps} threads={[]} onNewConversation={jest.fn()} hideEmptyStateAction />
            );

            expect(getByText('Нет сообщений')).toBeTruthy();
            expect(getByTestId('thread-list-new-conversation')).toBeTruthy();
            expect(queryByTestId('thread-list-empty-action')).toBeNull();
        });

        // Шапка — рамка панели: при открытии экрана загрузка сменяется списком, и
        // раньше поиск с кнопкой на это время снимались и монтировались заново.
        it('keeps the same header node across loading, list, empty and error states', async () => {
            const props = { ...defaultProps, onNewConversation: jest.fn() };
            const { getByTestId, queryByText, rerender } = await render(<ThreadList {...props} threads={[]} loading />);

            const button = getByTestId('thread-list-new-conversation');
            const search = within(getByTestId('thread-list-header')).getByLabelText('Поиск диалогов');
            expect(queryByText('Нет сообщений')).toBeNull();
            await fireEvent.changeText(search, 'Иван');

            const states = [
                <ThreadList key="list" {...props} />,
                <ThreadList key="empty" {...props} threads={[]} />,
                <ThreadList key="error" {...props} error="Ошибка загрузки" />,
                <ThreadList key="loading" {...props} threads={[]} loading />,
            ];
            for (const state of states) {
                // Один и тот же экземпляр: `key` у корня не меняется.
                await rerender(<ThreadList {...state.props} />);
                expect(getByTestId('thread-list-new-conversation')).toBe(button);
                const field = within(getByTestId('thread-list-header')).getByLabelText('Поиск диалогов');
                expect(field).toBe(search);
                expect(field.props.value).toBe('Иван');
            }
        });

        it('shows the loader, not «Нет сообщений», while the first load is pending', async () => {
            const { queryByText, queryByTestId } = await render(<ThreadList {...defaultProps} threads={[]} loading />);

            expect(queryByText('Нет сообщений')).toBeNull();
            expect(queryByTestId('thread-list-empty')).toBeNull();
        });

        it('renders no new-conversation button without a handler', async () => {
            const { queryByTestId } = await render(<ThreadList {...defaultProps} />);
            expect(queryByTestId('thread-list-new-conversation')).toBeNull();
        });

        it('gives the search clear control a 44px touch target', async () => {
            const { getByLabelText } = await render(<ThreadList {...defaultProps} />);
            await fireEvent.changeText(getByLabelText('Поиск диалогов'), 'Мария');

            expect(StyleSheet.flatten(getByLabelText('Очистить поиск').props.style)).toMatchObject({ width: 44, height: 44 });
        });
    });

    it('filters threads by search query', async () => {
        const { getByLabelText, queryByText } = await render(
            <ThreadList {...defaultProps} />
        );
        const searchInput = getByLabelText('Поиск диалогов');
        await fireEvent.changeText(searchInput, 'Мария');
        expect(queryByText('Мария Сидорова')).toBeTruthy();
        expect(queryByText('Иван Петров')).toBeNull();
    });

    it('includes participant name in accessibility label', async () => {
        const { getByLabelText } = await render(<ThreadList {...defaultProps} />);
        expect(getByLabelText('Диалог с Иван Петров')).toBeTruthy();
    });

    describe('safe preview composition (#2266)', () => {
        const own = { text: 'Маршрут через лес', sender_id: 1, is_deleted: false };
        const other = { text: 'Встретимся у озера', sender_id: 2, is_deleted: false };
        const withPreview = (preview: MessageThread['last_message_preview']): MessageThread => ({
            ...mockThreads[0], unread_count: 150, last_message_preview: preview,
        });

        it.each([
            [own, 'Вы: Маршрут через лес'],
            [other, 'Встретимся у озера'],
            [{ ...own, is_deleted: true }, 'Сообщение удалено'],
            [null, 'Нет сообщений'],
        ])('renders and announces the safe preview state %j', async (preview, text) => {
            const view = await render(<ThreadList {...defaultProps} threads={[withPreview(preview)]} />);
            expect(view.getByTestId('thread-preview-1').props.children).toBe(text);
            expect(view.getByLabelText(`Диалог с Иван Петров, 150 непрочитанных. ${text}`)).toBeTruthy();
            if (preview?.is_deleted) {
                expect(view.queryByText(preview.text)).toBeNull();
                expect(view.queryByLabelText(new RegExp(preview.text))).toBeNull();
            }
        });

        it('keeps old responses usable without claiming the conversation is empty', async () => {
            const view = await render(<ThreadList {...defaultProps} threads={[mockThreads[0]]} />);
            expect(view.queryByTestId('thread-preview-1')).toBeNull();
            expect(view.queryByText('Нет сообщений')).toBeNull();
            expect(view.getByLabelText('Диалог с Иван Петров')).toBeTruthy();
        });

        it.each(['invalid', '0', '-1', '1.5', 'Infinity', null])('keeps API text unchanged for invalid current-user id %s', async (currentUserId) => {
            const text = 'You: & <b>сообщение</b>';
            const view = await render(<ThreadList {...defaultProps} currentUserId={currentUserId} threads={[
                withPreview({ ...own, text }),
            ]} />);
            expect(view.getByTestId('thread-preview-1').props.children).toBe(text);
        });

        it('distinguishes similar names, searches names only and preserves selection/delete callbacks', async () => {
            const rows = [
                withPreview(own),
                { ...mockThreads[1], last_message_preview: other },
            ];
            const onSelectThread = jest.fn();
            const onDeleteThread = jest.fn();
            const view = await render(<ThreadList {...defaultProps} threads={rows}
                participantNames={new Map([[2, 'Julia Sauran'], [3, 'Julia Ivanova']])}
                onSelectThread={onSelectThread} onDeleteThread={onDeleteThread} />);
            expect(view.getByText('Вы: Маршрут через лес')).toBeTruthy();
            expect(view.getByText('Встретимся у озера')).toBeTruthy();
            await fireEvent.press(view.getByText('Встретимся у озера'));
            expect(onSelectThread).toHaveBeenCalledWith(rows[1]);
            await fireEvent.changeText(view.getByLabelText('Поиск диалогов'), 'озера');
            expect(view.queryByTestId('thread-item-2')).toBeNull();
            await fireEvent.changeText(view.getByLabelText('Поиск диалогов'), 'Ivanova');
            expect(view.queryByTestId('thread-item-1')).toBeNull();
            expect(view.getByTestId('thread-item-2')).toBeTruthy();
            await fireEvent(view.getByText('Julia Ivanova'), 'longPress');
            expect(onDeleteThread).not.toHaveBeenCalled();
        });

        it('offers no delete for a trip group chat (#security: DELETE is 403 for trip chats)', async () => {
            const rows: MessageThread[] = [mockThreads[0], { ...mockThreads[1], trip_id: 42 }];
            const onDeleteThread = jest.fn();
            const view = await render(<ThreadList {...defaultProps} threads={rows} onDeleteThread={onDeleteThread} />);
            const deleteActions = (testID: string) =>
                within(view.getByTestId(testID)).getAllByRole('button')
                    .flatMap((button) => (button.props.accessibilityActions ?? []) as unknown[]);
            expect(deleteActions('thread-item-1')).not.toHaveLength(0);
            expect(deleteActions('thread-item-2')).toHaveLength(0);
            const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
            try {
                await fireEvent(view.getByText('Мария Сидорова'), 'longPress');
                expect(alertSpy).not.toHaveBeenCalled();
                await fireEvent(view.getByText('Иван Петров'), 'longPress');
                expect(alertSpy).toHaveBeenCalledTimes(1);
            } finally {
                alertSpy.mockRestore();
            }
            expect(onDeleteThread).not.toHaveBeenCalled();
        });

        it('gives long text one meta line while preserving a full accessibility label', async () => {
            const text = 'М'.repeat(200);
            const view = await render(<ThreadList {...defaultProps} threads={[withPreview({ ...other, text })]} />);
            const preview = view.getByTestId('thread-preview-1');
            expect(preview.props.numberOfLines).toBe(1);
            expect(preview.props.ellipsizeMode).toBe('tail');
            expect(StyleSheet.flatten(preview.props.style)).toMatchObject({ flex: 1, minWidth: 0 });
            expect(view.getByLabelText(`Диалог с Иван Петров, 150 непрочитанных. ${text}`)).toBeTruthy();
            expect(view.getByText('99+')).toBeTruthy();
        });

        it('reacts to all five locale changes without new thread data or callback churn', async () => {
            const props = { ...defaultProps, threads: [
                withPreview(own),
                { ...withPreview({ ...own, is_deleted: true }), id: 2 },
                { ...withPreview(null), id: 3 },
            ] };
            const view = await render(<ThreadList {...props} />);
            try {
                for (const [locale, prefix, deleted, empty] of [
                    ['ru', 'Вы', 'Сообщение удалено', 'Нет сообщений'],
                    ['be', 'Вы', 'Паведамленне выдалена', 'Няма паведамленняў'],
                    ['uk', 'Ви', 'Повідомлення видалено', 'Немає повідомлень'],
                    ['pl', 'Ty', 'Wiadomość usunięta', 'Brak wiadomości'],
                    ['en', 'You', 'Message deleted', 'No messages'],
                ]) {
                    await act(async () => { await i18n.changeLanguage(locale); });
                    expect(view.getByTestId('thread-preview-1').props.children).toBe(`${prefix}: ${own.text}`);
                    expect(view.getByTestId('thread-preview-2').props.children).toBe(deleted);
                    expect(view.getByTestId('thread-preview-3').props.children).toBe(empty);
                }
            } finally {
                await view.unmount();
                await act(async () => { await i18n.changeLanguage('ru'); });
            }
        });
    });

    it('announces unread count and caps the visible badge at 99+', async () => {
        const unreadThread: MessageThread = {
            ...mockThreads[0],
            unread_count: 150,
        };
        const { getByLabelText, getByText } = await render(
            <ThreadList {...defaultProps} threads={[unreadThread]} />
        );

        expect(getByLabelText('Диалог с Иван Петров, 150 непрочитанных')).toBeTruthy();
        expect(getByText('99+')).toBeTruthy();
    });

    // #2264: имя собеседника — главный элемент строки. Постоянная корзина, шеврон,
    // дата и счётчик делили с ним одну линию и оставляли ему 62 px из 288.
    describe('thread row composition (#2264)', () => {
        const unread: MessageThread = { ...mockThreads[0], unread_count: 150 };

        it('keeps the name alone on its line: date and unread badge sit on the line below', async () => {
            const { getByTestId } = await render(
                <ThreadList {...defaultProps} threads={[unread]} onDeleteThread={jest.fn()} />
            );

            const name = getByTestId('thread-name-1');
            expect(name.props.numberOfLines).toBe(1);
            expect(name.props.children).toBe('Иван Петров');

            // Колонка текста: имя и под ним строка меты — больше ничего.
            const column = name.parent!;
            const lines = column.children;
            expect(lines).toHaveLength(2);
            expect(StyleSheet.flatten(column.props.style)).toMatchObject({ flex: 1, minWidth: 0 });
            expect(StyleSheet.flatten(column.props.style).flexDirection).toBeUndefined();

            const time = getByTestId('thread-time-1');
            const meta = time.parent!;
            expect(StyleSheet.flatten(meta.props.style)).toMatchObject({ flexDirection: 'row' });
            expect(within(meta).getByText('99+')).toBeTruthy();
            expect(within(meta).queryByText('Иван Петров')).toBeNull();
        });

        it('draws no chevron and no in-flow delete button', async () => {
            const originalPlatform = Platform.OS;
            Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });

            try {
                const { getByTestId, getByLabelText, queryAllByTestId } = await render(
                    <ThreadList {...defaultProps} onDeleteThread={jest.fn()} />
                );

                expect(queryAllByTestId('feather-chevron-right')).toHaveLength(0);

                // Кнопка удаления лежит поверх строки и в потоке ширину не занимает;
                // показывает её CSS по маркерам (app/global.css).
                const row = getByTestId('thread-item-1');
                expect(row.props.dataSet).toEqual({ threadRow: 'true', threadRowHasArchive: 'false', threadRowHasDelete: 'true' });
                const action = getOnlyHost(row, node => node.props.dataSet?.threadRowAction === 'true');
                expect(StyleSheet.flatten(action.props.style)).toMatchObject({ position: 'absolute' });
                expect(within(action).getByLabelText('Удалить диалог с Иван Петров')).toBeTruthy();
                expect(StyleSheet.flatten(getByLabelText('Удалить диалог с Иван Петров').props.style)).toMatchObject({
                    minWidth: 44,
                    minHeight: 44,
                });
                expect(getByTestId('thread-name-1').parent!.props.dataSet).toEqual({ threadRowText: 'true' });
            } finally {
                Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
            }
        });

        it.each(['ios', 'android'])('on %s renders no delete button: long press and a screen-reader action delete', async (os) => {
            const originalPlatform = Platform.OS;
            Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
            const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

            try {
                const { getByLabelText, queryByLabelText } = await render(
                    <ThreadList {...defaultProps} onDeleteThread={jest.fn()} />
                );

                expect(queryByLabelText('Удалить диалог с Иван Петров')).toBeNull();

                const row = getByLabelText('Диалог с Иван Петров');
                expect(row.props.accessibilityActions).toEqual([
                    { name: 'delete', label: 'Удалить диалог с Иван Петров' },
                ]);

                await fireEvent(row, 'longPress');
                expect(alertSpy).toHaveBeenCalledTimes(1);

                await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
                expect(alertSpy).toHaveBeenCalledTimes(1);
                await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
                expect(alertSpy).toHaveBeenCalledTimes(2);
            } finally {
                alertSpy.mockRestore();
                Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
            }
        });

        it('offers no delete path at all without a handler', async () => {
            const { getByLabelText, queryByLabelText } = await render(<ThreadList {...defaultProps} />);

            expect(queryByLabelText('Удалить диалог с Иван Петров')).toBeNull();
            expect(getByLabelText('Диалог с Иван Петров').props.accessibilityActions).toBeUndefined();
        });

        it('opens the web confirmation from a long press as well', async () => {
            const originalPlatform = Platform.OS;
            Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });

            try {
                const { getByLabelText, queryByLabelText } = await render(
                    <ThreadList {...defaultProps} onDeleteThread={jest.fn()} />
                );

                expect(queryByLabelText('Подтвердить удаление диалога')).toBeNull();
                await fireEvent(getByLabelText('Диалог с Иван Петров'), 'longPress');
                expect(StyleSheet.flatten(getByLabelText('Подтвердить удаление диалога').props.style)).toMatchObject({ minHeight: 44 });
                await fireEvent.press(getByLabelText('Отмена'));
                expect(queryByLabelText('Подтвердить удаление диалога')).toBeNull();
            } finally {
                Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
            }
        });
    });

    it('does not clip the delete tooltip at the web thread-card boundary', async () => {
        const originalPlatform = Platform.OS;
        Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });

        try {
            const { getByTestId } = await render(
                <ThreadList {...defaultProps} onDeleteThread={jest.fn()} />
            );

            expect(StyleSheet.flatten(getByTestId('thread-item-1').props.style)).toMatchObject({
                overflow: 'visible',
            });
        } finally {
            Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
        }
    });

    it('renders the web confirmation and confirms thread deletion', async () => {
        const originalPlatform = Platform.OS;
        Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
        const onDeleteThread = jest.fn();

        try {
            const { getByLabelText } = await render(
                <ThreadList {...defaultProps} onDeleteThread={onDeleteThread} />
            );

            await fireEvent.press(getByLabelText('Удалить диалог с Иван Петров'));
            await fireEvent.press(getByLabelText('Подтвердить удаление диалога'));

            expect(onDeleteThread).toHaveBeenCalledWith(1);
        } finally {
            Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
        }
    });

    it('uses the native destructive confirmation (confirmAction) before deleting a thread', async () => {
        const originalPlatform = Platform.OS;
        Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
        const onDeleteThread = jest.fn();
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

        try {
            const { getByLabelText } = await render(
                <ThreadList {...defaultProps} onDeleteThread={onDeleteThread} />
            );

            await fireEvent(getByLabelText('Диалог с Иван Петров'), 'longPress');
            expect(onDeleteThread).not.toHaveBeenCalled();
            expect(alertSpy).toHaveBeenCalledTimes(1);
            expect(alertSpy).toHaveBeenCalledWith(
                'Удалить диалог',
                'Вы уверены, что хотите удалить этот диалог?',
                expect.any(Array),
                expect.objectContaining({ cancelable: true }),
            );

            const buttons = alertSpy.mock.calls[0]?.[2];
            const destructiveButton = buttons?.find((button) => button.style === 'destructive');
            expect(destructiveButton?.text).toBe('Удалить');
            destructiveButton?.onPress?.();
            await waitFor(() => expect(onDeleteThread).toHaveBeenCalledWith(1));
        } finally {
            alertSpy.mockRestore();
            Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
        }
    });

    it('labels a persisted thread with no remaining peer as a deleted user', async () => {
        const orphanedThread: MessageThread = {
            ...mockThreads[0],
            participants: [1],
        };
        const { getByText, queryByText } = await render(
            <ThreadList
                {...defaultProps}
                threads={[orphanedThread]}
                participantNames={new Map()}
            />
        );

        expect(getByText('Удалённый пользователь')).toBeTruthy();
        expect(queryByText('Пользователь')).toBeNull();
    });

    // Regression (prod bug: list showed generic «Пользователь»): ThreadList has NO
    // way to resolve a name on its own — it relies entirely on participantNames.
    // The screen MUST populate that map for thread peers that are not in the
    // available-users list (it now merges resolved profiles). This test documents
    // the contract: a missing entry falls back to «Пользователь», so the gap is
    // never the component's to hide — it must be filled by the screen.
    it('falls back to «Пользователь» only when the name map lacks the peer', async () => {
        const { getByText, queryByText } = await render(
            <ThreadList
                {...defaultProps}
                threads={[mockThreads[0]]}
                participantNames={new Map()}
            />
        );
        expect(getByText('Пользователь')).toBeTruthy();
        expect(queryByText('Иван Петров')).toBeNull();

        // With the name provided (как теперь делает экран через mergedNames) — реальное имя.
        const { getByText: getByText2 } = await render(
            <ThreadList {...defaultProps} threads={[mockThreads[0]]} />
        );
        expect(getByText2('Иван Петров')).toBeTruthy();
    });
});
