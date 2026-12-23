import { Body } from '@/components/ui/Typography'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useThemedColors } from '@/hooks/useTheme'
export { isArchivedGiveaway } from './articleArchiveStatus'

export function ArticleArchiveBadge() {
  const { t } = useTranslation()
  const colors = useThemedColors()
  return <Body variant="strong" color={colors.textSecondary} testID="article-archive-status">
    {t('sharedStatic:article.giveawayClosed')}
  </Body>
}
