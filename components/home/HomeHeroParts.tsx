import type { ReactNode } from 'react'
import { Text, View, type ViewStyle } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { translate as i18nT } from '@/i18n'
import { webDataSetProps } from '@/utils/webProps'

// Общие части первого экрана главной. Они лежат в стартовом чанке маршрута
// (бюджет `index:home`), поэтому каждая живёт здесь в одном экземпляре, а не
// копией в книге, карточке недели, чипах и плашках.

/** Обводка клавиатурного фокуса ссылок и кнопок hero (web). */
export const homeFocusRing = (color?: string) =>
  ({ outlineWidth: 2, outlineStyle: 'solid', outlineColor: color, outlineOffset: 2 }) as ViewStyle

/** dataSet-маркер узла для CSS адаптивной главной; без адаптивного документа — пусто. */
export const homeDataMark = (enabled: boolean, name: string) => (enabled ? webDataSetProps({ [name]: true }) : {})

/** Узел адаптивного документа с dataSet-маркером для CSS главной; вне него обёртки нет. */
export function HomeResponsivePart({ enabled, name, children }: { enabled: boolean; name: string; children: ReactNode }) {
  return enabled ? <View {...homeDataMark(true, name)}>{children}</View> : <>{children}</>
}

/** Бейдж «Маршрут недели»: слайд книги, планшетный кадр и карточка недели. */
export function HomeWeekEyebrow({
  styles,
  iconColor,
  markCaption = false,
}: {
  styles: any
  iconColor: string
  markCaption?: boolean
}) {
  return (
    <View style={styles.slideEyebrow}>
      <Feather name="map-pin" size={11} color={iconColor} aria-hidden focusable={false} />
      <Text style={styles.slideEyebrowText} {...homeDataMark(markCaption, 'homePrimaryEyebrow')}>
        {i18nT('home:components.home.HomeHeroPopularSection.marshrut_nedeli_b1be152b')}
      </Text>
    </View>
  )
}
