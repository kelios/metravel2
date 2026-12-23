import type { RefObject } from 'react'
import type { ViewInstance } from 'react-native'

export type ArticleReadingToolsProps = {
  container: RefObject<ViewInstance | null>
  articleId: number
  publicPath: string
  contentLocale?: string
  revision: string
}
