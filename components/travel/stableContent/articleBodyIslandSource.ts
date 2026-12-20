// #4418: серверный остров тела статьи строит только сервер. Клиент при гидрации
// берёт уже отрисованную разметку из документа: React не сверяет
// `dangerouslySetInnerHTML` с DOM, а строить остров заново значило бы тащить
// структуру статьи (раскладку картинок, фасады, списки) в стартовый бандл
// страницы и тратить на неё гидрацию.
//
// `process.env.EXPO_SERVER` babel-preset-expo подставляет константой: `false` в
// клиентском бандле, `true` в серверном. Ветку с `require` Metro сворачивает до
// сбора зависимостей, и модуль острова в клиентский граф не попадает.

import type { ArticleBodyMediaIndex } from '@/components/travel/stableContent/articleBodyMedia'
import type { InertHtml } from '@/utils/inertHtml'

export const ARTICLE_BODY_ISLAND_SOURCE_ATTR = 'data-ssr-html-island-source'

/** Ключ тела статьи (FNV-1a): остров другой статьи из стека навигации не подходит. */
export const articleBodyIslandKey = (html: string): string => {
  let hash = 0x811c9dc5
  for (let index = 0; index < html.length; index += 1) {
    hash ^= html.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${html.length.toString(36)}-${(hash >>> 0).toString(36)}`
}

// Разметка в документе — тот же инертный остров, который отдал сервер.
const readRenderedIsland = (key: string): InertHtml | null => {
  if (typeof document === 'undefined') return null
  const island = document.querySelector(`[data-ssr-html-island="description"][${ARTICLE_BODY_ISLAND_SOURCE_ATTR}="${key}"]`)
  return island ? (island.innerHTML as InertHtml) : null
}

/** Сервер строит остров; клиент возвращает отрисованный, без него — `null` (переход внутри приложения). */
export const resolveArticleBodyIsland = (
  html: string,
  media: ArticleBodyMediaIndex | null,
  key: string,
): InertHtml | null => {
  if (process.env.EXPO_SERVER) {
    const { buildArticleBodyIslandHtml } =
      require('@/components/travel/stableContent/articleBodyIsland') as typeof import('@/components/travel/stableContent/articleBodyIsland')
    return buildArticleBodyIslandHtml(html, media)
  }
  return readRenderedIsland(key)
}
