import React from 'react';
import { Platform } from 'react-native';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@/api/misc', () => ({
    subscribeEmail: jest.fn(),
}));

const mockAuth = { isAuthenticated: false, userId: null as string | null };
// Подписка как у настоящего useAuth (стор): смена аккаунта перерисовывает форму
// без смены пропсов, иначе memo-компонент её не увидит.
const mockAuthStore = { version: 0, listeners: new Set<() => void>() };
jest.mock('@/stores/authStore', () => ({
    useAuthStore: { getState: () => mockAuth },
    getAuthSessionGeneration: () => mockAuthStore.version,
}));
jest.mock('@/context/AuthContext', () => {
    const { useSyncExternalStore } = jest.requireActual('react');
    return {
        useAuth: () => {
            useSyncExternalStore(
                (listener: () => void) => {
                    mockAuthStore.listeners.add(listener);
                    return () => mockAuthStore.listeners.delete(listener);
                },
                () => mockAuthStore.version,
            );
            return mockAuth;
        },
    };
});

async function switchAuth(next: { isAuthenticated: boolean; userId: string | null }) {
    await act(() => {
        Object.assign(mockAuth, next);
        mockAuthStore.version += 1;
        mockAuthStore.listeners.forEach((listener) => listener());
    });
}

jest.mock('@/api/emailSubscription', () => {
    const actual = jest.requireActual('@/api/emailSubscription');
    return {
        ...actual,
        fetchEmailSubscriptionStatus: jest.fn(),
        sendQuestToEmail: jest.fn(),
    };
});

jest.mock('@/utils/analytics', () => ({
    queueAnalyticsEvent: jest.fn(),
}));

jest.mock('@/utils/actionConsent', () => {
    const actual = jest.requireActual('@/utils/actionConsent');
    return { ...actual, recordActionConsent: jest.fn(() => Promise.resolve()) };
});

jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Link: ({ children, asChild, ...props }: any) => asChild ? children : React.createElement(Text, { ...props, accessibilityRole: 'link' }, children),
  };
});

import EmailSubscriptionForm from '@/components/common/EmailSubscriptionForm';
import { beginAuthPublication, resetAuthTransitionForTests } from '@/utils/authTransition';
import { subscribeEmail } from '@/api/misc';
import {
    fetchEmailSubscriptionStatus,
    NotSubscribedError,
    sendQuestToEmail,
} from '@/api/emailSubscription';
import { queryKeys } from '@/api/queryKeys';
import { queueAnalyticsEvent } from '@/utils/analytics';
import { EMAIL_SUBSCRIPTION_CONSENT, recordActionConsent } from '@/utils/actionConsent';

const mockedSubscribeEmail = subscribeEmail as jest.Mock;
const mockedQueueAnalyticsEvent = queueAnalyticsEvent as jest.Mock;
const mockedRecordActionConsent = recordActionConsent as jest.Mock;
const mockedFetchStatus = fetchEmailSubscriptionStatus as jest.Mock;
const mockedSendQuest = sendQuestToEmail as jest.Mock;

const QUEST_URL = 'https://metravel.by/quests/12/luxembourg-old-town';

async function renderForm(source = 'quest', pageUrl: string | null = QUEST_URL, accountDelivery = false) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const utils = await render(
        <QueryClientProvider client={queryClient}>
            <EmailSubscriptionForm source={source} pageUrl={pageUrl} accountDelivery={accountDelivery} />
        </QueryClientProvider>,
    );
    return { ...utils, queryClient };
}

async function submitValid(utils: Awaited<ReturnType<typeof renderForm>>) {
    await fireEvent.changeText(utils.getByLabelText(EMAIL_LABEL), 'reader@example.com');
    await fireEvent.press(utils.getByTestId('email-subscribe-consent'));
    await fireEvent.press(utils.getByLabelText(SUBMIT_LABEL));
}

const EMAIL_LABEL = 'Email для подписки на новые маршруты';
const SUBMIT_LABEL = 'Подписаться на рассылку новых маршрутов';

