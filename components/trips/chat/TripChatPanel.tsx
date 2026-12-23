import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useIsFocused } from 'expo-router'
import { onlineManager } from '@tanstack/react-query'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { SkeletonLoader } from '@/components/ui/SkeletonLoader'
import ContentSafetyActions from '@/components/safety/ContentSafetyActions'
import HiddenContentGate from '@/components/safety/HiddenContentGate'
import { makeContentRef } from '@/types/contentSafety'
import { useAuthStore } from '@/stores/authStore'
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'
import type { TripParticipant } from '@/api/plannedTrips'
import type { TripChatMessage, TripChatStatus } from '@/api/tripChat'
import {
  chronologicalTripChatMessages,
  useMarkTripChatRead,
  useSendTripMessage,
  useTripChat,
  useTripChatMessages,
} from '@/hooks/useTripChatApi'
import { translate as i18nT } from '@/i18n'
import { tripChatDateLabel } from '@/utils/tripDateTime'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
export { tripChatDateLabel } from '@/utils/tripDateTime'
import { captureWebChatAnchor, restoreWebChatAnchor, settleWebChatAnchor, type WebChatAnchor } from './webScrollAnchor'


const IS_WEB = Platform.OS === 'web'
const MAX_MESSAGE_LENGTH = 2000
const SEND_COOLDOWN_MS = 300

const STATUS_LABELS: Record<TripChatStatus, string> = {
  get planned() { return i18nT('tripsStatic:tripChat.status.planned') },
  get active() { return i18nT('tripsStatic:tripChat.status.active') },
  get archived() { return i18nT('tripsStatic:tripChat.status.archived') },
}




const subscribeOnline = (onChange: () => void) => onlineManager.subscribe(onChange)
const readOnline = () => onlineManager.isOnline()
const isAccessError = (error: unknown) => [401, 403, 404, 409].includes(Number((error as { status?: unknown } | null)?.status))

type TripChatProps = { tripId: number; participants?: Pick<TripParticipant, 'id' | 'name'>[] }

export function TripChatPanel({ tripId, participants = [] }: TripChatProps) {
  const owner = useAuthStore((s) => s.isAuthenticated ? s.userId : null)
  const threadQuery = useTripChat(tripId)
  const threadId = owner && !isAccessError(threadQuery.error) ? threadQuery.data?.threadId ?? null : null
  return <ScopedTripChat
    key={JSON.stringify([owner, tripId, threadId])}
    tripId={tripId} participants={participants} owner={owner} threadQuery={threadQuery}
  />
}

