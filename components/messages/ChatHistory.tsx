import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ActivityIndicator, FlatList, Text, View } from 'react-native'

import type { Message } from '@/api/messages'
import SafetyNotice from '@/components/ui/SafetyNotice'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useHiddenContentStore } from '@/stores/hiddenContentStore'
import { contentRefKey, toContentId } from '@/types/contentSafety'
import type { ChatViewStyles } from './ChatView'
import ChatSearchBar from './ChatSearchBar'
import MessageBubble from './MessageBubble'
import type { ChatListItem } from './messageTimeline'
import { useMessageTimeline } from './useMessageTimeline'
import { useMessageJump } from './useMessageJump'

type HistoryProps = {
  styles: ChatViewStyles
  currentUserId: string | null
  messages: Message[]
  loading: boolean
  hasMore?: boolean
  historyError?: boolean
  onLoadMore?: () => void
  onDeleteMessage?: (id: number) => void
  renderHeader: (onSearch?: () => void) => ReactNode
}

// Zustand omits persist when browser storage is inaccessible.
const noHydration = () => false
const noSubscription = () => () => undefined
const rowKey = (row: ChatListItem) =>
  row.type === 'dateSeparator' ? row.key : `${row.data.thread}:${row.data.id}`

export default function ChatHistory(props: HistoryProps) {
  const { currentUserId, messages } = props
  const owner = useQueryOwner()
  const hidden = useHiddenContentStore(state => owner ? state.byOwner[owner] : undefined)
  const hydrated = useSyncExternalStore(
    useHiddenContentStore.persist?.onFinishHydration ?? noSubscription,
    useHiddenContentStore.persist?.hasHydrated ?? noHydration,
    noHydration,
  )
  const rows = useMemo(() => {
    const keys = new Set(hidden)
    const result: Message[] = []
    for (const message of messages) {
      // Deletion normally removes the row in useMessages. Ignore tombstones too.
      if ('is_deleted' in message && message.is_deleted) continue
      // Keep the #2133 "Show" placeholder, never its original text in the timeline.
      const masked = keys.has(contentRefKey({ content_type: 'message', object_id: message.id }))
      result.push(masked ? { ...message, text: '' } : message)
    }
    return result
  }, [messages, hidden])
  const thread = rows[0]?.thread
  // The history hook already gates membership. Reject stale, empty and mixed snapshots
  // even when a virtual and a resolved thread share the same recipient set.
  const searchable = hydrated && owner === currentUserId && toContentId(owner) !== null
    && Number.isSafeInteger(thread) && thread > 0 && rows.every(row => row.thread === thread)
  return (
    <ScopedHistory
      key={searchable ? `${owner}:${thread}` : 'unavailable'}
      {...props} messages={rows} searchable={searchable}
    />
  )
}

function ScopedHistory({
  styles, messages, currentUserId, loading, historyError, hasMore, onLoadMore, onDeleteMessage,
  searchable, renderHeader,
}: HistoryProps & { searchable: boolean }) {
  const colors = useThemedColors()
  const { t } = useTranslation()
  const items = useMessageTimeline(messages)
  const [query, setQuery] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const searching = query !== null
  const term = query?.trim().toLowerCase()
  const results = useMemo(() => {
    const found: { id: number; index: number; key: string }[] = []
    if (term) items.forEach((row, index) => {
      if (row.type === 'message' && row.data.text.toLowerCase().includes(term)) {
        found.push({ id: row.data.id, index, key: rowKey(row) })
      }
    })
    return found
  }, [items, term])
  const position = Math.max(0, results.findIndex(match => match.id === selectedId))
  const target = results[position]
  const { jumpProps, missed, retry } = useMessageJump(target)
  const updateQuery = (value: string | null) => {
    // A refined search may keep the same first hit after the user scrolled away.
    if (target && value && value.trim().toLowerCase() !== term) retry()
    setSelectedId(null)
    setQuery(value)
  }
  const inFlight = useRef(false)
  const loadEarlier = async () => {
    if (!hasMore || loading || historyError || inFlight.current || !onLoadMore) return
    inFlight.current = true
    try {
      await onLoadMore()
    } finally {
      inFlight.current = false
    }
  }

  const renderItem = useCallback(({ item }: { item: ChatListItem }) => {
    if (item.type === 'dateSeparator') {
      return (
        <View style={styles.dateSeparator}>
          <View style={styles.dateSeparatorLine} />
          <Text style={styles.dateSeparatorText}>{item.label}</Text>
          <View style={styles.dateSeparatorLine} />
        </View>
      )
    }
    const message = item.data
    const own = message.sender === Number(currentUserId)
    const active = target?.id === message.id
    return (
      <View testID={active ? 'chat-search-hit' : undefined}
        style={active ? { backgroundColor: colors.primarySoft } : undefined}>
        <MessageBubble
          message={message} isOwn={own}
          onDelete={own && onDeleteMessage ? () => onDeleteMessage(message.id) : undefined}
        />
      </View>
    )
  }, [colors.primarySoft, currentUserId, onDeleteMessage, styles, target?.id])

  return (
    <>
      {searching ? (
        <ChatSearchBar
          value={query} onChange={updateQuery} onClose={() => updateQuery(null)}
          position={position} total={results.length}
          onSelect={index => { if (results[index]) setSelectedId(results[index].id) }}
          loading={loading} onRetryJump={missed ? retry : undefined}
          onLoadEarlier={hasMore && onLoadMore && !historyError ? loadEarlier : undefined}
        />
      ) : renderHeader(searchable ? () => updateQuery('') : undefined)}
      <SafetyNotice storageKey="messages-contact-exchange" style={styles.safetyNotice} />
      {loading && messages.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primaryDark} />
        </View>
      ) : (
        <FlatList
          {...jumpProps}
          testID="messages-scroll-list"
          style={styles.messagesScroller}
          data={items}
          keyExtractor={rowKey}
          renderItem={renderItem}
          inverted
          contentContainerStyle={styles.messagesList}
          onEndReached={!searching && hasMore && !historyError ? onLoadMore : undefined}
          onEndReachedThreshold={0.3}
          ListEmptyComponent={!historyError ? (
            <View style={styles.emptyChat}>
              <Text style={styles.emptyChatText}>
                {t('messages:components.messages.ChatView.nachnite_dialog_napishite_soobschenie_20378a9c')}
              </Text>
            </View>
          ) : undefined}
        />
      )}
    </>
  )
}
