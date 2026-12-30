import { useEffect, useRef } from 'react'
import { ActivityIndicator, Platform, View, type ViewInstance } from 'react-native'

import Button from '@/components/ui/Button'
import { translate as i18nT } from '@/i18n'
import { recoverWebFocus } from '@/utils/webFocusRecovery'

type Props = {
  hasMore: boolean
  autoContinue: boolean
  loading: boolean
  failed: boolean
  onPress: () => void
}

/**
 * Низ каталога с ограниченной автодогрузкой (#4373, #5531). Кнопка остаётся тем же
 * узлом и во время загрузки, поэтому держит фокус клавиатуры; после последней
 * страницы фокус переходит на её место, а не в начало документа (как в #3687).
 */
export default function CatalogLoadMoreSlot({ hasMore, autoContinue, loading, failed, onPress }: Props) {
  const endRef = useRef<ViewInstance>(null)
  const buttonFocused = useRef(false)
  useEffect(() => {
    if (hasMore || !buttonFocused.current) return
    buttonFocused.current = false
    recoverWebFocus(endRef.current as unknown as HTMLElement | null)
  }, [hasMore])

  if (!hasMore) return <View ref={endRef} {...(Platform.OS === 'web' ? ({ tabIndex: -1 } as object) : null)} />
  const focusProps = Platform.OS === 'web'
    ? { onFocus: () => { buttonFocused.current = true }, onBlur: () => { buttonFocused.current = false } }
    : null
  return (
    // Пока страницы идут сами, слот не занимает места: пустая полоса, которую ряды
    // выталкивают из кадра, — тоже сдвиг макета (0,06–0,08 на медленной сети).
    <View testID="catalog-pagination-slot" style={{ height: autoContinue ? 0 : 64, justifyContent: autoContinue ? 'flex-start' : 'center', alignItems: 'center' }}>
      {!autoContinue ? (
        <View {...focusProps}>
          <Button
            testID="catalog-show-more-routes"
            label={i18nT(failed ? 'travel:components.listTravel.RightColumn.povtorit_340c3e03' : 'travel:components.listTravel.RightColumn.showMoreRoutes')}
            onPress={onPress}
            loading={loading}
          />
        </View>
      ) : loading ? (
        <ActivityIndicator size="small" accessibilityLabel={i18nT('travel:components.listTravel.RightColumn.zagruzhaem_esche_marshruty_bcf67a00')} />
      ) : <View testID="catalog-auto-footer-placeholder" />}
    </View>
  )
}
