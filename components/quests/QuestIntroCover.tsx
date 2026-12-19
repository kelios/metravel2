import { useState } from 'react'
import { View } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { QUEST_COVER_MEDIA_PROPS } from './questCoverMedia'

/**
 * Обложка над стартовой карточкой (#4369). Высота фиксирована до загрузки, чтобы
 * карточка не сдвигалась; кадр, который не загрузился, убирает блок целиком.
 * Картинка декоративная: название квеста стоит заголовком ниже.
 */
export default function QuestIntroCover({ src, height, style }: { src: string; height: number; style?: object }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <View style={[{ height }, style]} testID="quest-intro-cover">
      <ImageCardMedia src={src} alt="" height={height} {...QUEST_COVER_MEDIA_PROPS} onTerminalError={() => setFailed(true)} />
    </View>
  )
}