describe('EmailSubscriptionForm', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        resetAuthTransitionForTests();
        mockAuth.isAuthenticated = false;
        mockAuth.userId = null;
        mockedSubscribeEmail.mockResolvedValue({ ok: true, status: 'created' });
    });

    it('reports the native input column including its error and releases focus on unmount', async () => {
        const os = jest.replaceProperty(Platform, 'OS', 'android');
        const handlers = { onFocus: jest.fn(), onBlur: jest.fn(), onLayout: jest.fn() };
        try {
            const view = await render(
                <QueryClientProvider client={new QueryClient()}>
                    <EmailSubscriptionForm source="quest" pageUrl={QUEST_URL} nativeInputGroup={handlers} />
                </QueryClientProvider>,
            );
            const input = view.getByLabelText(EMAIL_LABEL);
            await fireEvent(input, 'focus');
            const group = handlers.onFocus.mock.calls[0][0];
            expect(group.measureInWindow).toEqual(expect.any(Function));
            await fireEvent.changeText(input, 'invalid');
            await fireEvent.press(view.getByTestId('email-subscribe-consent'));
            await fireEvent.press(view.getByLabelText(SUBMIT_LABEL));
            const error = view.getByText('Введите корректный email');
            expect(error.parent).toBe(input.parent);
            await fireEvent(error.parent!, 'layout', { nativeEvent: { layout: { height: 90 } } });
            expect(handlers.onLayout).toHaveBeenCalledWith(group);
            expect(handlers.onBlur).not.toHaveBeenCalled();
            await fireEvent(input, 'blur');
            expect(handlers.onBlur).toHaveBeenCalledWith(group);
            await fireEvent(input, 'focus');
            handlers.onBlur.mockClear();
            await view.unmount();
            expect(handlers.onBlur).toHaveBeenCalledWith(group);
        } finally { os.restore(); }
    });

    it('keeps web blur validation independent of native input group callbacks', async () => {
        const os = jest.replaceProperty(Platform, 'OS', 'web');
        const handlers = { onFocus: jest.fn(), onBlur: jest.fn(), onLayout: jest.fn() };
        try {
            const view = await render(
                <QueryClientProvider client={new QueryClient()}>
                    <EmailSubscriptionForm source="quest" pageUrl={QUEST_URL} nativeInputGroup={handlers} />
                </QueryClientProvider>,
            );
            const input = view.getByLabelText(EMAIL_LABEL);
            await fireEvent(input, 'focus');
            await fireEvent.changeText(input, 'invalid');
            await fireEvent(input, 'blur');
            expect(view.getByText('Введите корректный email')).toBeTruthy();
            await view.unmount();
            expect(handlers.onFocus).not.toHaveBeenCalled();
            expect(handlers.onBlur).not.toHaveBeenCalled();
        } finally { os.restore(); }
    });

    it('#5357 does not capture consent or subscribe a recipient during credential publication', async () => {
        const utils = await renderForm();
        const publication = beginAuthPublication();
        try {
            await submitValid(utils);
            expect(mockedRecordActionConsent).not.toHaveBeenCalled();
            expect(mockedSubscribeEmail).not.toHaveBeenCalled();
        } finally { publication!.finish(true); }
    });

    it('не отправляет подписку, пока согласие не отмечено', async () => {
        const { getByLabelText } = await renderForm();

        await fireEvent.changeText(getByLabelText(EMAIL_LABEL), 'reader@example.com');
        await fireEvent.press(getByLabelText(SUBMIT_LABEL));

        await waitFor(() => expect(mockedSubscribeEmail).not.toHaveBeenCalled());
        expect(mockedRecordActionConsent).not.toHaveBeenCalled();
    });

    it('submit по Enter без согласия объясняет причину, а не молчит', async () => {
        const { getByLabelText, getByTestId, queryByText } = await renderForm();
        const input = getByLabelText(EMAIL_LABEL);

        await fireEvent.changeText(input, 'reader@example.com');
        await fireEvent(input, 'submitEditing');

        await waitFor(() =>
            expect(queryByText('Отметьте согласие, чтобы подписаться')).toBeTruthy(),
        );
        expect(mockedSubscribeEmail).not.toHaveBeenCalled();
        // причина относится к чекбоксу: валидный email не помечается ошибкой
        expect(queryByText('Введите корректный email')).toBeNull();

        // отметка согласия убирает подсказку
        await fireEvent.press(getByTestId('email-subscribe-consent'));
        await waitFor(() =>
            expect(queryByText('Отметьте согласие, чтобы подписаться')).toBeNull(),
        );
    });

    it('после согласия отправляет email на серверный контракт и фиксирует согласие', async () => {
        const { getByLabelText, getByTestId } = await renderForm('quest');

        await fireEvent.changeText(getByLabelText(EMAIL_LABEL), 'reader@example.com');
        await fireEvent.press(getByTestId('email-subscribe-consent'));
        await fireEvent.press(getByLabelText(SUBMIT_LABEL));

        await waitFor(() =>
            expect(mockedSubscribeEmail).toHaveBeenCalledWith(
                'reader@example.com',
                'quest',
                QUEST_URL,
                {
                    granted: true,
                    version: EMAIL_SUBSCRIPTION_CONSENT.version,
                },
            ),
        );
        expect(mockedRecordActionConsent).toHaveBeenCalledWith(
            EMAIL_SUBSCRIPTION_CONSENT.type,
            EMAIL_SUBSCRIPTION_CONSENT.version,
            expect.any(Function),
        );
    });

    it('шлёт событие email_subscribe с источником только после успеха бэкенда', async () => {
        const { getByLabelText, getByTestId } = await renderForm('scenario');

        await fireEvent.changeText(getByLabelText(EMAIL_LABEL), 'reader@example.com');
        await fireEvent.press(getByTestId('email-subscribe-consent'));
        await fireEvent.press(getByLabelText(SUBMIT_LABEL));

        await waitFor(() =>
            expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith('email_subscribe', {
                source: 'scenario',
                status: 'created',
            }),
        );
    });

    it('при ошибке бэкенда не показывает успех и не шлёт событие', async () => {
        mockedSubscribeEmail.mockRejectedValue(new Error('Не удалось оформить подписку'));
        const { getByLabelText, getByTestId, queryByText } = await renderForm();

        await fireEvent.changeText(getByLabelText(EMAIL_LABEL), 'reader@example.com');
        await fireEvent.press(getByTestId('email-subscribe-consent'));
        await fireEvent.press(getByLabelText(SUBMIT_LABEL));

        await waitFor(() => expect(queryByText('Не удалось оформить подписку')).toBeTruthy());
        expect(mockedQueueAnalyticsEvent).not.toHaveBeenCalled();
        expect(queryByText(/Готово/)).toBeNull();
    });

    // #2124: адрес страницы задаёт место монтажа, на всех платформах одинаково.
    it.each(['ios', 'android', 'web'] as const)(
        'на %s отправляет canonical страницы из пропа pageUrl',
        async (os) => {
            const { Platform } = require('react-native');
            const original = Platform.OS;
            Platform.OS = os;
            try {
                const utils = await renderForm('quest', QUEST_URL);
                await submitValid(utils);
                await waitFor(() => expect(mockedSubscribeEmail).toHaveBeenCalled());
                expect(mockedSubscribeEmail.mock.calls[0][2]).toBe(QUEST_URL);
            } finally {
                Platform.OS = original;
            }
        },
    );

    it('pageUrl=null не угадывает адрес из window.location, а не шлёт ничего', async () => {
        const utils = await renderForm('home', null);
        await submitValid(utils);
        await waitFor(() => expect(mockedSubscribeEmail).toHaveBeenCalled());
        expect(mockedSubscribeEmail.mock.calls[0][2]).toBeUndefined();
    });

    it('после created на квесте просит подтвердить почту и обещает этот квест', async () => {
        const utils = await renderForm('quest');
        await submitValid(utils);
        await waitFor(() =>
            expect(
                utils.queryByText('Проверьте почту и подтвердите подписку, после этого пришлём этот квест.'),
            ).toBeTruthy(),
        );
        expect(utils.queryByText(/Готово/)).toBeNull();
    });

    it('после created в остальных местах обещает письмо', async () => {
        const utils = await renderForm('article', 'https://metravel.by/articles');
        await submitValid(utils);
        await waitFor(() =>
            expect(
                utils.queryByText('Проверьте почту и подтвердите подписку, после этого пришлём письмо.'),
            ).toBeTruthy(),
        );
        expect(utils.queryByText(/Готово/)).toBeNull();
    });

    it('для exists текст прежний', async () => {
        mockedSubscribeEmail.mockResolvedValue({ ok: true, status: 'exists' });
        const utils = await renderForm('quest');
        await submitValid(utils);
        await waitFor(() => expect(utils.queryByText(/Вы уже подписаны/)).toBeTruthy());
        expect(utils.queryByText(/Проверьте почту/)).toBeNull();
    });

    describe('pending — адрес ждёт подтверждения (#2396)', () => {
        const PENDING = 'Подписка ещё не подтверждена — проверьте почту (и папку «Спам») и перейдите по ссылке из письма.';
        const PENDING_QUEST =
            'Подписка ещё не подтверждена — проверьте почту (и папку «Спам») и перейдите по ссылке из письма, после этого пришлём квест.';

        it.each([true, false])('на квесте просит перейти по ссылке и обещает квест (confirmation_resent=%s)', async (resent) => {
            mockedSubscribeEmail.mockResolvedValue({ ok: true, status: 'pending', confirmation_resent: resent });
            const utils = await renderForm('quest');
            await submitValid(utils);
            await waitFor(() => expect(utils.queryByText(PENDING_QUEST)).toBeTruthy());
            expect(utils.queryByText(/Вы уже подписаны/)).toBeNull();
            expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith('email_subscribe', {
                source: 'quest',
                status: 'pending',
                confirmation_resent: resent,
            });
        });

        it.each([true, false])('в остальных местах — тот же текст без квеста (confirmation_resent=%s)', async (resent) => {
            mockedSubscribeEmail.mockResolvedValue({ ok: true, status: 'pending', confirmation_resent: resent });
            const utils = await renderForm('article', 'https://metravel.by/articles');
            await submitValid(utils);
            await waitFor(() => expect(utils.queryByText(PENDING)).toBeTruthy());
            expect(utils.queryByText(/Вы уже подписаны/)).toBeNull();
        });
    });

    it('не обращается к бэкенду при некорректном email', async () => {
        const { getByLabelText, getByTestId, queryByText } = await renderForm();

        await fireEvent.changeText(getByLabelText(EMAIL_LABEL), 'not-an-email');
        await fireEvent.press(getByTestId('email-subscribe-consent'));
        await fireEvent.press(getByLabelText(SUBMIT_LABEL));

        await waitFor(() => expect(queryByText('Введите корректный email')).toBeTruthy());
        expect(mockedSubscribeEmail).not.toHaveBeenCalled();
    });

    it('гостю с уже подтверждённой подпиской сообщает, что квест отправлен (status=sent)', async () => {
        mockedSubscribeEmail.mockResolvedValue({ ok: true, status: 'sent' });
        const utils = await renderForm('quest');
        await submitValid(utils);
        await waitFor(() =>
            expect(utils.queryByText('Вы уже подписаны — отправили квест на почту.')).toBeTruthy(),
        );
    });

    describe('#4804 consent ownership', () => {
        const checkbox = 'email-subscribe-consent';

        it('does not transfer checked consent from one account to another or guest', async () => {
            mockAuth.isAuthenticated = true;
            mockAuth.userId = '7';
            mockedFetchStatus.mockResolvedValue({ subscribed: false, email: 'a@example.test' });
            const utils = await renderForm('quest', QUEST_URL, true);
            const input = () => utils.getByLabelText(EMAIL_LABEL);
            const checked = () => utils.getByTestId(checkbox).props.accessibilityState.checked;
            await waitFor(() => expect(input().props.value).toBe('a@example.test'));
            await fireEvent.press(utils.getByTestId(checkbox));
            expect(checked()).toBe(true);
            mockedFetchStatus.mockResolvedValue({ subscribed: false, email: 'b@example.test' });
            await switchAuth({ isAuthenticated: true, userId: '8' });
            await waitFor(() => expect(input().props.value).toBe('b@example.test'));
            expect(checked()).toBe(false);
            await fireEvent(input(), 'submitEditing');
            expect(mockedSubscribeEmail).not.toHaveBeenCalled();
            expect(mockedRecordActionConsent).not.toHaveBeenCalled();
            await fireEvent.press(utils.getByTestId(checkbox));
            expect(checked()).toBe(true);
            await switchAuth({ isAuthenticated: false, userId: null });
            expect(input().props.value).toBe('');
            expect(checked()).toBe(false);
        });

        it('clears consent when the recipient changes, but preserves an unchanged address', async () => {
            const utils = await renderForm();
            const input = () => utils.getByLabelText(EMAIL_LABEL);
            const checked = () => utils.getByTestId(checkbox).props.accessibilityState.checked;
            await fireEvent.changeText(input(), 'a@example.test');
            await fireEvent.press(utils.getByTestId(checkbox));
            expect(checked()).toBe(true);
            await fireEvent.changeText(input(), 'a@example.test');
            expect(checked()).toBe(true);
            await fireEvent.changeText(input(), 'b@example.test');
            expect(checked()).toBe(false);
            await fireEvent(input(), 'submitEditing');
            expect(mockedSubscribeEmail).not.toHaveBeenCalled();
            expect(mockedRecordActionConsent).not.toHaveBeenCalled();
            await fireEvent.press(utils.getByTestId(checkbox));
            await fireEvent.press(utils.getByLabelText(SUBMIT_LABEL));
            await waitFor(() => expect(mockedSubscribeEmail).toHaveBeenCalledWith(
              'b@example.test', 'quest', QUEST_URL,
              { granted: true, version: EMAIL_SUBSCRIPTION_CONSENT.version },
            ));
        });

        it('clears missing consent error when guest signs in', async () => {
            const utils = await renderForm('home', null);
            await fireEvent.changeText(utils.getByLabelText(EMAIL_LABEL), 'guest@example.test');
            await fireEvent(utils.getByLabelText(EMAIL_LABEL), 'submitEditing');
            expect(utils.queryByText('Отметьте согласие, чтобы подписаться')).toBeTruthy();
            await switchAuth({ isAuthenticated: true, userId: '7' });
            expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('');
            expect(utils.queryByText('Отметьте согласие, чтобы подписаться')).toBeNull();
        });
        it('preserves same account address and clears consent when cached address changes', async () => {
            mockAuth.isAuthenticated = true;
            mockAuth.userId = '7';
            mockedFetchStatus.mockResolvedValue({ subscribed: false, email: 'a@example.test' });
            const utils = await renderForm('quest', QUEST_URL, true);
            await waitFor(() => expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('a@example.test'));
            await fireEvent.press(utils.getByTestId(checkbox));
            const checked = () => utils.getByTestId(checkbox).props.accessibilityState.checked;
            await act(() => utils.queryClient.setQueryData(queryKeys.emailSubscriptionStatus('7'), {
                subscribed: false, email: 'a@example.test',
            }));
            expect(checked()).toBe(true);
            await act(() => utils.queryClient.setQueryData(queryKeys.emailSubscriptionStatus('7'), {
                subscribed: false, email: 'b@example.test',
            }));
            await waitFor(() => expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('b@example.test'));
            expect(checked()).toBe(false);
        });

        it('ignores a pending subscribe result and delayed consent guard after owner switch', async () => {
            mockAuth.isAuthenticated = true;
            mockAuth.userId = '7';
            mockedFetchStatus.mockResolvedValue({ subscribed: false, email: 'a@example.test' });
            let resolve!: (value: { ok: true; status: 'created' }) => void;
            mockedSubscribeEmail.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
            const utils = await renderForm('quest', QUEST_URL, true);
            await waitFor(() => expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('a@example.test'));
            await fireEvent.press(utils.getByTestId(checkbox));
            await fireEvent.press(utils.getByLabelText(SUBMIT_LABEL));
            await waitFor(() => expect(mockedSubscribeEmail).toHaveBeenCalledTimes(1));
            const guard = mockedRecordActionConsent.mock.calls[0][2] as () => boolean;
            expect(guard()).toBe(true);

            mockedFetchStatus.mockResolvedValue({ subscribed: false, email: 'b@example.test' });
            await switchAuth({ isAuthenticated: true, userId: '8' });
            await waitFor(() => expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('b@example.test'));
            expect(guard()).toBe(false);
            await act(async () => { resolve({ ok: true, status: 'created' }); });
            expect(utils.getByTestId(checkbox).props.accessibilityState.checked).toBe(false);
            expect(mockedQueueAnalyticsEvent).not.toHaveBeenCalled();
            expect(utils.queryByText(/Проверьте почту и подтвердите подписку/)).toBeNull();
        });

        it('a stale input callback cannot reactivate a retired scope even after returning to its owner (#4804)', async () => {
            mockAuth.isAuthenticated = true;
            mockAuth.userId = '7';
            const utils = await renderForm();
            await fireEvent.changeText(utils.getByLabelText(EMAIL_LABEL), 'a@example.test');
            await fireEvent.press(utils.getByTestId(checkbox));
            const staleInput = utils.getByLabelText(EMAIL_LABEL).props;
            const staleSubmit = staleInput.onSubmitEditing as () => void;
            const staleChange = staleInput.onChangeText as (text: string) => void;

            await switchAuth({ isAuthenticated: true, userId: '8' });
            await switchAuth({ isAuthenticated: true, userId: '7' });
            await act(() => {
                // A native event captured before unmount must not make the old
                // scoped recipient active again, including a no-op text event.
                staleChange('a@example.test');
                staleSubmit();
            });
            expect(mockedSubscribeEmail).not.toHaveBeenCalled();
            expect(mockedRecordActionConsent).not.toHaveBeenCalled();
            expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('');
            expect(utils.getByTestId(checkbox).props.accessibilityState.checked).toBe(false);
        });

        it('does not resume a paused guest submission under the new account', async () => {
            onlineManager.setOnline(false);
            try {
                const utils = await renderForm();
                await submitValid(utils);
                expect(mockedSubscribeEmail).not.toHaveBeenCalled();
                const guard = mockedRecordActionConsent.mock.calls[0][2] as () => boolean;
                expect(guard()).toBe(true);
                await switchAuth({ isAuthenticated: true, userId: '7' });
                expect(guard()).toBe(false);
                onlineManager.setOnline(true);
                await act(async () => { await utils.queryClient.resumePausedMutations(); });
                expect(mockedSubscribeEmail).not.toHaveBeenCalled();
                expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('');
                expect(utils.getByTestId(checkbox).props.accessibilityState.checked).toBe(false);
            } finally {
                onlineManager.setOnline(true);
            }
        });

    });

    describe('accountDelivery (#2318)', () => {
        const SEND_LABEL = 'Прислать печатную версию квеста на me@example.com';

        beforeEach(() => {
            mockAuth.isAuthenticated = true;
            mockAuth.userId = '7';
        });

        it('гость видит форму и статус подписки не запрашивается', async () => {
            mockAuth.isAuthenticated = false;
            const utils = await renderForm('quest', QUEST_URL, true);
            expect(utils.getByLabelText(EMAIL_LABEL)).toBeTruthy();
            expect(mockedFetchStatus).not.toHaveBeenCalled();
        });

        it('shows unknown status while offline, then loads and resolves without sending anything', async () => {
            onlineManager.setOnline(false);
            let resolve!: (value: { subscribed: boolean; email: string }) => void;
            mockedFetchStatus.mockImplementationOnce(() => new Promise(res => { resolve = res; }));
            try {
                const ui = await renderForm('quest', QUEST_URL, true);
                expect(ui.getByText('Нет соединения. Статус подписки на рассылку неизвестен. Проверим его после восстановления связи.')).toBeTruthy();
                expect(ui.queryByTestId('quest-email-status-loading')).toBeNull();
                expect(ui.queryByLabelText(SEND_LABEL)).toBeNull();
                expect(ui.queryByLabelText(EMAIL_LABEL)).toBeNull();
                expect(mockedFetchStatus).not.toHaveBeenCalled();
                await act(async () => onlineManager.setOnline(true));
                await waitFor(() => expect(ui.getByTestId('quest-email-status-loading')).toBeTruthy());
                await act(async () => resolve({ subscribed: true, email: 'me@example.com' }));
                await ui.findByLabelText(SEND_LABEL);
                expect(mockedSendQuest).not.toHaveBeenCalled();
                expect(mockedSubscribeEmail).not.toHaveBeenCalled();
            } finally { onlineManager.setOnline(true); }
        });

        it('offers status retry after a transient 503 while retaining the safe manual form', async () => {
            mockedFetchStatus.mockRejectedValueOnce(new Error('synthetic 503'))
                .mockResolvedValueOnce({ subscribed: false, email: 'me@example.com' });
            const ui = await renderForm('quest', QUEST_URL, true);
            await ui.findByText('Не удалось проверить статус подписки на рассылку. Повторите проверку или укажите email вручную.');
            expect(ui.getByLabelText(EMAIL_LABEL)).toBeTruthy();
            expect(ui.queryByLabelText(SEND_LABEL)).toBeNull();
            await fireEvent.press(ui.getByTestId('quest-email-status-retry'));
            await waitFor(() => expect(ui.getByLabelText(EMAIL_LABEL).props.value).toBe('me@example.com'));
            expect(mockedFetchStatus).toHaveBeenCalledTimes(2);
            expect(mockedSubscribeEmail).not.toHaveBeenCalled();
        });

        it('подписанному вместо формы — кнопка, квест уходит на email аккаунта', async () => {
            mockedFetchStatus.mockResolvedValue({ subscribed: true, email: 'me@example.com' });
            mockedSendQuest.mockResolvedValue(undefined);
            const utils = await renderForm('quest', QUEST_URL, true);

            const button = await waitFor(() => utils.getByLabelText(SEND_LABEL));
            expect(utils.queryByLabelText(EMAIL_LABEL)).toBeNull();
            expect(utils.queryByTestId('email-subscribe-consent')).toBeNull();

            await fireEvent.press(button);
            await waitFor(() =>
                expect(utils.queryByText('Отправили квест на me@example.com — проверьте почту.')).toBeTruthy(),
            );
            expect(mockedSendQuest).toHaveBeenCalledWith(QUEST_URL, expect.any(Function));
            expect(mockedSubscribeEmail).not.toHaveBeenCalled();
            expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith('quest_email_send', { source: 'quest' });
        });

        it('неподписанному — форма с подставленным email аккаунта', async () => {
            mockedFetchStatus.mockResolvedValue({ subscribed: false, email: 'me@example.com' });
            const utils = await renderForm('quest', QUEST_URL, true);
            await waitFor(() =>
                expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('me@example.com'),
            );
            expect(utils.queryByLabelText(SEND_LABEL)).toBeNull();
        });

        it('ошибка статуса — честный запасной вариант: обычная форма', async () => {
            mockedFetchStatus.mockRejectedValue(new Error('404'));
            const utils = await renderForm('quest', QUEST_URL, true);
            await waitFor(() => expect(utils.getByLabelText(EMAIL_LABEL)).toBeTruthy());
        });

        it('подписка пропала (403 not_subscribed) — возвращает форму с причиной', async () => {
            mockedFetchStatus.mockResolvedValue({ subscribed: true, email: 'me@example.com' });
            mockedSendQuest.mockRejectedValue(new NotSubscribedError());
            const utils = await renderForm('quest', QUEST_URL, true);

            await fireEvent.press(await waitFor(() => utils.getByLabelText(SEND_LABEL)));
            await waitFor(() => expect(utils.getByLabelText(EMAIL_LABEL)).toBeTruthy());
            expect(
                utils.queryByText('Подписка не найдена — подпишитесь, и мы пришлём квест.'),
            ).toBeTruthy();
        });

        it('выход и вход другим аккаунтом не переносят итог отправки и email прошлого', async () => {
            mockedFetchStatus.mockResolvedValue({ subscribed: true, email: 'me@example.com' });
            mockedSendQuest.mockResolvedValue(undefined);
            const utils = await renderForm('quest', QUEST_URL, true);

            await fireEvent.press(await waitFor(() => utils.getByLabelText(SEND_LABEL)));
            await waitFor(() =>
                expect(utils.queryByText('Отправили квест на me@example.com — проверьте почту.')).toBeTruthy(),
            );

            await switchAuth({ isAuthenticated: false, userId: null });
            await waitFor(() => expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe(''));

            mockedFetchStatus.mockResolvedValue({ subscribed: true, email: 'other@example.com' });
            await switchAuth({ isAuthenticated: true, userId: '8' });
            await waitFor(() =>
                expect(utils.getByLabelText('Прислать печатную версию квеста на other@example.com')).toBeTruthy(),
            );
            expect(utils.queryByText(/Отправили квест на/)).toBeNull();
        });

        it('неподписанному после смены аккаунта подставляется email нового аккаунта', async () => {
            mockedFetchStatus.mockResolvedValue({ subscribed: false, email: 'me@example.com' });
            const utils = await renderForm('quest', QUEST_URL, true);
            await waitFor(() =>
                expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('me@example.com'),
            );

            mockedFetchStatus.mockResolvedValue({ subscribed: false, email: 'other@example.com' });
            await switchAuth({ isAuthenticated: true, userId: '8' });
            await waitFor(() =>
                expect(utils.getByLabelText(EMAIL_LABEL).props.value).toBe('other@example.com'),
            );
        });

        it('does not expose late account-send failure or dispatch into the new owner (#4804)', async () => {
            mockedFetchStatus.mockResolvedValue({ subscribed: true, email: 'me@example.com' });
            let reject!: (reason: Error) => void;
            mockedSendQuest.mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail; }));
            const utils = await renderForm('quest', QUEST_URL, true);
            await fireEvent.press(await waitFor(() => utils.getByLabelText(SEND_LABEL)));
            await waitFor(() => expect(mockedSendQuest).toHaveBeenCalledTimes(1));
            const beforeFetch = mockedSendQuest.mock.calls[0][1] as () => void;
            expect(() => beforeFetch()).not.toThrow();
            mockedFetchStatus.mockResolvedValue({ subscribed: true, email: 'other@example.com' });
            await switchAuth({ isAuthenticated: true, userId: '8' });
            await waitFor(() => expect(utils.getByLabelText('Прислать печатную версию квеста на other@example.com')).toBeTruthy());
            expect(() => beforeFetch()).toThrow('Email subscription scope changed');
            await act(async () => { reject(new NotSubscribedError()); });
            expect(utils.queryByLabelText(EMAIL_LABEL)).toBeNull();
            expect(utils.queryByText('Подписка не найдена — подпишитесь, и мы пришлём квест.')).toBeNull();
            expect(utils.queryClient.getQueryData(queryKeys.emailSubscriptionStatus('8'))).toEqual({
                subscribed: true, email: 'other@example.com',
            });
            expect(mockedQueueAnalyticsEvent).not.toHaveBeenCalled();
        });

        it('прочая ошибка отправки остаётся у кнопки', async () => {
            mockedFetchStatus.mockResolvedValue({ subscribed: true, email: 'me@example.com' });
            mockedSendQuest.mockRejectedValue(new Error('Не удалось отправить квест. Попробуйте ещё раз.'));
            const utils = await renderForm('quest', QUEST_URL, true);

            await fireEvent.press(await waitFor(() => utils.getByLabelText(SEND_LABEL)));
            await waitFor(() =>
                expect(utils.queryByText('Не удалось отправить квест. Попробуйте ещё раз.')).toBeTruthy(),
            );
            expect(utils.getByLabelText(SEND_LABEL)).toBeTruthy();
        });
    });
});
