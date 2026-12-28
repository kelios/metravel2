import { render as rtlRender, act, fireEvent, waitFor } from '@testing-library/react-native';
import { createQueryWrapper } from '../../helpers/testQueryClient';
import { Alert, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import MessageBubble from '@/components/messages/MessageBubble';
import type { Message } from '@/api/messages';

// #2133: меню жалобы в рендере зовёт мутации блокировки — нужен QueryClient, как в приложении.
const render = async (ui: Parameters<typeof rtlRender>[0]) =>
    rtlRender(ui, { wrapper: createQueryWrapper().Wrapper });

jest.mock('expo-clipboard', () => ({
    setStringAsync: jest.fn(),
}));

const baseMessage: Message = {
    id: 1,
    thread: 10,
    sender: 100,
    text: 'Hello world',
    created_at: new Date().toISOString(),
};

describe('MessageBubble', () => {
    it('renders message text', async () => {
        const { getByText } = await render(
            <MessageBubble message={baseMessage} isOwn={false} />
        );
        expect(getByText('Hello world')).toBeTruthy();
    });

    it('renders own message', async () => {
        const { getByText } = await render(
            <MessageBubble message={baseMessage} isOwn={true} />
        );
        expect(getByText('Hello world')).toBeTruthy();
    });

    it('renders system message', async () => {
        const sysMsg: Message = { ...baseMessage, text: 'System notification' };
        const { getByText } = await render(
            <MessageBubble message={sysMsg} isOwn={false} isSystem />
        );
        expect(getByText('System notification')).toBeTruthy();
    });

    it('lets touches on the timestamp reach the bubble background', async () => {
        const now = new Date();
        const msg: Message = { ...baseMessage, created_at: now.toISOString() };
        const { getByText } = await render(
            <MessageBubble message={msg} isOwn={false} />
        );
        expect(getByText(/\d{1,2}:\d{2}/).parent?.props.pointerEvents).toBe('none');
    });

    it('handles null created_at gracefully', async () => {
        const msg: Message = { ...baseMessage, created_at: null };
        const { getByText } = await render(
            <MessageBubble message={msg} isOwn={false} />
        );
        expect(getByText('Hello world')).toBeTruthy();
    });

    it('does not show actions by default', async () => {
        const { queryByLabelText } = await render(
            <MessageBubble message={baseMessage} isOwn={true} />
        );
        expect(queryByLabelText('Удалить сообщение')).toBeNull();
        expect(queryByLabelText('Копировать текст')).toBeNull();
    });

    it('opens copy actions via a separate accessible button without activating text selection', async () => {
        const ui = await render(<MessageBubble message={baseMessage} isOwn />);
        const button = ui.getByTestId('message-1-actions');
        expect(button.props.accessibilityLabel).toBe('Действия с сообщением');
        expect(ui.getByText('Hello world').props.selectable).toBe(true);
        await fireEvent.press(button);
        expect(ui.getByLabelText('Копировать текст')).toBeTruthy();
    });

    it('reports native copy only after confirmed completion and distinguishes false/rejection', async () => {
        const originalPlatform = Platform.OS;
        Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
        try {
            let resolve!: (value: boolean) => void;
            const copy = jest.mocked(Clipboard.setStringAsync);
            copy.mockImplementationOnce(() => new Promise(res => { resolve = res; }));
            const ui = await render(<MessageBubble message={baseMessage} isOwn />);
            await fireEvent.press(ui.getByTestId('message-1-actions'));
            await fireEvent.press(ui.getByLabelText('Копировать текст'));
            expect(copy).toHaveBeenCalledWith(baseMessage.text);
            expect(ui.queryByTestId('message-copy-result')).toBeNull();
            await act(async () => resolve(true));
            expect(ui.getByTestId('message-copy-result')).toHaveTextContent('Текст скопирован');
            copy.mockResolvedValueOnce(false);
            await fireEvent.press(ui.getByTestId('message-1-actions'));
            await fireEvent.press(ui.getByLabelText('Копировать текст'));
            expect(await ui.findByText('Не удалось скопировать. Попробуйте выделить текст вручную.')).toBeTruthy();
            copy.mockRejectedValueOnce(new Error('synthetic denied'));
            await fireEvent.press(ui.getByTestId('message-1-actions'));
            await fireEvent.press(ui.getByLabelText('Копировать текст'));
            expect(ui.getByTestId('message-copy-result').props.accessibilityLiveRegion).toBe('polite');
            expect(ui.queryByText('Текст скопирован')).toBeNull();
        } finally {
            Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
        }
    });

    it('reports web navigator clipboard rejection without exposing message contents in status', async () => {
        const originalPlatform = Platform.OS;
        const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        const writeText = jest.fn().mockRejectedValue(new Error('synthetic denied'));
        Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        try {
            const ui = await render(<MessageBubble message={baseMessage} isOwn />);
            await fireEvent.press(ui.getByTestId('message-1-actions'));
            await fireEvent.press(ui.getByLabelText('Копировать текст'));
            const warning = await ui.findByText('Не удалось скопировать. Попробуйте выделить текст вручную.');
            expect(warning.props.accessibilityRole).toBe('alert');
            expect(warning.props.children).not.toContain(baseMessage.text);
            expect(writeText).toHaveBeenCalledWith(baseMessage.text);
            expect(ui.queryByText('Текст скопирован')).toBeNull();
        } finally {
            if (original) Object.defineProperty(navigator, 'clipboard', original);
            else Reflect.deleteProperty(navigator, 'clipboard');
            Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
        }
    });

    it('renders explicit delete button for own message when onDelete is passed', async () => {
        const { getByLabelText } = await render(
            <MessageBubble message={baseMessage} isOwn={true} onDelete={jest.fn()} />
        );

        expect(getByLabelText('Удалить сообщение')).toBeTruthy();
    });

    it.each([true, false])('keeps long press on selectable text outside the menu (isOwn=%s)', async (isOwn) => {
        const ui = await render(<MessageBubble message={baseMessage} isOwn={isOwn} />);
        const text = ui.getByText(baseMessage.text);
        expect(text.props.selectable).toBe(true);
        await fireEvent(text, 'longPress');
        expect(ui.queryByText('Сообщение')).toBeNull();
        expect(ui.queryByLabelText('Копировать текст')).toBeNull();
    });

    // #2127: меню долгого нажатия — ActionListSheet на всех платформах, без Alert.alert.
    it('long press on own bubble background opens one sheet with Копировать and destructive Удалить', async () => {
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        const { getByTestId, getByText, getByLabelText, getAllByLabelText } = await render(
            <MessageBubble message={baseMessage} isOwn={true} onDelete={jest.fn()} />
        );
        expect(getAllByLabelText('Удалить сообщение')).toHaveLength(1);
        await fireEvent(getByTestId('message-bubble-pressable'), 'longPress');

        expect(getByText('Сообщение')).toBeTruthy();
        expect(getByLabelText('Копировать текст')).toBeTruthy();
        // кнопка в строке сообщения + destructive-пункт меню
        expect(getAllByLabelText('Удалить сообщение')).toHaveLength(2);
        expect(alertSpy).not.toHaveBeenCalled();
        alertSpy.mockRestore();
    });

    it('long press on incoming bubble background offers Копировать only', async () => {
        const { getByTestId, getByLabelText, queryByText } = await render(
            <MessageBubble message={baseMessage} isOwn={false} />
        );
        await fireEvent(getByTestId('message-bubble-pressable'), 'longPress');

        expect(getByLabelText('Копировать текст')).toBeTruthy();
        expect(queryByText('Удалить')).toBeNull();
    });

    it('native: «Удалить» из меню спрашивает через confirmAction и удаляет после подтверждения', async () => {
        const originalPlatform = Platform.OS;
        Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        const onDelete = jest.fn();
        try {
            const { getByText, getByLabelText } = await render(
                <MessageBubble message={baseMessage} isOwn={true} onDelete={onDelete} />
            );
            await fireEvent.press(getByLabelText('Удалить сообщение'));
            expect(onDelete).not.toHaveBeenCalled();
            expect(alertSpy).toHaveBeenCalledWith(
                'Удалить сообщение',
                expect.any(String),
                expect.any(Array),
                expect.objectContaining({ cancelable: true }),
            );
            const buttons = alertSpy.mock.calls[0]?.[2] as any[];
            buttons.find((b) => b.style === 'destructive')?.onPress?.();
            await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
            expect(getByText('Hello world')).toBeTruthy();
        } finally {
            alertSpy.mockRestore();
            Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
        }
    });
});
