import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import type { createSettingsStyles } from '@/components/screens/settings/settings.styles'
import type { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { globalFocusStyles } from '@/styles/globalFocus'
import { Toggle } from '@/components/ui/Toggle'
import { usePushPreferences } from '@/hooks/usePushPreferences'
import { PUSH_CATEGORIES } from '@/api/pushPreferences'

type Props = {
  styles: ReturnType<typeof createSettingsStyles>
  colors: ReturnType<typeof useThemedColors>
}

export default function PushPreferenceCategories({ styles, colors }: Props) {
  const { t } = useTranslation()
  const { phase, retry, toggle } = usePushPreferences()
  const labels = {
    quest: [t('profile:components.settings.PushPreferenceCategories.questTitle'), t('profile:components.settings.PushPreferenceCategories.questMeta')],
    news: [t('profile:components.settings.PushPreferenceCategories.newsTitle'), t('profile:components.settings.PushPreferenceCategories.newsMeta')],
    social: [t('profile:components.settings.PushPreferenceCategories.socialTitle'), t('profile:components.settings.PushPreferenceCategories.socialMeta')],
  } as const
  return (
    <View style={styles.card} testID="push-preference-categories">
      <Text style={styles.cardTitle}>{t('profile:components.settings.PushPreferenceCategories.title')}</Text>
      <Text style={styles.cardMeta}>{t('profile:components.settings.PushPreferenceCategories.meta')}</Text>
      {phase.kind === 'loading' ? (
        <View style={styles.cardRow} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.primaryDark} accessibilityLabel={t('profile:components.settings.PushPreferenceCategories.loading')} />
          <Text style={styles.cardMeta}>{t('profile:components.settings.PushPreferenceCategories.loading')}</Text>
        </View>
      ) : phase.kind === 'error' ? (
        <>
          <Text style={styles.cardMeta} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {phase.operation === 'read' ? t('profile:components.settings.PushPreferenceCategories.readError') : t('profile:components.settings.PushPreferenceCategories.writeError')}
          </Text>
          <Pressable accessibilityRole="button" onPress={retry} accessibilityLabel={t('profile:components.settings.PushPreferenceCategories.reload')} style={[localStyles.retry, { borderColor: colors.border }, globalFocusStyles.focusable]}>
            <Text style={styles.cardTitle}>{t('profile:components.settings.PushPreferenceCategories.reload')}</Text>
          </Pressable>
        </>
      ) : (
        <>
          {PUSH_CATEGORIES.map(category => (
            <View key={category} style={[styles.cardRow, localStyles.row]}>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{labels[category][0]}</Text>
                <Text style={styles.cardMeta}>{labels[category][1]}</Text>
              </View>
              <Toggle
                testID={`push-category-${category}`}
                accessibilityLabel={labels[category][0]}
                disabled={phase.kind === 'saving'}
                value={phase.values[category]}
                onValueChange={() => toggle(category)}
                style={localStyles.touchTarget}
              />
            </View>
          ))}
          {phase.kind === 'saving' ? <Text style={styles.cardMeta} accessibilityLiveRegion="polite">{t('profile:components.settings.PushPreferenceCategories.saving')}</Text> : null}
        </>
      )}
    </View>
  )
}
const localStyles = StyleSheet.create({
  row: { minHeight: 48, gap: 12 },
  touchTarget: { minHeight: 48, minWidth: 48 },
  retry: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
})
