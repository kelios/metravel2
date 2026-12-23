import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View, Platform, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from 'expo-router';

import { useAuth } from '@/context/AuthContext';
import { buildLoginHref } from '@/utils/authNavigation';
import { useThreads, useThreadMessages, useSendMessage, useDeleteMessage, useDeleteThread, useAvailableUsers, useMarkThreadRead, usePrivateDialogReadGate } from '@/hooks/useMessages';
import { canDeleteMessageThread, fetchThreadByUser, isDeadOrphanedMessageThread } from '@/api/messages';
import type { MessageThread } from '@/api/messages';
import ThreadList from '@/components/messages/ThreadList';
import ChatView from '@/components/messages/ChatView';
import NewConversationPicker from '@/components/messages/NewConversationPicker';
import EmptyState from '@/components/ui/EmptyState';
import { Heading } from '@/components/ui/Typography';
import { useThemedColors } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { buildCanonicalUrl } from '@/utils/seo';
import { devError } from '@/utils/logger';
import { showToastMessage } from '@/utils/toast';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useWebHydrationGate } from '@/hooks/useWebHydrationGate';
import { translate as i18nT } from '@/i18n';
import { styles } from '@/components/screens/messages/messagesScreen.styles';
import { useThreadResolution } from '@/components/screens/messages/useThreadResolution';
import { useMessagesViewportHeight } from '@/components/screens/messages/useMessagesViewportHeight';


const InstantSEO = React.lazy(() => import('@/components/seo/LazyInstantSEO'));

function MessagesHydrationFallback() {
    // Видимый лоадер вместо пустого экрана: при переходе с профиля тап должен сразу
    // читаться как «загружается», а не как «ничего не произошло».
    return (
        <View style={[styles.mobileContainer, styles.hydrationFallback]}>
            <ActivityIndicator />
        </View>
    );
}

export default function MessagesScreen() {
    const hydrationReady = useWebHydrationGate();

    if (!hydrationReady) {
        return <MessagesHydrationFallback />;
    }

    return <MessagesSession />;
}

function MessagesSession() {
    const { isAuthenticated, authReady, userId } = useAuth();
    // Не монтируем owner-scoped UI под временным ключом guest, пока сессия
    // восстанавливается: смена guest → userId перемонтировала шапку (#3398).
    if (!authReady) {
        return <MessagesHydrationFallback />;
    }
    // Fail closed on a malformed/still-restoring authenticated state without an owner.
    const ownerId = isAuthenticated && userId ? userId : null;
    return (
        <MessagesScreenContent
            key={ownerId ?? 'guest'}
            isAuthenticated={ownerId !== null}
            authReady={authReady}
            userId={ownerId}
        />
    );
}

