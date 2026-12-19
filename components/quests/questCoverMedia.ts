import { DESIGN_TOKENS } from '@/constants/designSystem'

/**
 * #4369: обложку квеста рисуют серверный документ страницы и стартовая карточка
 * визарда. Адрес картинки у `ImageCardMedia` собирается из `src`, ширины и `fit`,
 * поэтому оба места берут эти пропсы отсюда: после гидратации браузер переиспользует
 * уже скачанный кадр, а не тянет второй вариант. Высота у мест своя — в адрес она не входит.
 */
export const QUEST_COVER_MEDIA_PROPS = {
  width: '100%',
  fit: 'contain',
  blurBackground: true,
  priority: 'high',
  loading: 'eager',
  borderRadius: DESIGN_TOKENS.radii.md,
} as const

/** Высота обложки на стартовой карточке: телефон держит «Начать квест» в первом экране. */
export const QUEST_INTRO_COVER_HEIGHT = { mobile: 144, desktop: 240 } as const
