import type { Article } from '@/types/types'
import { Body } from '@/components/ui/Typography'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useThemedColors } from '@/hooks/useTheme'

const ARCHIVED_GIVEAWAY_SLUG = 'rozygrysh-trekh-termosov-1'

// The archived article itself records «Акция завершена.» and the winners.
// Publishing the article and keeping its category do not reopen the giveaway.
export function isArchivedGiveaway(article: Pick<Article, 'slug'>): boolean {
  return article.slug === ARCHIVED_GIVEAWAY_SLUG
}

export function ArticleArchiveBadge() {
  const { t } = useTranslation()
  const colors = useThemedColors()
  return <Body variant="strong" color={colors.textSecondary} testID="article-archive-status">
    {t('sharedStatic:article.giveawayClosed')}
  </Body>
}
