import { Platform, StyleSheet } from 'react-native'

import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { selectGameRecord, useGameProgressStore } from '@/stores/gameProgressStore'
import { gameEditionKey, gameProgressKey, type GameActivity } from '../gameActivity'
import { useGameProgressOwner } from '../useGameProgressOwner'

export default function ColoringCompletion({ activity }: { activity: GameActivity }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const owner = useGameProgressOwner()
  const key = gameProgressKey(activity)
  const record = useGameProgressStore(selectGameRecord(owner, key))
  if (!owner || Platform.OS !== 'web') return null
  if (record?.status === 'completed') {
    return (
      <LinkPressable testID="passport-open" href="/profile?tab=overview" style={styles.link}>
        <Body muted aria-live="polite">{t('gamesStatic:passportSaved')}</Body>
        <Body variant="strong" color={colors.primaryText}>{t('gamesStatic:passportOpen')}</Body>
      </LinkPressable>
    )
  }
  return (
    <Button testID="passport-complete" variant="soft" label={t('gamesStatic:passportDone')}
      onPress={() => useGameProgressStore.getState().completeGame(owner, key, gameEditionKey(activity), null, new Date().toISOString())} />
  )
}

const styles = StyleSheet.create({
  link: { minHeight: DESIGN_TOKENS.touchTarget.minHeight, justifyContent: 'center' },
})
