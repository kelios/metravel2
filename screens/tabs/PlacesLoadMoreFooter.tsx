import React from 'react'
import { Platform, Text, type TextInstance, View } from 'react-native'

import Button from '@/components/ui/Button'
import { translate as i18nT } from '@/i18n'
import { recoverWebFocus } from '@/utils/webFocusRecovery'

import { type PlacesStyles } from './PlacesScreen.styles'

// Подвал списка: «показано N из M» и дозагрузка. После сбоя дозагрузки (#2184)
// список остаётся на экране, а кнопка повторяет только несостоявшуюся страницу.
//
// #3687: строка «показано N из M» — вежливая живая область, поэтому догрузка
// объявляется вслух. Пока страница грузится, кнопка остаётся в фокусе (общий
// `Button` при `loading` не выключает элемент). Когда страниц больше нет,
// кнопка исчезает, и фокус, если был на ней, переходит на строку итога на её
// месте, а не падает в начало документа.
export function LoadMoreFooter({
  styles,
  shown,
  total,
  failed,
  loading,
  hasMore = true,
  onPress,
}: {
  styles: PlacesStyles
  shown: number
  total: number
  failed: boolean
  loading: boolean
  hasMore?: boolean
  onPress: () => void
}) {
  const statusRef = React.useRef<TextInstance>(null)
  const buttonFocused = React.useRef(false)
  const showButton = hasMore || failed
  React.useEffect(() => {
    if (showButton || !buttonFocused.current) return
    buttonFocused.current = false
    recoverWebFocus(statusRef.current as unknown as HTMLElement | null)
  }, [showButton])
  const focusProps = Platform.OS === 'web'
    ? {
        onFocus: () => { buttonFocused.current = true },
        onBlur: () => { buttonFocused.current = false },
      }
    : null
  return (
    <View style={styles.loadMoreFooter} testID="places-load-more">
      <Text
        ref={statusRef}
        style={styles.loadMoreText}
        accessibilityLiveRegion="polite"
        {...(Platform.OS === 'web' ? ({ tabIndex: -1 } as object) : null)}
        testID="places-load-more-status"
      >
        {failed
          ? i18nT('map:screens.tabs.PlacesScreen.ne_udalos_zagruzit_mesta_b8af7ba1')
          : i18nT('map:screens.tabs.PlacesScreen.pokazano_673c959e', { value1: shown, value2: total })}
      </Text>
      {showButton ? (
        <View {...focusProps}>
          <Button
            label={failed
              ? i18nT('map:screens.tabs.PlacesScreen.povtorit_e910f968')
              : i18nT('map:screens.tabs.PlacesScreen.pokazat_esche_f7728927')}
            variant="secondary"
            size="sm"
            onPress={onPress}
            loading={loading}
          />
        </View>
      ) : null}
    </View>
  )
}
