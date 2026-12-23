import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import MessageBubble from '@/components/messages/MessageBubble'
import IconButton from '@/components/ui/IconButton'
import Button from '@/components/ui/Button'
import ActionListSheet, { type ActionListSheetItem } from '@/components/ui/ActionListSheet'
import ContentSafetyActions from '@/components/safety/ContentSafetyActions'
import { useContentSafetyActions } from '@/components/safety/useContentSafetyActions'
import { makeContentRef } from '@/types/contentSafety'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useIsScreenHeaderMobile } from '@/components/layout/ScreenHeaderContext'
import { SCREEN_HEADER_DESKTOP_PROPS } from '@/utils/webProps'
import SafetyNotice from '@/components/ui/SafetyNotice'
import type { Message } from '@/api/messages'
import { routes } from '@/utils/routes'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { optimizeImageUrl } from '@/utils/imageOptimization'
import { formatInteger, translate as i18nT } from '@/i18n'
import { type ChatListItem } from './messageTimeline'
import { useMessageTimeline } from './useMessageTimeline'


const SEND_COOLDOWN_MS = 300
const MAX_MESSAGE_LENGTH = 2000
const IS_WEB = Platform.OS === 'web'
const IS_IOS = Platform.OS === 'ios'

interface ChatViewProps {
  messages: Message[]
  loading: boolean
  historyError?: boolean
  onRetryHistory?: () => void
  sending: boolean
  currentUserId: string | null
  otherUserName: string
  otherUserAvatar?: string | null
  otherUserId?: number | null
  // The actual recipient set (not just the displayed peer) identifies a conversation.
  conversationKey?: string
  // false/rejection: restore the failed draft without overwriting newer input.
  onSend: (text: string) => void | boolean | Promise<void | boolean>
  onBack: () => void
  onLoadMore?: () => void
  hasMore?: boolean
  hideBackButton?: boolean
  onDeleteMessage?: (messageId: number) => void
  onDeleteThread?: () => void
  reserveBottomDock?: boolean
  // Текст последней ошибки отправки — показывается над композером.
  sendError?: string | null
  // Причина недоступности композера (осиротевший тред): вместо поля ввода
  // рендерится уведомление, отправка невозможна.
  composerDisabledReason?: string | null
}

function ChatView(props: ChatViewProps) {
  // Clear a draft synchronously by remounting the conversation subtree whenever
  // its owner or recipients change. A late send failure belongs to the old
  // instance and cannot restore text into another conversation (#4687).
  const key = JSON.stringify([props.currentUserId, props.otherUserId ?? null, props.conversationKey ?? null])
  return <ScopedChatView key={key} {...props} />
}