function MessagesScreenContent({ isAuthenticated, authReady, userId }: {
    isAuthenticated: boolean;
    authReady: boolean;
    userId: string | null;
}) {
    const router = useRouter();
    const isFocused = useIsFocused();
    const colors = useThemedColors();
    // `clientOnly`: это поддерево монтируется только после `useWebHydrationGate`
    // (см. `MessagesScreen`), в статическом HTML его нет. Без флага первый коммит
    // брал SSR-ширину 0 и рисовал мобильную раскладку, а следующий перекладывал её
    // в двухпанельную — список диалогов с шапкой монтировался дважды (#2267).
    const { isMobile } = useResponsive({ clientOnly: true });
    const isDesktop = Platform.OS === 'web' && !isMobile;
    const { screenRef, viewportHeight } = useMessagesViewportHeight(Platform.OS === 'web' && isFocused);
    const params = useLocalSearchParams<{ userId?: string | string[]; user_id?: string | string[]; threadId?: string | string[] }>();

    const [selectedThread, setSelectedThread] = useState<MessageThread | null>(null);
    const [initialLoading, setInitialLoading] = useState(false);
    const [showPicker, setShowPicker] = useState(false);
    const userDismissedDeepLink = useRef(false);
    const handledUserDeepLink = useRef<string | null>(null);
    const pendingUserDeepLink = useRef<string | null>(null);
    const handledThreadDeepLink = useRef<string | null>(null);

    const targetUserIdParam = useMemo(() => {
        const raw = params.userId ?? params.user_id;
        return Array.isArray(raw) ? raw[0] : raw;
    }, [params.userId, params.user_id]);
    const targetThreadIdParam = useMemo(() => {
        const raw = params.threadId;
        return Array.isArray(raw) ? raw[0] : raw;
    }, [params.threadId]);
    const messagesAuthRedirect = useMemo(() => {
        if (!targetUserIdParam) return '/messages';
        return `/messages?userId=${encodeURIComponent(targetUserIdParam)}`;
    }, [targetUserIdParam]);

    const canFetch = authReady && isAuthenticated;
    const dialogGate = usePrivateDialogReadGate(userId);
    const { mark: markRead, accessDenied: markDenied, scopeReady: markReady, isScopeCurrent: markScopeCurrent } = useMarkThreadRead(dialogGate);
    const {
        threads,
        loading: threadsLoading,
        loaded: threadsLoaded,
        error: threadsError,
        accessDenied: threadsDenied,
        scopeReady: threadsReady,
        isScopeCurrent: threadsScopeCurrent,
        refresh: refreshThreads,
        setThreadUnreadCount,
        optimisticRemove: optimisticRemoveThread,
    } = useThreads(canFetch && !markDenied, isFocused, dialogGate);
    const privateReady = canFetch && markReady && threadsReady && !markDenied && !threadsDenied && dialogGate.isCurrent();
    const privateCurrent = useCallback(() => markScopeCurrent() && threadsScopeCurrent(), [markScopeCurrent, threadsScopeCurrent]);
    useLayoutEffect(() => {
        if (!privateReady) {
            setSelectedThread(null);
            setShowPicker(false);
            setInitialLoading(false);
            pendingUserDeepLink.current = null;
            handledUserDeepLink.current = null;
            handledThreadDeepLink.current = null;
        }
    }, [privateReady]);
    const { messages, loading: messagesLoading, error: historyError, accessDenied: historyDenied, retryHistory, refresh: refreshMessages, hasMore, loadMore, optimisticRemove } = useThreadMessages(
        privateReady ? selectedThread?.id ?? null : null, isFocused, userId, dialogGate
    );
    const { send, sending, error: sendError } = useSendMessage();
    const { remove: removeMessage } = useDeleteMessage();
    const { remove: removeThread } = useDeleteThread();
    const { users, loading: usersLoading, error: usersError, refresh: refreshUsers } = useAvailableUsers(privateReady);

    const { otherUserId, mergedNames, mergedAvatars, otherUserName, otherUserAvatar } = useThreadResolution({
        threads,
        selectedThread: privateReady ? selectedThread : null,
        userId,
        users: privateReady ? users : [],
    });

    // Пустые осиротевшие треды (собеседника нет, сообщений нет) — мусор от старого
    // self-send бага; из списка диалогов их прячем. Треды с историей остаются.
    const visibleThreads = useMemo(() => {
        const uid = userId != null ? Number(userId) : null;
        return threads.filter((thread) => !isDeadOrphanedMessageThread(thread, uid));
    }, [threads, userId]);

    // Если собеседника в треде нет (осиротевший тред или вырожденный диплинк «на
    // себя»), отправлять некому — композер отключается с пояснением.
    const composerDisabledReason = useMemo(() => {
        if (!selectedThread || otherUserId != null) return null;
        return i18nT('errorsStatic:api.messages.threadUnavailable');
    }, [selectedThread, otherUserId]);

    // Диплинк: открыть диалог с конкретным пользователем
    useEffect(() => {
        if (!targetUserIdParam || !privateReady || !privateCurrent()) return;
        if (userDismissedDeepLink.current) return;
        // Обрабатываем диплинк один раз на значение userId — иначе эффект
        // перезапускается на каждый poll threads и переоткрывает диалог.
        if (handledUserDeepLink.current === targetUserIdParam) return;
        if (pendingUserDeepLink.current === targetUserIdParam) return;
        const targetUserId = Number(targetUserIdParam);
        if (isNaN(targetUserId)) return;

        let cancelled = false;
        pendingUserDeepLink.current = targetUserIdParam;
        // Opening a chat with a specific user (e.g. «Написать автору») must show the
        // conversation, not a leftover «Новый диалог» recipient picker.
        setShowPicker(false);
        setInitialLoading(true);

        (async () => {
            try {
                const res = await fetchThreadByUser(targetUserId);
                if (cancelled || !privateCurrent()) return;

                if (res.thread_id != null) {
                    const existing = threads.find((t) => t.id === res.thread_id);
                    if (res.thread || existing) {
                        setSelectedThread(res.thread ?? existing ?? null);
                    } else {
                        setSelectedThread({
                            id: res.thread_id,
                            participants: [Number(userId), targetUserId],
                            created_at: null,
                            last_message_created_at: null,
                            unread_count: 0,
                        });
                    }
                } else {
                    // No existing thread — create a virtual one for sending
                    setSelectedThread({
                        id: -1,
                        participants: [Number(userId), targetUserId],
                        created_at: null,
                        last_message_created_at: null,
                        unread_count: 0,
                    });
                }
                handledUserDeepLink.current = targetUserIdParam;
            } catch (e) {
                if (cancelled || !privateCurrent()) return;
                devError('MessagesScreen: fetchThreadByUser error:', e);
                // Still open a virtual thread so user can send
                setSelectedThread({
                    id: -1,
                    participants: [Number(userId), targetUserId],
                    created_at: null,
                    last_message_created_at: null,
                    unread_count: 0,
                });
                handledUserDeepLink.current = targetUserIdParam;
            } finally {
                if (pendingUserDeepLink.current === targetUserIdParam) {
                    pendingUserDeepLink.current = null;
                }
                if (!cancelled && privateCurrent()) setInitialLoading(false);
            }
        })();

        return () => {
            cancelled = true;
            if (pendingUserDeepLink.current === targetUserIdParam) {
                pendingUserDeepLink.current = null;
            }
        };
    }, [targetUserIdParam, privateReady, privateCurrent, userId, threads]);

    // Диплинк: открыть конкретный диалог по ID
    useEffect(() => {
        if (!targetThreadIdParam || !privateReady || !privateCurrent()) return;
        // Один раз на значение threadId. Ждём, пока threads загрузятся (тогда find
        // найдёт диалог), но не зацикливаем refreshThreads → новый threads → refresh.
        if (handledThreadDeepLink.current === targetThreadIdParam) return;
        const tid = Number(targetThreadIdParam);
        if (isNaN(tid)) return;
        const found = threads.find((t) => t.id === tid);
        if (found) {
            handledThreadDeepLink.current = targetThreadIdParam;
            setSelectedThread(found);
            if (found.id >= 0) {
                setThreadUnreadCount(found.id, 0);
                markRead(found.id);
                refreshThreads();
            }
        }
    }, [targetThreadIdParam, privateReady, privateCurrent, threads, markRead, refreshThreads, setThreadUnreadCount]);

    const handleSelectThread = useCallback((thread: MessageThread) => {
        if (!privateCurrent()) return;
        setSelectedThread(thread);
        if (thread.id >= 0) {
            setThreadUnreadCount(thread.id, 0);
            markRead(thread.id);
            refreshThreads();
        }
    }, [markRead, refreshThreads, setThreadUnreadCount, privateCurrent]);

    const handleBack = useCallback(() => {
        userDismissedDeepLink.current = true;
        setSelectedThread(null);
        refreshThreads();
    }, [refreshThreads]);

    const handleNewConversation = useCallback(() => {
        if (privateCurrent()) setShowPicker(true);
    }, [privateCurrent]);

    const handlePickerClose = useCallback(() => {
        setShowPicker(false);
    }, []);

    // Android: hardware Back сначала закрывает открытый picker/тред (как кнопка
    // «назад» внутри экрана), и только если ничего не открыто — возвращает на
    // предыдущий экран (Профиль). На web/iOS хук — no-op (гейт по Platform.OS).
    useAndroidBackHandler(
        useCallback(() => {
            if (showPicker) {
                handlePickerClose();
                return true;
            }
            if (selectedThread) {
                handleBack();
                return true;
            }
            return false;
        }, [showPicker, selectedThread, handlePickerClose, handleBack])
    );

    const handlePickUser = useCallback(
        async (targetUserId: number) => {
            setShowPicker(false);
            if (!userId || !privateCurrent()) return;

            try {
                const res = await fetchThreadByUser(targetUserId);
                if (!privateCurrent()) return;
                if (res.thread_id != null) {
                    const existing = threads.find((t) => t.id === res.thread_id);
                    if (res.thread || existing) {
                        setSelectedThread(res.thread ?? existing ?? null);
                    } else {
                        setSelectedThread({
                            id: res.thread_id,
                            participants: [Number(userId), targetUserId],
                            created_at: null,
                            last_message_created_at: null,
                            unread_count: 0,
                        });
                    }
                } else {
                    setSelectedThread({
                        id: -1,
                        participants: [Number(userId), targetUserId],
                        created_at: null,
                        last_message_created_at: null,
                        unread_count: 0,
                    });
                }
            } catch (e) {
                if (!privateCurrent()) return;
                devError('handlePickUser error:', e);
                setSelectedThread({
                    id: -1,
                    participants: [Number(userId), targetUserId],
                    created_at: null,
                    last_message_created_at: null,
                    unread_count: 0,
                });
            }
        },
        [userId, threads, privateCurrent]
    );

    const handleSend = useCallback(
        async (text: string): Promise<boolean> => {
            if (!selectedThread || !userId || !privateCurrent()) return false;
            const currentUserIdNum = Number(userId);
            const otherIds = selectedThread.participants.filter((id) => id !== currentUserIdNum);
            // Осиротевший тред (собеседника нет): раньше fallback на все participants
            // отправлял сообщение самому себе — бэкенд плодил пустые «диалоги с собой»,
            // а сообщение пропадало. Такие треды композер не показывают, но страхуемся.
            if (otherIds.length === 0) return false;

            const ok = await send(otherIds, text);
            if (ok && privateCurrent()) {
                if (selectedThread.id === -1) {
                    // Virtual thread: resolve to the real thread created by the backend
                    const otherUid = otherIds[0] ?? selectedThread.participants[0];
                    try {
                        const res = await fetchThreadByUser(otherUid);
                        if (privateCurrent() && res.thread_id != null) {
                            const resolvedId = res.thread_id;
                            setSelectedThread((current) => current === selectedThread ? {
                                ...selectedThread,
                                id: resolvedId,
                            } : current);
                        }
                    } catch (e) {
                        devError('handleSend: fetchThreadByUser error:', e);
                    }
                } else {
                    void refreshMessages();
                }
                void refreshThreads();
            }
            return ok;
        },
        [selectedThread, userId, send, refreshMessages, refreshThreads, privateCurrent]
    );

    const handleDeleteMessage = useCallback(
        async (messageId: number) => {
            if (!privateCurrent()) return;
            const rollback = optimisticRemove(messageId);
            const ok = await removeMessage(messageId);
            if (!ok) {
                rollback();
            }
        },
        [removeMessage, optimisticRemove, privateCurrent]
    );

    const handleDeleteThread = useCallback(
        async (threadId: number) => {
            if (!privateCurrent()) return;
            const deletedSelectedThread = selectedThread?.id === threadId ? selectedThread : null;
            const rollback = optimisticRemoveThread(threadId);
            if (deletedSelectedThread) {
                setSelectedThread(null);
            }

            const ok = await removeThread(threadId);
            if (!ok && privateCurrent()) {
                rollback();
                if (deletedSelectedThread) {
                    setSelectedThread((current) => current ?? deletedSelectedThread);
                }
                // #4237: откат без слов выглядел как «диалог вернулся сам». Отказ
                // сервера (сеть, 403, 404, 429) — всегда видимое сообщение.
                void showToastMessage({
                    type: 'error',
                    text1: i18nT('errorsStatic:api.messages.deleteThreadFailed'),
                    position: 'bottom',
                });
            }
        },
        [removeThread, selectedThread, optimisticRemoveThread, privateCurrent]
    );

    // Пользователь не авторизован
    if (authReady && !isAuthenticated) {
        return (
            <View style={[styles.mobileContainer, { backgroundColor: colors.background }]}>
                {isFocused && (
                    <React.Suspense fallback={null}>
                        <InstantSEO
                            headKey="messages"
                            title={i18nT('messages:app.tabs.messages.soobscheniya_metravel_ccba5f8b')}
                            description={i18nT('messages:app.tabs.messages.lichnye_soobscheniya_18511fc1')}
                            canonical={buildCanonicalUrl('/messages')}
                            robots="noindex,nofollow"
                        />
                    </React.Suspense>
                )}
                <Heading level={1} align="center">{i18nT('messages:app.tabs.messages.lichnye_soobscheniya_18511fc1')}</Heading>
                <EmptyState
                    density="full"
                    icon="log-in"
                    title={i18nT('messages:app.tabs.messages.voydite_v_akkaunt_4c68ac56')}
                    description={i18nT('messages:app.tabs.messages.dlya_dostupa_k_soobscheniyam_neobhodimo_avto_df1d2208')}
                    action={{
                        label: i18nT('messages:app.tabs.messages.voyti_9426b865'),
                        onPress: () => router.push(buildLoginHref({ redirect: messagesAuthRedirect }) as any),
                    }}
                />
            </View>
        );
    }

    if (!privateReady) {
        if (markDenied || threadsDenied || dialogGate.isDenied()) {
            return <View style={[styles.mobileContainer, { backgroundColor: colors.background }]}>
                <EmptyState density="compact" icon="message-circle"
                    title={i18nT('errorsStatic:api.messages.threadUnavailable')} />
            </View>;
        }
        return <MessagesHydrationFallback />;
    }

    const seoBlock = isFocused ? (
        <React.Suspense fallback={null}>
            <InstantSEO
                headKey="messages"
                title={i18nT('messages:app.tabs.messages.soobscheniya_metravel_ccba5f8b')}
                description={i18nT('messages:app.tabs.messages.lichnye_soobscheniya_18511fc1')}
                canonical={buildCanonicalUrl('/messages')}
                robots="noindex,nofollow"
            />
        </React.Suspense>
    ) : null;

    const sidebar = (
        <View style={[
            isDesktop ? styles.sidebar : styles.fullPanel,
            { backgroundColor: colors.surface, borderColor: colors.borderLight },
        ]}>
            {showPicker && !isDesktop ? (
                <NewConversationPicker
                    users={users}
                    loading={usersLoading}
                    error={usersError}
                    onRetry={refreshUsers}
                    onSelectUser={handlePickUser}
                    onClose={handlePickerClose}
                />
            ) : (
                <ThreadList
                    threads={visibleThreads}
                    loading={threadsLoading || initialLoading || !threadsLoaded}
                    error={threadsError}
                    currentUserId={userId}
                    participantNames={mergedNames}
                    participantAvatars={mergedAvatars}
                    onSelectThread={handleSelectThread}
                    onRefresh={refreshThreads}
                    onNewConversation={handleNewConversation}
                    onDeleteThread={handleDeleteThread}
                    selectedThreadId={selectedThread?.id}
                    showSearch
                    hideEmptyStateAction={isDesktop}
                />
            )}
        </View>
    );

    const chatPanel = selectedThread ? (
        <ChatView
            messages={historyDenied ? [] : messages}
            historyError={!!historyError}
            onRetryHistory={retryHistory}
            loading={messagesLoading || initialLoading}
            sending={sending}
            currentUserId={userId}
            otherUserName={otherUserName}
            otherUserAvatar={otherUserAvatar}
            otherUserId={otherUserId}
            // A virtual personal thread and its resolved ID share the same
            // recipient set. Include trip identity for non-personal threads.
            conversationKey={JSON.stringify([
                selectedThread.trip_id ?? null,
                selectedThread.participants.filter((id) => id !== Number(userId)).sort((a, b) => a - b),
            ])}
            onSend={handleSend}
            onBack={handleBack}
            onLoadMore={loadMore}
            hasMore={hasMore}
            hideBackButton={isDesktop}
            onDeleteMessage={handleDeleteMessage}
            onDeleteThread={canDeleteMessageThread(selectedThread) ? () => handleDeleteThread(selectedThread.id) : undefined}
            reserveBottomDock={false}
            sendError={sendError}
            composerDisabledReason={historyDenied ? i18nT('errorsStatic:api.messages.threadUnavailable') : composerDisabledReason}
        />
    ) : null;

    // Пустая правая панель (#2267): из неё можно сразу начать диалог — раньше
    // текст предлагал «начать новый», а кнопки рядом не было.
    const emptyChat = (
        <View style={[styles.emptyChat, { backgroundColor: colors.background }]}>
            <EmptyState
                density="compact"
                variant="empty"
                icon="message-circle"
                title={i18nT('messages:app.tabs.messages.vyberite_dialog_ili_nachnite_novyy_0cc840a3')}
                action={{
                    label: i18nT('messages:components.messages.ThreadList.novyy_dialog_d3c8399a'),
                    onPress: handleNewConversation,
                    icon: 'edit',
                }}
                testID="messages-empty-chat"
            />
        </View>
    );

    // Desktop: двухпанельный интерфейс
    if (isDesktop) {
        return (
            <View
                ref={screenRef}
                testID={isFocused ? 'messages-screen' : undefined}
                style={[
                    styles.desktopPage,
                    styles.webViewportBounded,
                    viewportHeight != null ? { height: viewportHeight, maxHeight: viewportHeight } : null,
                    { backgroundColor: colors.background },
                ]}
            >
                <View testID="messages-desktop-shell" style={styles.desktopContainer}>
                    {seoBlock}
                    <Heading level={1} style={styles.pageHeading}>{i18nT('messages:app.tabs.messages.lichnye_soobscheniya_18511fc1')}</Heading>
                    <View style={[styles.desktopInner, { borderColor: colors.borderLight }]}>
                        {sidebar}
                        <View style={[styles.chatArea, { borderColor: colors.borderLight }]}>
                            {showPicker ? (
                                <NewConversationPicker
                                    users={users}
                                    loading={usersLoading}
                                    error={usersError}
                                    onRetry={refreshUsers}
                                    onSelectUser={handlePickUser}
                                    onClose={handlePickerClose}
                                />
                            ) : chatPanel ?? emptyChat}
                        </View>
                    </View>
                </View>
            </View>
        );
    }

    // Mobile: стековая компоновка
    return (
        <View
            ref={screenRef}
            testID={isFocused ? 'messages-screen' : undefined}
            style={[
                styles.mobileContainer,
                Platform.OS === 'web' ? styles.webViewportBounded : null,
                viewportHeight != null ? { height: viewportHeight, maxHeight: viewportHeight } : null,
                { backgroundColor: colors.background },
            ]}
        >
            {seoBlock}
            <Heading level={1} style={styles.pageHeading}>{i18nT('messages:app.tabs.messages.lichnye_soobscheniya_18511fc1')}</Heading>
            {showPicker ? (
                <NewConversationPicker
                    users={users}
                    loading={usersLoading}
                    error={usersError}
                    onRetry={refreshUsers}
                    onSelectUser={handlePickUser}
                    onClose={handlePickerClose}
                />
            ) : selectedThread ? (
                chatPanel
            ) : (
                sidebar
            )}
        </View>
    );
}
