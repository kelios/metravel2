import type { ReactNode } from 'react'
import { Platform, Pressable, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'

type ShellStyles = {
  sectionContainer?: StyleProp<ViewStyle>
  contentStable?: StyleProp<ViewStyle>
  webDeferredSection?: StyleProp<ViewStyle>
  sectionHeaderText?: StyleProp<TextStyle>
  sectionSubtitle?: StyleProp<TextStyle>
}

export function TravelWeatherShell({ colors, styles, weatherVisible, setWeatherVisible, children }: {
  colors: Pick<ThemedColors, 'text' | 'surface' | 'border'>
  styles: ShellStyles
  weatherVisible: boolean
  setWeatherVisible: (visible: boolean) => void
  children?: ReactNode
}) {
  return (
    <View
      role={Platform.OS === 'web' ? 'region' : undefined}
      accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelWeatherBlock.pogoda_853f5c3c')}
      style={[styles.sectionContainer, styles.contentStable, styles.webDeferredSection]}
    >
      <Text
        style={styles.sectionHeaderText}
        accessibilityRole="header"
        aria-level={Platform.OS === 'web' ? 2 : undefined}
      >{i18nT('travel:components.travel.details.sections.TravelWeatherBlock.pogoda_853f5c3c')}</Text>
      <Text style={styles.sectionSubtitle}>{i18nT('travel:components.travel.details.sections.TravelWeatherBlock.prognoz_po_tochkam_marshruta_53153181')}</Text>
      {!weatherVisible ? (
        <Pressable
          onPress={() => setWeatherVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelWeatherBlock.pokazat_pogodu_po_tochkam_marshruta_295a8bca')}
          style={({ pressed }) => [{
            flexDirection: 'row',
            alignItems: 'center',
            gap: DESIGN_TOKENS.spacing.xs,
            minHeight: 44,
            borderRadius: DESIGN_TOKENS.radii.md,
            paddingHorizontal: DESIGN_TOKENS.spacing.md,
            paddingVertical: DESIGN_TOKENS.spacing.sm,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
            alignSelf: 'flex-start',
            marginTop: DESIGN_TOKENS.spacing.sm,
          }]}
        >
          <Feather name="cloud" size={16} color={colors.text} />
          <Text style={{ color: colors.text, fontWeight: '600', fontSize: DESIGN_TOKENS.typography.sizes.sm }}>
            {i18nT('travel:components.travel.details.sections.TravelWeatherBlock.pokazat_pogodu_0db4f2e2')}</Text>
        </Pressable>
      ) : (
        <View style={{ marginTop: DESIGN_TOKENS.spacing.sm }}>
          {children}
        </View>
      )}
    </View>
  )
}