function ScopedChatView({
  messages,
  loading,
  historyError,
  onRetryHistory,
  sending,
  currentUserId,
  otherUserName,
  otherUserAvatar,
  otherUserId,
  onSend,
  onBack,
  onLoadMore,
  hasMore,
  hideBackButton,
  onDeleteMessage,
  onDeleteThread,
  reserveBottomDock = true,
  sendError,
  composerDisabledReason,
}: ChatViewProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const router = useRouter()
  const insets = useSafeAreaInsets()
  // Capture the keyboard height to lift the composer above it. This app's RN root
  // does NOT shrink under the keyboard (confirmed on device: with adjustResize the
  // input still rendered behind the keyboard), so KeyboardAvoidingView can't be
  // relied on — we translate the composer up by the real keyboard height instead.
  const [keyboardHeight, setKeyboardHeight] = useState(0)
  useEffect(() => {
    if (IS_WEB) return
    const updateKeyboardHeight = (height: number | undefined) =>
      setKeyboardHeight(height ?? 0)
    const show = Keyboard.addListener('keyboardDidShow', (e) =>
      updateKeyboardHeight(e.endCoordinates?.height),
    )
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0))
    const frame = IS_IOS
      ? Keyboard.addListener('keyboardDidChangeFrame', (e) => {
          // iOS reports a hide when the iPad keyboard becomes floating/undocked.
          // Ignore later floating-frame moves instead of reserving a bottom inset.
          if (Keyboard.isVisible()) updateKeyboardHeight(e.endCoordinates?.height)
        })
      : null

    // ChatView can mount while a keyboard opened by the previous messages panel
    // is still visible, after keyboardDidShow has already fired.
    updateKeyboardHeight(Keyboard.metrics()?.height)

    return () => {
      show.remove()
      hide.remove()
      frame?.remove()
    }
  }, [])
  // At rest the global tab bar (BottomDock, an absolute overlay) covers the bottom,
  // so reserve its height + home-indicator inset. While the native keyboard is
  // open, lift the composer by the measured keyboard height. This is deliberately
  // manual on iOS too: ChatView is nested below app/route headers, so a fixed
  // KeyboardAvoidingView offset does not describe its actual screen origin.
  // On web, MessagesScreen itself follows visualViewport, so the list shrinks and
  // the composer remains above both browser chrome and the soft keyboard.
  //
  // Android caveat: RN reports the keyboard height as `imeInsets.bottom -
  // systemBars.bottom` (ReactRootView.checkForKeyboardEvents), i.e. WITHOUT the
  // navigation-bar inset, while under edge-to-edge our root view spans behind that
  // bar. Lifting by the reported height alone leaves the composer overlapped by
  // exactly the nav-bar height, so add insets.bottom back.
  const dockPadding = useScrollBottomPadding(DESIGN_TOKENS.spacing.sm)
  const composerBottomInset = IS_WEB
    ? 0
    : keyboardHeight > 0
      // iOS reports the docked keyboard through the bottom of the screen, including
      // the home-indicator area. Android excludes its navigation-bar inset.
      // Клавиатура — отдельный механизм (#1072), не резерв дока.
      ? keyboardHeight + (IS_IOS ? 0 : insets.bottom) + DESIGN_TOKENS.spacing.xs
      : reserveBottomDock
        ? dockPadding
        : insets.bottom + DESIGN_TOKENS.spacing.sm

  const [text, setText] = useState('')
  const textRef = useRef('')
  const setDraft = useCallback((value: string) => {
    textRef.current = value
    setText(value)
  }, [])
  const [failedDraft, setFailedDraft] = useState<string | null>(null)
  const failedDraftRef = useRef<string | null>(null)
  const keepFailedDraft = useCallback((value: string | null) => {
    failedDraftRef.current = value
    setFailedDraft(value)
  }, [])
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const lastSentAtRef = useRef(0)
  const currentUserIdNum = useMemo(() => {
    const n = Number(currentUserId)
    return Number.isFinite(n) ? n : null
  }, [currentUserId])

  const send = useCallback((draft: string, retry: boolean) => {
    if (sending || pendingRef.current || composerDisabledReason) return
    if (!retry) {
      if (failedDraftRef.current) return
      const now = Date.now()
      if (now - lastSentAtRef.current < SEND_COOLDOWN_MS) return
      lastSentAtRef.current = now
    }
    pendingRef.current = true
    setPending(true)
    if (!retry) setDraft('')
    void (async () => {
      let ok = false
      try {
        ok = (await onSend(draft)) !== false
      } catch {
        // A rejected transport is also a failed draft, not a lost message.
      }
      if (retry) {
        if (ok) keepFailedDraft(null)
      } else if (!ok) {
        if (textRef.current.length > 0) keepFailedDraft(draft)
        else setDraft(draft)
      }
      pendingRef.current = false
      setPending(false)
    })()
  }, [onSend, sending, composerDisabledReason, setDraft, keepFailedDraft])

  const handleSend = useCallback(() => {
    const draft = textRef.current.trim()
    if (draft) send(draft, false)
  }, [send])

  const retryFailed = useCallback(() => {
    if (failedDraftRef.current) send(failedDraftRef.current, true)
  }, [send])

  const discardFailed = useCallback(() => {
    if (!pendingRef.current) keepFailedDraft(null)
  }, [keepFailedDraft])

  const handleOpenProfile = useCallback(() => {
    if (otherUserId) router.push(routes.user(otherUserId))
  }, [otherUserId, router])

  const listItems = useMessageTimeline(messages)

  const renderItem = useCallback(
    ({ item }: { item: ChatListItem }) => {
      if (item.type === 'dateSeparator') {
        return <DateSeparator label={item.label} styles={styles} />
      }
      const msg = item.data
      const isOwn = msg.sender === currentUserIdNum
      return (
        <MessageBubble
          message={msg}
          isOwn={isOwn}
          onDelete={isOwn && onDeleteMessage ? () => onDeleteMessage(msg.id) : undefined}
        />
      )
    },
    [currentUserIdNum, onDeleteMessage, styles],
  )

  const keyExtractor = useCallback(
    (item: ChatListItem) =>
      item.type === 'dateSeparator' ? item.key : String(item.data.id),
    [],
  )

  const busy = sending || pending
  const canSend = text.trim().length > 0 && !busy && !failedDraft

  return (
    <View style={styles.container}>
      <ChatHeader
        styles={styles}
        colors={colors}
        hideBackButton={hideBackButton}
        onBack={onBack}
        otherUserName={otherUserName}
        otherUserAvatar={otherUserAvatar}
        otherUserId={otherUserId}
        onOpenProfile={handleOpenProfile}
        onDeleteThread={onDeleteThread}
      />

      <SafetyNotice storageKey="messages-contact-exchange" style={styles.safetyNotice} />

      {loading && messages.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primaryDark} />
        </View>
      ) : (
        <FlatList
          testID="messages-scroll-list"
          style={styles.messagesScroller}
          data={listItems}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          inverted
          contentContainerStyle={styles.messagesList}
          onEndReached={hasMore && !historyError ? onLoadMore : undefined}
          onEndReachedThreshold={0.3}
          ListEmptyComponent={!historyError ? (
            <View style={styles.emptyChat}>
              <Text style={styles.emptyChatText}>
                {i18nT('messages:components.messages.ChatView.nachnite_dialog_napishite_soobschenie_20378a9c')}</Text>
            </View>
          ) : undefined}
        />
      )}

      {historyError ? (
        <View style={styles.failedDraftBox}>
          <Text style={styles.sendError} accessibilityRole="alert">
            {i18nT('messages:components.messages.ChatView.historyLoadFailed')}
          </Text>
          {onRetryHistory ? <Button variant="outline" size="sm" label={i18nT('sharedStatic:errors.retry')}
            onPress={onRetryHistory} loading={loading} disabled={loading} /> : null}
        </View>
      ) : null}

      {sendError ? (
        <Text
          style={styles.sendError}
          accessibilityLiveRegion="polite"
          testID="message-send-error"
        >
          {sendError}
        </Text>
      ) : null}

      {failedDraft && !composerDisabledReason ? (
        <View style={styles.failedDraftBox} testID="message-failed-draft">
          <Text style={styles.failedDraftTitle} accessibilityLiveRegion="polite">
            {i18nT('messages:components.messages.ChatView.failedDraft')}
          </Text>
          <ScrollView style={styles.failedDraftScroll} nestedScrollEnabled>
            <Text style={styles.failedDraftText}>{failedDraft}</Text>
          </ScrollView>
          <View style={styles.failedDraftActions}>
            <IconButton
              icon={<Feather name="rotate-cw" size={16} color={colors.primaryDark} />}
              label={i18nT('messages:components.messages.ChatView.retryFailedDraft')}
              showLabel
              disabled={busy}
              onPress={retryFailed}
              size="sm"
            />
            <IconButton
              icon={<Feather name="x" size={16} color={colors.textMuted} />}
              label={i18nT('messages:components.messages.ChatView.discardFailedDraft')}
              showLabel
              disabled={busy}
              onPress={discardFailed}
              size="sm"
            />
          </View>
        </View>
      ) : null}

      {composerDisabledReason ? (
        <View
          testID="message-composer-disabled"
          style={[
            styles.inputContainer,
            styles.composerDisabled,
            { paddingBottom: typeof composerBottomInset === 'string' || composerBottomInset > 0
              ? asBottomDimension(composerBottomInset)
              : DESIGN_TOKENS.spacing.sm },
          ]}
        >
          <Text style={styles.composerDisabledText}>{composerDisabledReason}</Text>
        </View>
      ) : (
        <ChatComposer
          styles={styles}
          colors={colors}
          text={text}
          onChangeText={setDraft}
          onSend={handleSend}
          canSend={canSend}
          sending={busy}
          bottomInset={composerBottomInset}
        />
      )}
    </View>
  )
}

