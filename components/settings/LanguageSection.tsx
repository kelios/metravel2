import Feather from '@expo/vector-icons/Feather'
import { Platform, Text, View } from 'react-native'

import { translate as i18nT } from '@/i18n'
import RadioPressable from '@/components/ui/RadioPressable'
import { handleWebViewRadioGroupKeyDown } from '@/components/ui/SelectionGroup'
import { webAccessibilityProps } from '@/utils/webProps'
import { useLocale } from '@/i18n/LocaleProvider'
import { showLocaleSelectionError } from '@/i18n/languageSelectionFeedback'
import { getLocaleDisplayCode, getLocaleDisplayName } from '@/i18n/localeLabels'
import type { useThemedColors } from '@/hooks/useTheme'
import type { createSettingsStyles } from '@/components/screens/settings/settings.styles'

type Colors = ReturnType<typeof useThemedColors>
type Styles = ReturnType<typeof createSettingsStyles>

type LanguageSectionProps = {
  colors: Colors
  styles: Styles
}

export default function LanguageSection({ colors, styles }: LanguageSectionProps) {
  const {
    locale,
    preference,
    setLocale,
    supportedLocales,
    useSystemLocale: setSystemLocale,
  } = useLocale()

  const renderOption = ({
    key,
    label,
    description,
    selected,
    onPress,
    code,
  }: {
    key: string
    label: string
    description: string
    selected: boolean
    onPress: () => void
    code?: string
  }) => (
    <RadioPressable
      key={key}
      onSelect={onPress}
      style={({ pressed }) => [
        styles.themeOption,
        selected && styles.themeOptionActive,
        pressed && styles.themeOptionPressed,
      ]}
      accessibilityState={{ checked: selected }}
      {...(Platform.OS === 'web' ? webAccessibilityProps({ tabIndex: selected ? 0 : -1 }) : {})}
      accessibilityLabel={label}
      {...Platform.select({ web: { cursor: 'pointer' } })}
    >
      <View style={[styles.themeOptionIcon, selected && styles.themeOptionIconActive]}>
        {code ? (
          <Text style={{ color: colors.primaryDark, fontSize: 11, fontWeight: '700' }}>
            {code}
          </Text>
        ) : (
          <Feather name="smartphone" size={16} color={colors.primaryDark} />
        )}
      </View>
      <View style={styles.themeOptionText}>
        <Text style={styles.themeOptionTitle}>{label}</Text>
        <Text style={styles.themeOptionDescription}>{description}</Text>
      </View>
      {selected ? <Feather name="check" size={16} color={colors.primaryDark} /> : null}
    </RadioPressable>
  )

  return (
    <View style={styles.card}>
      <View style={styles.cardRow}>
        <View style={styles.cardIcon}>
          <Feather name="globe" size={18} color={colors.primaryDark} />
        </View>
        <View style={styles.cardText}>
          <Text style={styles.cardTitle}>{i18nT('common:language.settingTitle')}</Text>
          <Text style={styles.cardMeta}>{i18nT('common:language.settingDescription')}</Text>
        </View>
      </View>

      <View
        style={styles.themeOptions}
        accessibilityRole="radiogroup"
        onKeyDown={Platform.OS === 'web' ? handleWebViewRadioGroupKeyDown : undefined}
        accessibilityLabel={i18nT('common:language.settingTitle')}
      >
        {renderOption({
          key: 'system',
          label: i18nT('common:language.system'),
          description: i18nT('common:language.systemDescription'),
          selected: preference.mode === 'system',
          onPress: () => void setSystemLocale().catch(showLocaleSelectionError),
        })}
        {supportedLocales.map((supportedLocale) =>
          renderOption({
            key: supportedLocale,
            label: getLocaleDisplayName(supportedLocale),
            description: getLocaleDisplayCode(supportedLocale),
            code: getLocaleDisplayCode(supportedLocale),
            selected:
              preference.mode === 'explicit' && locale === supportedLocale,
            onPress: () => void setLocale(supportedLocale).catch(showLocaleSelectionError),
          }),
        )}
      </View>
    </View>
  )
}