function ScopedTripChat({ tripId, participants, owner, threadQuery }: Required<TripChatProps> & {
  owner: string | null
  threadQuery: ReturnType<typeof useTripChat>
}) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const currentUserIdNum = owner == null ? null : Number(owner)
  const names = useMemo(() => new Map(participants.map(p => [p.id, p.name])), [participants])
  const thread = owner && !isAccessError(threadQuery.error) ? threadQuery.data : undefined
  const threadId = thread?.threadId ?? null

  const focused = useIsFocused()
  const online = useSyncExternalStore(subscribeOnline, readOnline, readOnline)
  const markLease = useCommittedSettingsOwnerScope(owner, JSON.stringify(['trip-chat-mark-read', tripId, threadId]))
  const [refusedReadLease, setRefusedReadLease] = useState<typeof markLease | null>(null)
  const messagesQuery = useTripChatMessages(refusedReadLease === markLease ? null : threadId, focused && online)
  const sendMutation = useSendTripMessage()
  const markRead = useMarkTripChatRead(threadId, tripId)

  const isArchived = thread?.status === 'archived' || thread?.canPost === false
  const accessDenied = isAccessError(messagesQuery.error) || refusedReadLease === markLease
  const messages = useMemo(
    () => accessDenied ? [] : chronologicalTripChatMessages(messagesQuery.data),
    [messagesQuery.data, accessDenied],
  )
  const listRef = useRef<FlatList<TripChatMessage>>(null)
  const initialScrollRef = useRef(false)
  const prependRef = useRef<{ firstId: number; anchor: WebChatAnchor; settling?: boolean; unsubscribe: () => void } | null>(null)
  const olderRequest = useRef(false)
  const firstId = messages[0]?.id

  const clearPrepend = useCallback(() => {
    prependRef.current?.unsubscribe()
    prependRef.current = null
  }, [])

  const loadOlder = useCallback(() => {
    if (!onlineManager.isOnline() || !messagesQuery.hasNextPage || messagesQuery.isFetching || olderRequest.current || accessDenied) return
    olderRequest.current = true
    clearPrepend()
    if (IS_WEB && firstId !== undefined) {
      const node = listRef.current?.getScrollableNode()
      const anchor = node && typeof HTMLElement !== 'undefined' && node instanceof HTMLElement
        ? captureWebChatAnchor(node) : null
      if (anchor) {
        const pending = { firstId, anchor, settling: false, unsubscribe: () => {} }
        const update = () => {
          // Follow deliberate scrolling while the request is still in flight.
          if (prependRef.current !== pending) return
          const next = captureWebChatAnchor(anchor.list)
          if (next?.viewport === anchor.viewport) pending.anchor = next
          else clearPrepend()
        }
        const target = anchor.viewport === anchor.list.ownerDocument.scrollingElement
          ? anchor.list.ownerDocument : anchor.viewport
        target.addEventListener('scroll', update, { passive: true })
        pending.unsubscribe = () => target.removeEventListener('scroll', update)
        prependRef.current = pending
      }
    }
    void messagesQuery.fetchNextPage({ cancelRefetch: false }).then(result => {
      if (result.isFetchNextPageError || chronologicalTripChatMessages(result.data)[0]?.id === firstId) clearPrepend()
    }).catch(clearPrepend).finally(() => { olderRequest.current = false })
  }, [accessDenied, clearPrepend, firstId, messagesQuery])

  const restorePrepend = useCallback(() => {
    const pending = prependRef.current
    if (!pending || firstId === undefined || firstId >= pending.firstId) return
    if (pending.settling) return
    pending.unsubscribe()
    pending.settling = true
    // Reconcile before paint and allow bounded cell batches to finish.
    restoreWebChatAnchor(pending.anchor)
    pending.unsubscribe = settleWebChatAnchor(pending.anchor, () => {
      if (prependRef.current === pending) clearPrepend()
    })
  }, [firstId, clearPrepend])

  // RNW may be laid out inside the planner's outer ScrollView. The layout
  // effect measures the old row after reconciliation, before browser paint.
  // onContentSizeChange also covers delayed virtualized-cell layout.
  useLayoutEffect(() => {
    if (accessDenied || firstId === undefined) clearPrepend()
    else restorePrepend()
  }, [accessDenied, firstId, clearPrepend, restorePrepend])
  useLayoutEffect(() => clearPrepend, [clearPrepend])

  const onListContentSize = useCallback((_width: number, height: number) => {
    if (!initialScrollRef.current && firstId !== undefined && height > 0) {
      initialScrollRef.current = true
      listRef.current?.scrollToEnd({ animated: false })
      return
    }
    if (IS_WEB) restorePrepend()
  }, [firstId, restorePrepend])

  const activeRef = useRef(true)
  useEffect(() => {
    activeRef.current = true
    return () => { activeRef.current = false }
  }, [])

  // Mark-read high water moves only after a confirmed response. A failed
  // request is suppressed until deliberate refresh/reconnect (no effect loop).
  const confirmedRead = useRef(0)
  const pendingRead = useRef<number | null>(null)
  const failedRead = useRef<number | null>(null)
  const [markReadFailed, setMarkReadFailed] = useState(false)
  const [readSettlement, setReadSettlement] = useState(0)
  useLayoutEffect(() => {
    confirmedRead.current = 0
    pendingRead.current = null
    failedRead.current = null
    setMarkReadFailed(false)
    setRefusedReadLease(null)
  }, [markLease])
  const wasOnline = useRef(online)
  const allowReadRetry = useCallback(() => {
    failedRead.current = null
    setMarkReadFailed(false)
  }, [])
  useEffect(() => {
    if (online && !wasOnline.current) allowReadRetry()
    wasOnline.current = online
  }, [online, allowReadRetry])
  useEffect(() => {
    if (!threadId || !messagesQuery.isSuccess || !thread || !online || accessDenied) return
    const rawNewest = Number(messagesQuery.data?.pages[0]?.newestCursor)
    // An accepted local send may sit beyond unread incoming messages. Do not
    // mark that unsynced interval as read until contiguous newer rows arrive.
    // unreadCount can be zero even before a just-arrived initial head is
    // returned. Acknowledging the highest synced incoming ID is idempotent
    // on the server, so rely on confirmed/failed watermarks instead of a
    // potentially stale unread-count snapshot. Own-only updates need no mark.
    const lastId = messages.filter(message =>
      message.id <= rawNewest && message.senderId !== currentUserIdNum).at(-1)?.id
    if (pendingRead.current !== null || lastId == null || lastId <= confirmedRead.current
        || (failedRead.current != null && lastId <= failedRead.current)) return
    const scope = markLease.getScope()
    if (!scope) return
    pendingRead.current = lastId
    void markRead.mutateAsync({ lastReadMessageId: lastId, scope }).then(result => {
      if (!scope.isCurrent()) return
      if (result.threadId !== threadId || result.lastReadMessageId == null || result.lastReadMessageId < lastId) {
        throw new Error('Trip chat read not confirmed')
      }
      confirmedRead.current = Math.max(confirmedRead.current, result.lastReadMessageId)
      failedRead.current = null
      setMarkReadFailed(false)
    }).catch((error: unknown) => {
      if (scope.isCurrent()) {
        if (Number((error as { status?: unknown } | null)?.status) === 409) setRefusedReadLease(markLease)
        failedRead.current = lastId
        setMarkReadFailed(true)
      }
    }).finally(() => {
      if (!scope.isCurrent()) return
      pendingRead.current = null
      // A newer page may have arrived while marking. Re-evaluate only after
      // settlement; the confirmed/failed watermarks still suppress repetition.
      setReadSettlement(current => current + 1)
    })
  }, [threadId, messages, thread, markRead, markLease, accessDenied, online, messagesQuery.isSuccess, messagesQuery.data, markReadFailed, readSettlement, currentUserIdNum])

  const refreshLatest = useCallback(() => {
    allowReadRetry()
    void messagesQuery.refreshLatest()
  }, [allowReadRetry, messagesQuery])

  const [text, setText] = useState('')
  const [sendFailed, setSendFailed] = useState(false)
  const pendingRef = useRef(false)
  const lastSentAtRef = useRef(0)
  const sending = sendMutation.isPending || pendingRef.current
  const canSend = !!owner && !!threadId && !!messagesQuery.data && !accessDenied && !isArchived && text.trim().length > 0 && !sending

  const handleSend = useCallback(() => {
    if (!threadId || !messagesQuery.data || accessDenied || isArchived || sending || pendingRef.current) return
    const trimmed = text.trim()
    if (!trimmed) return
    const scope = captureSettingsOwnerScope(owner, () => activeRef.current)
    if (!scope) return
    const now = Date.now()
    if (now - lastSentAtRef.current < SEND_COOLDOWN_MS) return
    lastSentAtRef.current = now
    pendingRef.current = true
    setSendFailed(false)
    void (async () => {
      try {
        await sendMutation.mutateAsync({ text: trimmed, threadId, tripId, scope })
        if (scope.isCurrent()) setText(current => current.trim() === trimmed ? '' : current)
      } catch {
        if (scope.isCurrent()) {
          setSendFailed(true)
          lastSentAtRef.current = 0
        }
      } finally {
        pendingRef.current = false
      }
    })()
  }, [accessDenied, isArchived, sending, text, sendMutation, owner, threadId, tripId, messagesQuery.data])

  const handleKeyPress = useCallback(
    (e: { nativeEvent?: { key?: string; shiftKey?: boolean }; preventDefault?: () => void }) => {
      if (IS_WEB && e.nativeEvent?.key === 'Enter' && !e.nativeEvent?.shiftKey) {
        e.preventDefault?.()
        handleSend()
      }
    },
    [handleSend],
  )

  const locale = useLocaleRevision()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const timestamps = useMemo(() => messages.map(message => tripChatDateLabel(message.createdAt, locale, timeZone)), [messages, locale, timeZone])

  const renderItem = useCallback(
    ({ item, index }: { item: TripChatMessage; index: number }) => {
      const isOwn = currentUserIdNum != null && item.senderId === currentUserIdNum
      const name = names.get(item.senderId)?.trim()
      // The authorized participant roster is already displayed on this page.
      // Never use email-like fallback names as chat author identifiers.
      const author = isOwn ? i18nT('trips:components.trips.chat.TripChatPanel.you')
        : name && !name.includes('@') ? name : i18nT('trips:components.trips.chat.TripChatPanel.unknownAuthor')
      const timestamp = timestamps[index]
      const separator = timestamp?.dayKey && timestamp.dayKey !== timestamps[index - 1]?.dayKey ? timestamp.day : null
      const row = <ChatMessageRow message={item} timestamp={timestamp?.full ?? ''} isOwn={isOwn} author={author} styles={styles} colors={colors} />
      return <>
        {separator ? <Text style={styles.daySeparator} accessibilityRole="header" testID={`trip-chat-day-${item.id}`}>{separator}</Text> : null}
        {/* Keep the scroll anchor attached to the message, not its optional separator. */}
        {IS_WEB ? <View testID={`trip-chat-row-${item.id}`}>{row}</View> : row}
      </>
    },
    [currentUserIdNum, names, styles, colors, timestamps],
  )

  const keyExtractor = useCallback((item: TripChatMessage) => String(item.id), [])

  // ── Загрузка треда ──
  if (threadQuery.isLoading && online) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonWrap}>
          <SkeletonLoader width="60%" height={32} borderRadius={16} />
          <SkeletonLoader width="80%" height={32} borderRadius={16} style={styles.skeletonRight} />
          <SkeletonLoader width="50%" height={32} borderRadius={16} />
        </View>
      </View>
    )
  }

  if (!owner || threadQuery.isError || !thread || accessDenied) {
    return (
      <View style={[styles.container, styles.center]}>
        <Feather name="message-circle" size={28} color={colors.textMuted} />
        <Text style={styles.stateText} accessibilityRole="alert">{!online
          ? i18nT('tripsStatic:tripChat.history.offline')
          : i18nT('trips:components.trips.chat.TripChatPanel.ne_udalos_zagruzit_chat_poezdki_53161e42')}</Text>
        {!!owner && online ? <Button variant="outline" size="sm" label={i18nT('tripsStatic:tripChat.history.retry')}
          disabled={refusedReadLease === markLease} onPress={() => accessDenied ? refreshLatest() : void threadQuery.refetch()} /> : null}
      </View>
    )
  }

  const statusLabel = STATUS_LABELS[thread.status] ?? thread.status

  return (
    <View style={styles.container}>
      <View style={styles.statusRow}>
        <View
          style={[
            styles.statusChip,
            isArchived
              ? { backgroundColor: colors.surfaceMuted }
              : { backgroundColor: colors.successSoft },
          ]}
        >
          <Feather
            name={isArchived ? 'archive' : 'message-circle'}
            size={14}
            color={isArchived ? colors.textSecondary : colors.success}
          />
          <Text
            style={[
              styles.statusChipText,
              { color: isArchived ? colors.textSecondary : colors.success },
            ]}
          >
            {statusLabel}
          </Text>
        </View>
      </View>

      {messagesQuery.isLoading && online && messages.length === 0 ? (
        <View style={styles.skeletonWrap}>
          <SkeletonLoader width="55%" height={36} borderRadius={14} />
          <SkeletonLoader width="70%" height={36} borderRadius={14} style={styles.skeletonRight} />
          <SkeletonLoader width="45%" height={36} borderRadius={14} />
        </View>
      ) : messages.length === 0 && !messagesQuery.data ? (
        <View style={[styles.center, styles.emptyWrap]}>
          <Text style={styles.stateText} accessibilityRole="alert">{!online
            ? i18nT('tripsStatic:tripChat.history.offline') : i18nT('tripsStatic:tripChat.history.failed')}</Text>
          {online ? <Button variant="outline" size="sm" label={i18nT('tripsStatic:tripChat.history.retry')}
            onPress={refreshLatest} /> : null}
        </View>
      ) : messages.length === 0 ? (
        <View style={[styles.center, styles.emptyWrap]}>
          <Feather name="message-square" size={26} color={colors.textMuted} />
          <Text style={styles.stateText}>
            {messagesQuery.hasNextPage
              ? i18nT('tripsStatic:tripChat.history.noVisible')
              : isArchived
                ? i18nT('trips:components.trips.chat.TripChatPanel.v_etom_chate_ne_bylo_soobscheniy_15d6f4b5')
                : i18nT('trips:components.trips.chat.TripChatPanel.soobscheniy_poka_net_nachnite_obschenie_8b02574d')}
          </Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          testID="trip-chat-history"
          data={messages}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={styles.messagesList}
          maintainVisibleContentPosition={IS_WEB ? undefined : { minIndexForVisible: 0 }}
          onContentSizeChange={onListContentSize}
        />
      )}

      {messagesQuery.data ? (
        <View style={styles.historyControls}>
          {!online ? <Text style={styles.stateText}>{i18nT('tripsStatic:tripChat.history.offline')}</Text> : null}
          {online && messagesQuery.isError ? <Text style={styles.sendError} accessibilityRole="alert">{i18nT('tripsStatic:tripChat.history.failed')}</Text> : null}
          {markReadFailed ? <Text style={styles.stateText}>{i18nT('tripsStatic:tripChat.history.readFailed')}</Text> : null}
          <ButtonGroup>
            {messagesQuery.hasNextPage ? (
              <Button variant="outline" testID="trip-chat-load-older"
                label={i18nT(messagesQuery.isFetchNextPageError ? 'tripsStatic:tripChat.history.retry' : 'tripsStatic:tripChat.history.older')}
                disabled={!online || messagesQuery.isFetching} loading={messagesQuery.isFetchingNextPage} onPress={loadOlder} />
            ) : null}
            <Button variant="outline" testID="trip-chat-refresh-latest"
              label={i18nT(messagesQuery.hasMoreNewer ? 'tripsStatic:tripChat.history.newer' : 'tripsStatic:tripChat.history.refresh')}
              disabled={!online || messagesQuery.isFetching} loading={messagesQuery.isRefreshingLatest} onPress={refreshLatest} />
          </ButtonGroup>
        </View>
      ) : null}

      {sendFailed ? (
        <Text style={styles.sendError} accessibilityRole="alert">
          {i18nT('trips:components.trips.chat.TripChatPanel.sendFailed')}
        </Text>
      ) : null}
      {isArchived && text ? (
        <ScrollView style={styles.archivedDraft}>
          <Text style={styles.stateText} selectable>{text}</Text>
        </ScrollView>
      ) : null}
      {isArchived ? (
        <View style={styles.archiveBanner}>
          <Feather name="archive" size={16} color={colors.textSecondary} />
          <Text style={styles.archiveBannerText}>{i18nT('trips:components.trips.chat.TripChatPanel.poezdka_zavershena_chat_v_arhive_6952dd58')}</Text>
        </View>
      ) : (
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            editable={!sending}
            placeholder={i18nT('trips:components.trips.chat.TripChatPanel.napisat_soobschenie_d943bae5')}
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={MAX_MESSAGE_LENGTH}
            onKeyPress={handleKeyPress}
            accessibilityLabel={i18nT('trips:components.trips.chat.TripChatPanel.pole_vvoda_soobscheniya_chata_poezdki_b4d0f452')}
          />
          <Pressable
            onPress={handleSend}
            disabled={!canSend}
            style={[
              styles.sendButton,
              canSend ? styles.sendButtonEnabled : styles.sendButtonDisabled,
            ]}
            accessibilityRole="button"
            accessibilityLabel={i18nT('trips:components.trips.chat.TripChatPanel.otpravit_soobschenie_83c2aa07')}
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <Feather
                name="send"
                size={18}
                color={canSend ? colors.textInverse : colors.textMuted}
              />
            )}
          </Pressable>
        </View>
      )}
    </View>
  )
}

