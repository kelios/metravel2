import { Platform, Text, TextInput } from 'react-native'

import BottomSheet from '@/components/ui/BottomSheet'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'

/**
 * #3650: ссылка на квест для ручного копирования, когда ни системный шеринг, ни буфер
 * обмена недоступны. Живёт отдельно от `questWizardShell.tsx`, чтобы оболочка мастера
 * не росла за счёт листа, который открывается только по этому отказу.
 */
export function QuestManualLinkSheet({ url, onClose }: { url: string; onClose: () => void }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const linkStyle = {
    color: colors.text,
    backgroundColor: colors.backgroundSecondary,
    padding: DESIGN_TOKENS.spacing.sm,
    minHeight: 44,
  }

  return (
    <BottomSheet visible onClose={onClose} title={t('questShareStatic:introShare.manualCopy')}>
      {Platform.OS === 'web' ? (
        <TextInput
          readOnly
          selectTextOnFocus
          accessibilityLabel={t('questShareStatic:introShare.questLink')}
          value={url}
          style={linkStyle}
        />
      ) : (
        <Text selectable style={linkStyle}>{url}</Text>
      )}
    </BottomSheet>
  )
}
