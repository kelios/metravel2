import type { ReactNode } from 'react'
export type ArticleReaderFrameProps = {
  articleId: number | string
  /** Дата и время чтения в одном ряду с кнопками. Только web: в приложении панели чтения нет. */
  intro?: ReactNode
  /** У статьи будет поиск: место его кнопки занято сразу. */
  hasTools?: boolean
  children: ReactNode
}
