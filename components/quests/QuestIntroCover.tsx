import { useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { QUEST_COVER_MEDIA_PROPS } from './questCoverMedia'

/**
 * Обложка над стартовой карточкой (#4369). Высота фиксирована до загрузки, чтобы
 * карточка не сдвигалась; кадр, который не загрузился, убирает блок целиком.
 * Картинка декоративная: название квеста стоит заголовком рядом или ниже.
 * Без `height` размер задаёт `style` (на компьютере — ширина и `aspectRatio`),
 * а кадр заполняет блок целиком.
 *
 * Native без числового размера отдаёт `ImageCardMedia` голый адрес `/quest-cover/`,
 * то есть мастер (#1103). Поэтому там кадр монтируется после замера бокса и
 * получает его ширину и высоту: вариант строится от ширины бокса. На web размер
 * в адрес не входит, кадр ставится сразу.
 */
export default function QuestIntroCover({ src, height, style }: { src: string; height?: number; style?: object }) {
  const [failed, setFailed] = useState(false)
  const [measured, setMeasured] = useState<{ width: number; height: number }>()
  if (failed) return null
  const fill = height == null
  const awaitsMeasure = fill && Platform.OS !== 'web'
  return (
    <View
      style={[!fill && { height }, style]}
      onLayout={awaitsMeasure ? (event) => {
        const width = Math.round(event.nativeEvent.layout.width)
        const boxHeight = Math.round(event.nativeEvent.layout.height)
        if (width > 0 && boxHeight > 0) setMeasured({ width, height: boxHeight })
      } : undefined}
      testID="quest-intro-cover"
    >
      {awaitsMeasure && !measured ? null : (
        <ImageCardMedia src={src} alt="" style={fill ? StyleSheet.absoluteFill : undefined}
          {...QUEST_COVER_MEDIA_PROPS} height={awaitsMeasure ? measured?.height : height}
          width={awaitsMeasure && measured ? measured.width : QUEST_COVER_MEDIA_PROPS.width}
          onTerminalError={() => setFailed(true)} />
      )}
    </View>
  )
}
