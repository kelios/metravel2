import type { MouseEvent } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from '@/i18n/LocaleProvider';
import { useThemedColors } from '@/hooks/useTheme';
import Button from '@/components/ui/Button';
import { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable';

/** #4857: guest-facing recovery only. Never display opaque transport errors or route slugs. */
export default function ArticleUnavailable({ notFound, retry, retrying }: { notFound: boolean; retry: () => void; retrying: boolean }) {
  const { t } = useTranslation();
  const colors = useThemedColors();
  const router = useRouter();
  const title = notFound ? t('shared:app.tabs.article.id.statya_ne_naydena_697a610d') : t('sharedStatic:article.loadFailed');
  const message = notFound ? t('sharedStatic:article.staleLink') : t('sharedStatic:article.loadRetry');
  const linkStyle = { color: colors.primaryText, display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 12px', textUnderlineOffset: 3 } as const;
  const navigate = (event: MouseEvent<HTMLAnchorElement>, href: '/articles' | '/search') => {
    // Normal navigation stays in the already selected UI locale. Modifier
    // clicks and open-in-new-tab retain a real canonical href.
    if (!shouldHandleLinkClick(event as unknown as LinkPressEvent)) return;
    event.preventDefault();
    router.push(href);
  };
  return <section aria-labelledby="article-unavailable-heading" data-testid="article-unavailable" style={{ textAlign: 'center', maxWidth: 480, color: colors.text }}>
    <h1 id="article-unavailable-heading">{title}</h1>
    <p>{message}</p>
    {!notFound ? <Button variant="outline" label={t('sharedStatic:errors.retry')} disabled={retrying} loading={retrying} onPress={retry} /> : null}
    <nav aria-label={t('sharedStatic:article.recoveryNav')} style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
      <a href="/articles" onClick={event => navigate(event, '/articles')} style={linkStyle}>{t('sharedStatic:article.backToNews')}</a>
      <a href="/search" onClick={event => navigate(event, '/search')} style={linkStyle}>{t('sharedStatic:article.findRoutes')}</a>
    </nav>
  </section>;
}
