import { useEffect, useSyncExternalStore } from 'react'
import { Platform, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { Toggle } from '@/components/ui/Toggle'
import { translate as i18nT } from '@/i18n'
import { deviceHapticPreference } from '@/utils/hapticPreference'
import type { useThemedColors } from '@/hooks/useTheme'
import type { createSettingsStyles } from '@/components/screens/settings/settings.styles'

export default function HapticsSettingsSection({ styles, colors }: {
  styles: ReturnType<typeof createSettingsStyles>; colors: ReturnType<typeof useThemedColors>
}) {
  const state = useSyncExternalStore(deviceHapticPreference.subscribe, deviceHapticPreference.getSnapshot, deviceHapticPreference.getSnapshot)
  useEffect(() => { if (Platform.OS !== 'web') void deviceHapticPreference.load() }, [])
  if (Platform.OS === 'web') return null
  const title = i18nT('common:haptics.title')
  return <View style={styles.card}>
    <View style={styles.settingRow}>
      <View style={styles.settingTextBlock}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Feather name="smartphone" size={16} color={colors.primaryDark} />
          <Text style={styles.settingTitle}>{title}</Text>
        </View>
        <Text style={styles.settingMeta}>{i18nT('common:haptics.description')}</Text>
        {state.error && <Text style={styles.settingMeta} accessibilityLiveRegion="polite">{i18nT(state.error === 'read' ? 'common:haptics.readError' : 'common:haptics.writeError')}</Text>}
      </View>
      <Toggle testID="app-haptics-toggle" accessibilityLabel={title} value={state.enabled} disabled={!state.ready || state.saving}
        onValueChange={enabled => { void deviceHapticPreference.setEnabled(enabled) }} />
    </View>
  </View>
}
