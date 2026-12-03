import Feather from '@expo/vector-icons/Feather'
import { useMemo } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'

import { useLocale } from '@/i18n/LocaleProvider'
import type { SupportedLocale } from '@/i18n/config'
import { showLocaleSelectionError } from '@/i18n/languageSelectionFeedback'
import { getLocaleDisplayCode, getLocaleDisplayName } from '@/i18n/localeLabels'
import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import RadioPressable from '@/components/ui/RadioPressable'
import { webViewStyle } from '@/utils/webProps'

type LanguageOptionListProps = {
  /** Вызывается после выбора (закрыть меню/лист). */
  onChosen?: () => void
  /** Префикс testID пунктов: шапка — `header-language-option`, «Ещё» — свой. */
  testIDPrefix?: string
  /** После сохранённого выбора: хаб `/{locale}/quests` уходит в каталог выбранного языка (#3217). */
  onLocaleSelected?: (locale: SupportedLocale) => void
}

/**
 * Единственный список выбора языка (#2100): его показывают переключатель в
 * бренд-строке (`LanguageSwitcher`) и пункт «Язык интерфейса» меню «Ещё»
 * (подэкран `BottomDockMoreList`). Один radiogroup — одна логика смены локали.
 */
export default function LanguageOptionList({
  onChosen,
  testIDPrefix = 'header-language-option',
  onLocaleSelected,
}: LanguageOptionListProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { locale, setLocale, supportedLocales } = useLocale()

  const chooseLocale = (nextLocale: typeof locale) => {
    onChosen?.()
    void setLocale(nextLocale).then(() => onLocaleSelected?.(nextLocale), showLocaleSelectionError)
  }

  return (
    <View accessibilityRole="radiogroup">
      {supportedLocales.map((supportedLocale) => {
        const selected = locale === supportedLocale
        const label = getLocaleDisplayName(supportedLocale)
        return (
          <RadioPressable
            key={supportedLocale}
            onSelect={() => chooseLocale(supportedLocale)}
            accessibilityLabel={label}
            accessibilityState={{ checked: selected }}
            style={({ pressed }) => [
              styles.option,
              selected && styles.optionSelected,
              pressed && styles.optionPressed,
            ]}
            testID={`${testIDPrefix}-${supportedLocale}`}
          >
            <View style={styles.optionCodeSlot}>
              <Text style={[styles.optionCode, selected && styles.optionCodeSelected]}>
                {getLocaleDisplayCode(supportedLocale)}
              </Text>
            </View>
            <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
              {label}
            </Text>
            {selected ? <Feather name="check" size={17} color={colors.primary} /> : null}
          </RadioPressable>
        )
      })}
    </View>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    option: {
      minHeight: 44,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      ...Platform.select({ web: webViewStyle({ cursor: 'pointer' }) }),
    },
    optionSelected: {
      backgroundColor: colors.primarySoft,
    },
    optionPressed: {
      opacity: 0.82,
    },
    optionCodeSlot: {
      width: 34,
      height: 28,
      borderRadius: DESIGN_TOKENS.radii.sm,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionCode: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.3,
    },
    optionCodeSelected: {
      color: colors.primary,
    },
    optionLabel: {
      flex: 1,
      color: colors.text,
      fontSize: 14,
      fontWeight: '500',
    },
    optionLabelSelected: {
      color: colors.primary,
      fontWeight: '700',
    },
  })
