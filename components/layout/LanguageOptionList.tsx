import Feather from '@expo/vector-icons/Feather'
import { useMemo, useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View, type PressableProps } from 'react-native'

import { translate as i18nT } from '@/i18n'
import { useLocale } from '@/i18n/LocaleProvider'
import type { SupportedLocale } from '@/i18n/config'
import { showLocaleSelectionError } from '@/i18n/languageSelectionFeedback'
import { getLocaleDisplayCode, getLocaleDisplayName } from '@/i18n/localeLabels'
import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import RadioPressable from '@/components/ui/RadioPressable'
import { webAccessibilityProps, webViewKeyboardProps, webViewStyle } from '@/utils/webProps'

type LanguageOptionListProps = {
  /** Вызывается после выбора (закрыть меню/лист). */
  onChosen?: () => void
  webHeaderMenu?: boolean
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
  webHeaderMenu,
}: LanguageOptionListProps) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { locale, setLocale, supportedLocales } = useLocale()

  const menu = Platform.OS === 'web' && webHeaderMenu
  const [focusedLocale, setFocusedLocale] = useState<SupportedLocale | null>(null)

  const chooseLocale = (nextLocale: typeof locale) => {
    onChosen?.()
    void setLocale(nextLocale).then(() => onLocaleSelected?.(nextLocale), showLocaleSelectionError)
  }

  return (
    <View accessibilityRole={menu ? 'menu' : 'radiogroup'} {...(menu ? { testID: 'header-language-preference-menu', accessibilityLabel: i18nT('common:language.settingTitle') } : {})}>
      {supportedLocales.map((supportedLocale) => {
        const selected = locale === supportedLocale
        const label = getLocaleDisplayName(supportedLocale)
        const children = (
          <>
            <View style={styles.optionCodeSlot}>
              <Text style={[styles.optionCode, selected && styles.optionCodeSelected]}>
                {getLocaleDisplayCode(supportedLocale)}
              </Text>
            </View>
            <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
              {label}
            </Text>
            {selected ? <Feather name="check" size={17} color={colors.primary} /> : null}
          </>
        )
        const onSelect = () => chooseLocale(supportedLocale)
        const testID = `${testIDPrefix}-${supportedLocale}`
        const style = ({ pressed }: { pressed: boolean }) => [
          styles.option,
          selected && styles.optionSelected,
          pressed && styles.optionPressed,
        ]
        if (menu) {
          return (
            <Pressable
              key={supportedLocale}
              // Same RN-Web-only role bridge as ListCatalogToolbar and Paper MenuItem.
              role={'menuitemradio' as PressableProps['role']}
              {...webAccessibilityProps({
                'aria-checked': selected,
                tabIndex: (focusedLocale ?? locale) === supportedLocale ? 0 : -1,
              })}
              {...webViewKeyboardProps({
                onKeyDownCapture: (event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  event.stopPropagation()
                  if (!event.repeat) onSelect()
                },
              })}
              onPress={onSelect}
              onFocus={() => setFocusedLocale(supportedLocale)}
              accessibilityLabel={label}
              style={style}
              testID={testID}
            >
              {children}
            </Pressable>
          )
        }
        return (
          <RadioPressable
            key={supportedLocale}
            onSelect={onSelect}
            accessibilityLabel={label}
            accessibilityState={{ checked: selected }}
            style={style}
            testID={testID}
          >
            {children}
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
      color: colors.primaryText,
    },
    optionLabel: {
      flex: 1,
      color: colors.text,
      fontSize: 14,
      fontWeight: '500',
    },
    optionLabelSelected: {
      color: colors.primaryText,
      fontWeight: '700',
    },
  })