type Styles = ReturnType<typeof createStyles>

const DateSeparator = memo(function DateSeparator({
  label,
  styles,
}: {
  label: string
  styles: Styles
}) {
  return (
    <View style={styles.dateSeparator}>
      <View style={styles.dateSeparatorLine} />
      <Text style={styles.dateSeparatorText}>{label}</Text>
      <View style={styles.dateSeparatorLine} />
    </View>
  )
})

function ChatHeader({
  styles,
  colors,
  hideBackButton,
  onBack,
  otherUserName,
  otherUserAvatar,
  otherUserId,
  onOpenProfile,
  onDeleteThread,
}: {
  styles: Styles
  colors: ThemedColors
  hideBackButton?: boolean
  onBack: () => void
  otherUserName: string
  otherUserAvatar?: string | null
  otherUserId?: number | null
  onOpenProfile: () => void
  onDeleteThread?: () => void
}) {
  // #2115 (правило #2101): «Удалить диалог» — действие над диалогом экрана. Телефон —
  // подписанный пункт «⋯» (destructive), desktop — иконка с подписью; везде через
  // подтверждение (раньше удаление шло сразу).
  // #2133 (Apple 1.2): жалоба/блок собеседника — пункты того же «⋯» перед
  // destructive «Удалить диалог» (destructive-последним); desktop — кнопка «…» рядом.
  const isPhone = useIsScreenHeaderMobile()
  const [actionsOpen, setActionsOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const deleteLabel = i18nT('messages:components.messages.ChatView.udalit_dialog_a1169aef')
  const userRef = useMemo(() => makeContentRef('user', otherUserId, otherUserId), [otherUserId])
  const safety = useContentSafetyActions({
    contentRef: userRef,
    authorName: otherUserName,
    testIDPrefix: 'chat-header-safety',
  })
  const actions = useMemo<ActionListSheetItem[]>(
    () => [
      ...safety.items,
      ...(onDeleteThread
        ? [
            {
              key: 'delete-thread',
              label: deleteLabel,
              icon: 'trash-2' as const,
              destructive: true,
              onPress: () => setConfirmOpen(true),
              testID: 'chat-header-delete-thread',
            },
          ]
        : []),
    ],
    [deleteLabel, onDeleteThread, safety.items],
  )
  const hasDesktopActions = Boolean(onDeleteThread) || safety.available
  // #3511: шапка ведёт в профиль собеседника — на web это `<a href="/user/<id>">`.
  // Без id собеседника перехода нет: не ссылка.
  const profileLinkProps = otherUserId
    ? webLinkPressProps({ href: String(routes.user(otherUserId)), navigate: onOpenProfile })
    : {}
  return (
    <View style={styles.header}>
      {!hideBackButton && (
        <Pressable
          onPress={onBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={i18nT('messages:components.messages.ChatView.nazad_k_spisku_dialogov_292f1be1')}
        >
          <Feather name="arrow-left" size={22} color={colors.text} />
        </Pressable>
      )}
      <Pressable
        {...profileLinkProps}
        disabled={!otherUserId}
        style={styles.headerProfileLink}
        accessibilityRole={otherUserId ? 'link' : undefined}
        accessibilityLabel={i18nT('messages:components.messages.ChatView.profil_value1_45263dd4', { value1: otherUserName })}
      >
        <View style={styles.headerAvatar}>
          {otherUserAvatar ? (
            <Image source={{ uri: optimizeImageUrl(otherUserAvatar, { width: 72, quality: 70, fit: 'cover' }) ?? otherUserAvatar }} style={styles.headerAvatarImage} />
          ) : (
            <Feather name="user" size={18} color={colors.primaryDark} />
          )}
        </View>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {otherUserName}
        </Text>
      </Pressable>
      {actions.length > 0 && isPhone ? (
        <>
          <IconButton
            icon={<Feather name="more-horizontal" size={18} color={colors.textSecondary} />}
            label={i18nT('common:screenHeader.more')}
            size="sm"
            onPress={() => setActionsOpen(true)}
            testID="chat-header-more"
          />
          <ActionListSheet
            visible={actionsOpen}
            onClose={() => setActionsOpen(false)}
            title={otherUserName}
            actions={actions}
          >
            {safety.hasBlock ? (
              <Text style={styles.headerSafetyHint}>{i18nT('sharedStatic:contentSafety.blockHint')}</Text>
            ) : null}
          </ActionListSheet>
        </>
      ) : null}
      {hasDesktopActions && !isPhone ? (
        <View {...SCREEN_HEADER_DESKTOP_PROPS} style={styles.headerDesktopActions}>
          <ContentSafetyActions
            contentRef={userRef}
            authorName={otherUserName}
            testIDPrefix="chat-header-safety"
          />
          {onDeleteThread ? (
            <IconButton
              icon={<Feather name="trash-2" size={16} color={colors.textSecondary} />}
              label={deleteLabel}
              size="sm"
              onPress={() => setConfirmOpen(true)}
              showTooltip={IS_WEB}
              testID="chat-header-delete"
            />
          ) : null}
        </View>
      ) : null}
      {isPhone ? safety.overlay : null}
      {onDeleteThread ? (
        <ConfirmDialog
          visible={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false)
            onDeleteThread()
          }}
          title={i18nT('messages:components.messages.ThreadList.udalit_dialog_690a8668')}
          message={i18nT('messages:components.messages.ThreadList.vy_uvereny_chto_hotite_udalit_etot_dialog_cdd9a62d')}
          confirmText={i18nT('common:action.delete')}
          confirmTestID="chat-header-delete-confirm"
        />
      ) : null}
    </View>
  )
}

