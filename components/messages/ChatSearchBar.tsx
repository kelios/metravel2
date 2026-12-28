import { StyleSheet, TextInput, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ToolActionsRow from '@/components/ui/ToolActionsRow'
import { Caption } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { searchInputAccessibilityProps } from '@/utils/webProps'

type Props = {
  value: string
  onChange: (value: string) => void
  onClose: () => void
  position: number
  total: number
  onSelect: (position: number) => void
  onLoadEarlier?: () => void
  onRetryJump?: () => void
  loading: boolean
}

export default function ChatSearchBar({
  value, onChange, onClose, position, total, onSelect, onLoadEarlier, onRetryJump, loading,
}: Props) {
  const colors = useThemedColors()
  const { isMobile } = useResponsive({ clientOnly: true })
  const { t } = useTranslation()
  const status = !value.trim() ? t('sharedStatic:dialogSearch.prompt')
    : total === 0 ? t('sharedStatic:dialogSearch.none')
      : t('sharedStatic:dialogSearch.status', {
        current: formatInteger(position + 1), total: formatInteger(total),
      })

  return (
    <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
      <View style={isMobile ? styles.row : styles.stack}>
        <TextInput
          {...searchInputAccessibilityProps()}
          style={[styles.input, isMobile && styles.mobileInput, { backgroundColor: colors.backgroundSecondary, color: colors.text }]}
          accessibilityLabel={t('sharedStatic:dialogSearch.open')}
          placeholder={t('messages:components.messages.ThreadList.poisk_b2d1212d')}
          placeholderTextColor={colors.textMuted}
          value={value}
          onChangeText={onChange}
          autoFocus
          autoCorrect={false}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onKeyPress={event => { if (event.nativeEvent.key === 'Escape') onClose() }}
          testID="chat-search-input"
        />
        <ToolActionsRow compact={isMobile} size="sm" actions={[
          {
            key: 'older', variant: 'ghost', label: t('sharedStatic:dialogSearch.older'),
            icon: <Feather name="chevron-up" size={18} color={colors.text} />,
            disabled: position + 1 >= total, onPress: () => onSelect(position + 1),
            testID: 'chat-search-older',
          },
          {
            key: 'newer', variant: 'ghost', label: t('sharedStatic:dialogSearch.newer'),
            icon: <Feather name="chevron-down" size={18} color={colors.text} />,
            disabled: position === 0, onPress: () => onSelect(position - 1),
            testID: 'chat-search-newer',
          },
          {
            key: 'close', variant: 'ghost', label: t('sharedStatic:dialogSearch.close'),
            icon: <Feather name="x" size={18} color={colors.text} />,
            onPress: onClose, testID: 'chat-search-close',
          },
        ]} />
      </View>
      <View style={styles.row}>
        <Caption style={styles.status} accessibilityLiveRegion="polite" testID="chat-search-status">
          {status}
        </Caption>
        {onRetryJump ? (
          <Button size="sm" variant="ghost" label={t('sharedStatic:dialogSearch.jump')}
            onPress={onRetryJump} testID="chat-search-jump" />
        ) : onLoadEarlier ? (
          <Button size="sm" variant="ghost" label={t('sharedStatic:dialogSearch.load')}
            onPress={onLoadEarlier} disabled={loading || !value.trim()}
            loading={loading} testID="chat-search-load" />
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  panel: {
    paddingHorizontal: DESIGN_TOKENS.spacing.md,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    borderBottomWidth: 1,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
  stack: { gap: DESIGN_TOKENS.spacing.xs },
  mobileInput: { flex: 1 },
  input: {
    minWidth: 0, minHeight: DESIGN_TOKENS.touchTarget.minHeight,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm, fontSize: DESIGN_TOKENS.typography.sizes.md,
    borderRadius: DESIGN_TOKENS.radii.sm,
  },
  status: { flex: 1, minWidth: 0 },
})
