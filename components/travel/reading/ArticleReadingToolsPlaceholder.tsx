import { View } from 'react-native'

export const READING_TOOLS_BUTTON_SIZE = 44
export const READING_TOOLS_PADDING = 8
export const READING_TOOLS_BORDER = 1
export const READING_TOOLS_MARGIN_BOTTOM = 8

const height = READING_TOOLS_BUTTON_SIZE + (READING_TOOLS_PADDING + READING_TOOLS_BORDER) * 2

/** Место свёрнутой панели чтения, пока её чанк и тело статьи не готовы: иначе она опускала текст на 70 px (#4304). */
export default function ArticleReadingToolsPlaceholder() {
  return <View style={{ height, marginBottom: READING_TOOLS_MARGIN_BOTTOM }} testID="article-reading-tools-placeholder" />
}
