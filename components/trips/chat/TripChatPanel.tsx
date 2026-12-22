import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { SkeletonLoader } from '@/components/ui/SkeletonLoader'
import ContentSafetyActions from '@/components/safety/ContentSafetyActions'
import HiddenContentGate from '@/components/safety/HiddenContentGate'
import { makeContentRef } from '@/types/contentSafety'
import { useAuthStore } from '@/stores/authStore'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'
import type { TripParticipant } from '@/api/plannedTrips'
import type { TripChatMessage, TripChatStatus } from '@/api/tripChat'
import {
  useMarkTripChatRead,
  useSendTripMessage,
  useTripChat,
  useTripChatMessages,
} from '@/hooks/useTripChatApi'
import { translate as i18nT } from '@/i18n'
import { formatDate } from '@/i18n/format'


const IS_WEB = Platform.OS === 'web'
const MAX_MESSAGE_LENGTH = 2000
const SEND_COOLDOWN_MS = 300

const STATUS_LABELS: Record<TripChatStatus, string> = {
  get planned() { return i18nT('tripsStatic:tripChat.status.planned') },
  get active() { return i18nT('tripsStatic:tripChat.status.active') },
  get archived() { return i18nT('tripsStatic:tripChat.status.archived') },
}

function formatTime(createdAt: string): string {
  try {
    const date = new Date(createdAt)
    return formatDate(date, { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function sortByCreatedAsc(messages: TripChatMessage[]): TripChatMessage[] {
  return [...messages].sort((a, b) => {
    const da = new Date(a.createdAt).getTime()
    const db = new Date(b.createdAt).getTime()
    if (da !== db) return da - db
    return a.id - b.id
  })
}

type TripChatProps = { tripId: number; participants?: Pick<TripParticipant, 'id' | 'name'>[] }

export function TripChatPanel({ tripId, participants = [] }: TripChatProps) {
  const owner = useAuthStore((s) => s.isAuthenticated ? s.userId : null)
  const threadQuery = useTripChat(tripId)
  const threadId = threadQuery.data?.threadId ?? null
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
  const thread = threadQuery.data
  const threadId = thread?.threadId ?? null

  const messagesQuery = useTripChatMessages(threadId)
  const sendMutation = useSendTripMessage()
  const markRead = useMarkTripChatRead(threadId)

  const isArchived = thread?.status === 'archived' || thread?.canPost === false

  const messages = useMemo(
    () => sortByCreatedAsc(messagesQuery.data ?? []),
    [messagesQuery.data],
  )

  // Пометить тред прочитанным после загрузки сообщений (один раз на набор).
  const lastMarkedRef = useRef<number | null>(null)
  useEffect(() => {
    if (!threadId || messages.length === 0) return
    if (!thread || thread.unreadCount === 0) return
    const lastId = messages[messages.length - 1]?.id
    if (lastId == null || lastMarkedRef.current === lastId) return
    lastMarkedRef.current = lastId
    markRead.mutate(lastId)
  }, [threadId, messages, thread, markRead])

  const [text, setText] = useState('')
  const [sendFailed, setSendFailed] = useState(false)
  const pendingRef = useRef(false)
  const activeRef = useRef(true)
  useEffect(() => {
    activeRef.current = true
    return () => { activeRef.current = false }
  }, [])
  const lastSentAtRef = useRef(0)
  const sending = sendMutation.isPending || pendingRef.current
  const canSend = !!owner && !!threadId && !isArchived && text.trim().length > 0 && !sending

  const handleSend = useCallback(() => {
    if (!threadId || isArchived || sending || pendingRef.current) return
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
  }, [isArchived, sending, text, sendMutation, owner, threadId, tripId])

  const handleKeyPress = useCallback(
    (e: { nativeEvent?: { key?: string; shiftKey?: boolean }; preventDefault?: () => void }) => {
      if (IS_WEB && e.nativeEvent?.key === 'Enter' && !e.nativeEvent?.shiftKey) {
        e.preventDefault?.()
        handleSend()
      }
    },
    [handleSend],
  )

  const renderItem = useCallback(
    ({ item }: { item: TripChatMessage }) => {
      const isOwn = currentUserIdNum != null && item.senderId === currentUserIdNum
      const name = names.get(item.senderId)?.trim()
      // The authorized participant roster is already displayed on this page.
      // Never use email-like fallback names as chat author identifiers.
      const author = isOwn ? i18nT('trips:components.trips.chat.TripChatPanel.you')
        : name && !name.includes('@') ? name : i18nT('trips:components.trips.chat.TripChatPanel.unknownAuthor')
      return <ChatMessageRow message={item} isOwn={isOwn} author={author} styles={styles} colors={colors} />
    },
    [currentUserIdNum, names, styles, colors],
  )

  const keyExtractor = useCallback((item: TripChatMessage) => String(item.id), [])

  // ── Загрузка треда ──
  if (threadQuery.isLoading) {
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

  if (threadQuery.isError || !thread) {
    return (
      <View style={[styles.container, styles.center]}>
        <Feather name="message-circle" size={28} color={colors.textMuted} />
        <Text style={styles.stateText}>{i18nT('trips:components.trips.chat.TripChatPanel.ne_udalos_zagruzit_chat_poezdki_53161e42')}</Text>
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
            size={13}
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

      {messagesQuery.isLoading && messages.length === 0 ? (
        <View style={styles.skeletonWrap}>
          <SkeletonLoader width="55%" height={36} borderRadius={14} />
          <SkeletonLoader width="70%" height={36} borderRadius={14} style={styles.skeletonRight} />
          <SkeletonLoader width="45%" height={36} borderRadius={14} />
        </View>
      ) : messages.length === 0 ? (
        <View style={[styles.center, styles.emptyWrap]}>
          <Feather name="message-square" size={26} color={colors.textMuted} />
          <Text style={styles.stateText}>
            {isArchived
              ? i18nT('trips:components.trips.chat.TripChatPanel.v_etom_chate_ne_bylo_soobscheniy_15d6f4b5')
              : i18nT('trips:components.trips.chat.TripChatPanel.soobscheniy_poka_net_nachnite_obschenie_8b02574d')}
          </Text>
        </View>
      ) : (
        <FlatList
          data={messages}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={styles.messagesList}
        />
      )}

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
  isOwn,
  author,
  styles,
  colors,
}: {
  message: TripChatMessage
  isOwn: boolean
  author: string
  styles: Styles
  colors: ThemedColors
}) {
  const time = formatTime(message.createdAt)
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
      {!!time && (
        <Text
          style={[
            styles.bubbleTime,
            { color: isOwn ? colors.textInverse : colors.textMuted, opacity: isOwn ? 0.7 : 1 },
          ]}
        >
          {time}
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
