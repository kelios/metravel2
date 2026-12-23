import { create } from 'zustand'
import { isActualPublicArticleReadingPath } from './articleReadingPublicPath'

export type ArticleSearchIntent = { articleId: number; path: string; expiresAt: number; nonce: number }
const TTL_MS = 10_000
let nonce = 0

export const useArticleReadingSearchRequest = create<{ pending: ArticleSearchIntent | null }>(() => ({ pending: null }))

/** One ephemeral navigation intent, never a query or a DOM result. */
export function requestArticleReadingSearch(articleId: number, publicPath: string) {
  if (!isActualPublicArticleReadingPath(publicPath) || !Number.isSafeInteger(articleId) || articleId <= 0) return false
  useArticleReadingSearchRequest.setState({
    pending: { articleId, path: publicPath, expiresAt: Date.now() + TTL_MS, nonce: ++nonce },
  })
  return true
}

export function isCurrentArticleSearchIntent(intent: ArticleSearchIntent, articleId: number, path: string, now = Date.now()) {
  return intent.articleId === articleId && intent.path === path && isActualPublicArticleReadingPath(path) && now <= intent.expiresAt
}

/** Conditional consumption avoids clearing a newer request from another sheet. */
export function consumeArticleSearchIntent(intent: ArticleSearchIntent) {
  if (useArticleReadingSearchRequest.getState().pending?.nonce !== intent.nonce) return false
  useArticleReadingSearchRequest.setState({ pending: null })
  return true
}