function ChatComposer({
  styles,
  colors,
  text,
  onChangeText,
  onSend,
  canSend,
  sending,
  bottomInset,
}: {
  styles: Styles
  colors: ThemedColors
  text: string
  onChangeText: (v: string) => void
  onSend: () => void
  canSend: boolean
  sending: boolean
  bottomInset: number | string
}) {
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null)
  const composing = useRef(false)
  useEffect(() => {
    if (!IS_WEB) return
    // React Native Web does not forward composition props to the textarea.
    // Listen on this composer only; native keyboards keep their normal behavior.
    const input = inputRef.current
    if (!(input instanceof HTMLElement)) return
    const start = () => { composing.current = true }
    const end = () => { composing.current = false }
    input.addEventListener('compositionstart', start)
    input.addEventListener('compositionend', end)
    input.addEventListener('blur', end)
    return () => {
      input.removeEventListener('compositionstart', start)
      input.removeEventListener('compositionend', end)
      input.removeEventListener('blur', end)
      end()
    }
  }, [])

  const handleKeyPress = useCallback((event: {
    nativeEvent?: { key?: string; shiftKey?: boolean; isComposing?: boolean; keyCode?: number }
    preventDefault?: () => void
  }) => {
    const key = event.nativeEvent
    if (!IS_WEB || key?.key !== 'Enter' || key.shiftKey
      || composing.current || key.isComposing || key.keyCode === 229) return
    event.preventDefault?.()
    onSend()
  }, [onSend])

  const sendButtonStyle = useCallback(
    ({ pressed }: { pressed: boolean }) => [
      styles.sendButton,
      canSend ? styles.sendButtonEnabled : styles.sendButtonDisabled,
      pressed && canSend && styles.sendButtonPressed,
    ],
    [canSend, styles],
  )

  // TextInput's native/web maxLength counts UTF-16 units. This is the actual
  // 2000-unit composer budget (stricter than the server's 10000 code points).
  const remaining = Math.max(0, MAX_MESSAGE_LENGTH - text.length)
  const showCounter = remaining <= 200
  const limitLabel = i18nT('messages:components.messages.ChatView.inputLimit', {
    remaining: formatInteger(remaining), limit: formatInteger(MAX_MESSAGE_LENGTH),
  })
  const handleChange = (value: string) => {
    let clipped = value.slice(0, MAX_MESSAGE_LENGTH)
    if (clipped.length === MAX_MESSAGE_LENGTH && /[\uD800-\uDBFF]$/.test(clipped)) clipped = clipped.slice(0, -1)
    onChangeText(clipped)
  }
  return (
    <View
      testID="message-composer"
      style={[
        styles.inputContainer,
        { paddingBottom: typeof bottomInset === 'string' || bottomInset > 0
          ? asBottomDimension(bottomInset)
          : DESIGN_TOKENS.spacing.sm },
      ]}
    >
      <View style={styles.inputColumn}>
      <TextInput
        ref={inputRef}
        style={styles.input}
        value={text}
        onChangeText={handleChange}
        placeholder={i18nT('messages:components.messages.ChatView.napisat_soobschenie_b25c0db0')}
        placeholderTextColor={colors.textMuted}
        multiline
        maxLength={MAX_MESSAGE_LENGTH}
        onKeyPress={handleKeyPress}
        accessibilityLabel={i18nT('messages:components.messages.ChatView.pole_vvoda_soobscheniya_ad55b6dc')}
      />
      {showCounter ? <Text style={styles.inputCounter} testID="message-input-counter" accessibilityLiveRegion="none">{limitLabel}</Text> : null}
      </View>
      <Pressable
        onPress={onSend}
        disabled={!canSend}
        style={sendButtonStyle}
        accessibilityRole="button"
        accessibilityLabel={i18nT('messages:components.messages.ChatView.otpravit_soobschenie_a91ab20b')}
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
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    container: { flex: 1, minHeight: 0, overflow: 'hidden' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      borderBottomWidth: 1,
      minHeight: 56,
      backgroundColor: colors.surface,
      borderColor: colors.borderLight,
    },
    backButton: {
      padding: DESIGN_TOKENS.spacing.xs,
      marginRight: DESIGN_TOKENS.spacing.xs,
    },
    headerProfileLink: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    headerAvatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: DESIGN_TOKENS.spacing.sm,
      overflow: 'hidden',
      backgroundColor: colors.primarySoft,
    },
    headerAvatarImage: { width: 36, height: 36, borderRadius: 18 },
    headerTitle: {
      flex: 1,
      fontSize: DESIGN_TOKENS.typography.sizes.md,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold as any,
      color: colors.text,
    },
    headerDesktopActions: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
    headerSafetyHint: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textMuted,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingBottom: DESIGN_TOKENS.spacing.sm,
    },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    safetyNotice: {
      marginHorizontal: DESIGN_TOKENS.spacing.md,
      marginTop: DESIGN_TOKENS.spacing.sm,
    },
    messagesList: { paddingVertical: DESIGN_TOKENS.spacing.sm },
    messagesScroller: { flex: 1, minHeight: 0 },
    emptyChat: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: DESIGN_TOKENS.spacing.xxl,
    },
    emptyChatText: {
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      textAlign: 'center',
      color: colors.textMuted,
    },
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
    sendError: {
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.danger,
      backgroundColor: colors.dangerSoft,
    },
    failedDraftBox: {
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
      gap: DESIGN_TOKENS.spacing.xs,
      backgroundColor: colors.dangerSoft,
    },
    failedDraftTitle: { fontSize: DESIGN_TOKENS.typography.sizes.sm, color: colors.danger },
    failedDraftScroll: { maxHeight: 100 },
    failedDraftText: { fontSize: DESIGN_TOKENS.typography.sizes.sm, color: colors.text },
    failedDraftActions: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.xs },
    composerDisabled: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    composerDisabledText: {
      flex: 1,
      textAlign: 'center',
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.textMuted,
    },
    inputColumn: { flex: 1, minWidth: 0 },
    inputCounter: {
      textAlign: 'right',
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      color: colors.textMuted,
      marginTop: DESIGN_TOKENS.spacing.xxs,
    },
    input: {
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
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendButtonEnabled: { backgroundColor: colors.primary },
    sendButtonDisabled: { backgroundColor: colors.backgroundSecondary },
    sendButtonPressed: { opacity: 0.85 },
    dateSeparator: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: DESIGN_TOKENS.spacing.lg,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      gap: DESIGN_TOKENS.spacing.sm,
    },
    dateSeparatorLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.borderLight,
    },
    dateSeparatorText: {
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      fontWeight: DESIGN_TOKENS.typography.weights.medium as any,
      color: colors.textMuted,
    },
  })

export default memo(ChatView)
