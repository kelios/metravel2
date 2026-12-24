import { memo, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import Button from '@/components/ui/Button'
import { translate as i18nT } from '@/i18n'

interface Props {
  /** Запрос реально грузится (RQ `isFetching`), а не disabled/idle. */
  isFetching: boolean
  /** В кэше есть пригодные для отрисовки данные. */
  hasData: boolean
  /** Authoritative read failed; a successful empty payload is not an error. */
  isError?: boolean
  onRetry?: () => void
  /** Текст пустого состояния. null/undefined — пустое состояние не рисуем. */
  emptyText?: string | null
  children: ReactNode
}

/**
 * Терминальное состояние секции достижений без вечного спиннера.
 * - fetching без данных → индикатор загрузки.
 * - нет данных и не fetching (disabled/idle/empty) → пустой текст или ничего.
 * - есть данные → children.
 */
function SectionState({ isFetching, hasData, isError = false, onRetry, emptyText, children }: Props) {
  const colors = useThemedColors()

  const failure = isError ? (
    <View style={styles.failure} testID="achievement-load-error">
      <Text accessibilityLiveRegion="polite" style={[styles.empty, { color: colors.textMuted }]}>
        {i18nT(hasData ? 'achievements:loadState.refreshFailed' : 'achievements:loadState.failed')}
      </Text>
      {onRetry ? <Button label={i18nT('achievements:loadState.retry')} onPress={onRetry}
        variant="outline" size="sm" disabled={isFetching} loading={isFetching} testID="achievement-load-retry" /> : null}
    </View>
  ) : null

  if (hasData) return <>{failure}{children}</>

  if (isFetching) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primaryDark} />
      </View>
    )
  }

  if (failure) return failure

  if (emptyText == null) return null

  return (
    <Text style={[styles.empty, { color: colors.textMuted }]}>{emptyText}</Text>
  )
}

const styles = StyleSheet.create({
  failure: { gap: DESIGN_TOKENS.spacing.xs, paddingVertical: DESIGN_TOKENS.spacing.sm, alignItems: 'flex-start' },
  loading: { paddingVertical: DESIGN_TOKENS.spacing.lg, alignItems: 'center' },
  empty: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    lineHeight: 20,
  },
})

export default memo(SectionState)