type Styles = ReturnType<typeof createStyles>

function ChatMessageRow({
  message,
  timestamp,
  isOwn,
  author,
  styles,
  colors,
}: {
  message: TripChatMessage
  timestamp: string
  isOwn: boolean
  author: string
  styles: Styles
  colors: ThemedColors
}) {
  // #2133 (Apple 1.2): чужое сообщение — «…» (пожаловаться / скрыть / заблокировать).
  const safetyRef = useMemo(
    () => (isOwn ? null : makeContentRef('trip_chat_message', message.id, message.senderId)),
    [isOwn, message.id, message.senderId],
  )
  const bubble = (
    <View
      style={[
        styles.bubble,
        isOwn
          ? [styles.bubbleOwn, { backgroundColor: colors.primary }]
          : [styles.bubbleOther, { backgroundColor: colors.surface, borderColor: colors.borderLight }],
      ]}
    >
      <Text style={[styles.author, { color: isOwn ? colors.textInverse : colors.textSecondary }]}>{author}</Text>
      <Text
        style={[styles.bubbleText, { color: isOwn ? colors.textInverse : colors.text }]}
        selectable
      >
        {message.text}
      </Text>
      {!!timestamp && (
        <Text
          style={[
            styles.bubbleTime,
            { color: isOwn ? colors.textInverse : colors.textMuted, opacity: isOwn ? 0.7 : 1 },
          ]}
        >
          {timestamp}
        </Text>
      )}
    </View>
  )
  if (isOwn) {
    return <View style={[styles.bubbleRow, styles.bubbleRowOwn]}>{bubble}</View>
  }
  return (
    <HiddenContentGate contentRef={safetyRef} style={styles.hiddenPlaceholder}>
      <View style={[styles.bubbleRow, styles.bubbleRowOther]}>
        <View style={styles.bubbleOtherLine}>
          {bubble}
          {safetyRef ? (
            <ContentSafetyActions
              contentRef={safetyRef}
              testIDPrefix={`trip-chat-message-${message.id}-safety`}
              style={styles.safetyTrigger}
            />
          ) : null}
        </View>
      </View>
    </HiddenContentGate>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    container: { flex: 1, minHeight: 200 },
    center: { alignItems: 'center', justifyContent: 'center' },
    statusRow: {
      flexDirection: 'row',
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingTop: DESIGN_TOKENS.spacing.sm,
      paddingBottom: DESIGN_TOKENS.spacing.xs,
    },
    statusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      paddingVertical: 4,
      borderRadius: DESIGN_TOKENS.radii.pill,
    },
    statusChipText: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold as any,
    },
    skeletonWrap: {
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.md,
      gap: DESIGN_TOKENS.spacing.sm,
    },
    skeletonRight: { alignSelf: 'flex-end' },
    emptyWrap: {
      flex: 1,
      paddingVertical: DESIGN_TOKENS.spacing.xxl,
      gap: DESIGN_TOKENS.spacing.sm,
    },
    stateText: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      textAlign: 'center',
      color: colors.textMuted,
    },
    historyControls: { paddingHorizontal: DESIGN_TOKENS.spacing.md, gap: DESIGN_TOKENS.spacing.xs },
    messagesList: {
      paddingVertical: DESIGN_TOKENS.spacing.sm,
    },
    bubbleRow: {
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    bubbleRowOwn: { alignItems: 'flex-end' },
    bubbleRowOther: { alignItems: 'flex-start' },
    bubble: {
      maxWidth: '75%' as any,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      borderRadius: DESIGN_TOKENS.radii.lg,
    },
    bubbleOwn: { borderBottomRightRadius: 4 },
    bubbleOther: { borderBottomLeftRadius: 4, borderWidth: 1, flexShrink: 1 },
    // Строка «баббл + …» на всю ширину, чтобы maxWidth баббла считался от колонки, а не от себя.
    bubbleOtherLine: { flexDirection: 'row', alignItems: 'flex-end', alignSelf: 'stretch' },
    safetyTrigger: { marginLeft: DESIGN_TOKENS.spacing.xxs },
    hiddenPlaceholder: {
      marginHorizontal: DESIGN_TOKENS.spacing.md,
      marginBottom: DESIGN_TOKENS.spacing.sm,
    },
    author: { fontSize: 12, fontWeight: '600' },
    bubbleText: {
      fontSize: 15,
      lineHeight: 21,
      ...(IS_WEB ? { wordBreak: 'break-word' as any } : {}),
    },
    daySeparator: { textAlign: 'center', color: colors.textMuted, fontSize: 12, marginVertical: 8 },
    bubbleTime: {
      fontSize: 11,
      marginTop: 4,
      textAlign: 'right',
    },
    sendError: { paddingHorizontal: DESIGN_TOKENS.spacing.md, color: colors.danger },
    archivedDraft: { maxHeight: 100, paddingHorizontal: DESIGN_TOKENS.spacing.md },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      borderTopWidth: 1,
      gap: DESIGN_TOKENS.spacing.xs,
      backgroundColor: colors.surface,
      borderColor: colors.borderLight,
    },
    input: {
      flex: 1,
      borderWidth: 1,
      borderRadius: DESIGN_TOKENS.radii.lg,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      fontSize: DESIGN_TOKENS.typography.sizes.md,
      maxHeight: 120,
      minHeight: 42,
      backgroundColor: colors.backgroundSecondary,
      color: colors.text,
      borderColor: colors.borderLight,
      ...(IS_WEB ? ({ outlineStyle: 'none' as any }) : {}),
    },
    sendButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendButtonEnabled: { backgroundColor: colors.primary },
    sendButtonDisabled: { backgroundColor: colors.backgroundSecondary },
    archiveBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.md,
      borderTopWidth: 1,
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.borderLight,
    },
    archiveBannerText: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: DESIGN_TOKENS.typography.weights.medium as any,
      color: colors.textSecondary,
    },
  })

export default TripChatPanel
