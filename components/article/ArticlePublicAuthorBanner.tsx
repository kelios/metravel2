import ArticleAuthorBanner, { resolveArticleAuthor } from '@/components/article/ArticleAuthorBanner'
import { useUserProfileCached } from '@/hooks/useUserProfileCached'
import type { Article } from '@/types/types'

/** Article details may include only author_id. Reuse the public profile query
 * already used by the linked author listing, and only expose its display name. */
export default function ArticlePublicAuthorBanner({ article }: { article: Article }) {
  const { name, userId } = resolveArticleAuthor(article)
  const { fullName } = useUserProfileCached(userId, {
    enabled: !name && !!userId && /^\d+$/.test(userId),
  })
  return <ArticleAuthorBanner article={article} publicName={fullName} />
}
