// ✅ МИГРАЦИЯ: Добавлена поддержка useThemedColors для динамических тем
import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { View, Pressable, Platform, StyleSheet } from 'react-native';
import { Article } from '@/types/types';
import { Card, Title, Paragraph, Text } from '@/ui/paper';
import ImageCardMedia from '@/components/ui/ImageCardMedia';
import { ArticleArchiveBadge, isArchivedGiveaway } from './ArticleArchiveBadge';
import { archivePublicationDate } from './articleArchiveStatus';
import { widthPercentageToDP as wp } from 'react-native-responsive-screen';
import { router, usePathname, type Href } from 'expo-router';
import { useThemedColors } from '@/hooks/useTheme';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { stripToDescriptionText } from '@/utils/seoText';
import { useResponsiveWidth } from '@/hooks/useResponsive';
import { resolveMediaVariantUrl } from '@/utils/travelMediaVariants';
import { translate as i18nT } from '@/i18n'
import { isSupportedLocale } from '@/i18n/config'
import { getLocaleDisplayName } from '@/i18n/localeLabels'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { webAccessibilityProps } from '@/utils/webProps'


type ArticleListItemProps = {
  article: Article;
  returnHref?: string | null;
};

// #1619 — a plain Pressable has no `href`/link role in the web DOM, so the card
// was invisible to keyboard "next link", crawlers and native browser actions
// (open in new tab, copy link) even though pointer clicks worked via
// `router.push`. A real anchor gives all of that for free; this style only
// neutralizes the browser's default link chrome so the Card underneath still
// looks the same (matches `screens/tabs/QuestCard.tsx` / `components/listTravel/TravelListItem.tsx`).
const webCardAnchorStyle: CSSProperties = {
  display: 'block',
  width: '100%',
  textDecoration: 'none',
  color: 'inherit',
};

const getArticleMediaHeights = (width: number) => {
  const isNarrow = width < 600;
  return {
    image: isNarrow ? 220 : 260,
    placeholder: isNarrow ? 112 : 140,
  };
};

const normalizeArticleImageUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'undefined') return null;

  if (/^(https?:|data:|blob:|file:|content:)/i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  if (trimmed.startsWith('/')) {
    return `https://metravel.by${trimmed}`;
  }

  return `https://metravel.by/${trimmed.replace(/^\/+/, '')}`;
};

const ArticleListItem: React.FC<ArticleListItemProps> = ({ article, returnHref }) => {
  const { id, name, description, article_image_thumb_url, article_image_thumb_small_url, article_type } = article;
  const archived = isArchivedGiveaway(article);
  const archiveDate = archived ? archivePublicationDate(article) : null;
  const cover = article.media?.cover;
  const uiLocale = useLocaleRevision();
  // Legacy article API has no language. Only the exact reviewed Russian
  // archive (#4135) is known; never infer language from Cyrillic or a title.
  const contentLocale = article.content_locale != null
    ? (isSupportedLocale(article.content_locale) ? article.content_locale : undefined)
    : isArchivedGiveaway(article) ? 'ru' : undefined;
  const languageNotice = contentLocale === uiLocale ? null : contentLocale
    ? i18nT('sharedStatic:article.contentLanguageNotice', { language: getLocaleDisplayName(contentLocale) })
    : uiLocale !== 'ru' ? i18nT('sharedStatic:article.contentLanguageUnknown') : null;
  const articleTitleId = useId();
  const articleLanguageId = useId();
  const colors = useThemedColors();
  const viewportWidth = useResponsiveWidth();
  const pathname = usePathname();
  const resolvedImageUrl = useMemo(
    () =>
      resolveMediaVariantUrl(cover?.src_cover) ??
      resolveMediaVariantUrl(cover?.src) ??
      normalizeArticleImageUrl(article_image_thumb_url) ??
      normalizeArticleImageUrl(article_image_thumb_small_url) ??
      resolveMediaVariantUrl(cover?.variants?.original),
    [cover, article_image_thumb_url, article_image_thumb_small_url],
  );
  const [imageFailed, setImageFailed] = useState(false);
  const excerpt = useMemo(() => stripToDescriptionText(description || '',
    i18nT('travel:components.travel.utils.travelHelpers.naydi_mesto_dlya_puteshestviya_i_podelis_svo_f40626eb')), [description]);
  const articleRoute = useMemo<string>(() => {
    const rawUrl = typeof article.url === 'string' ? article.url.trim() : '';
    if (rawUrl.startsWith('/article/')) {
      return rawUrl.split('?')[0].split('#')[0];
    }
    if (typeof article.slug === 'string' && article.slug.trim()) {
      return `/article/${article.slug.trim()}`;
    }
    return `/article/${id}`;
  }, [article.url, article.slug, id]);
  const articleRouteWithOrigin = useMemo<string>(() => {
    const preferredReturnHref = typeof returnHref === 'string' && returnHref.trim().startsWith('/')
      ? returnHref.trim()
      : null;
    const fromPath = preferredReturnHref ?? (typeof pathname === 'string' && pathname.startsWith('/') && pathname !== articleRoute
      ? pathname
      : '/articles');
    const separator = articleRoute.includes('?') ? '&' : '?';
    return `${articleRoute}${separator}from=${encodeURIComponent(fromPath)}`;
  }, [articleRoute, pathname, returnHref]);

  // ✅ МИГРАЦИЯ: Мемоизация стилей для производительности
  const styles = useMemo(() => createStyles(colors), [colors]);
  const webOpenHint = i18nT('shared:components.article.ArticleListItem.otkryt_v_novoy_vkladke_ctrl_cmd_klik_3b420a55');
  const mediaSrc = imageFailed ? null : resolvedImageUrl;
  const mediaHeights = useMemo(() => getArticleMediaHeights(viewportWidth), [viewportWidth]);
  const mediaHeight = mediaSrc ? mediaHeights.image : mediaHeights.placeholder;

  useEffect(() => {
    setImageFailed(false);
  }, [resolvedImageUrl]);

  const handlePress = useCallback(() => {
    router.push(articleRouteWithOrigin as Href);
  }, [articleRouteWithOrigin]);

  // Left click without modifiers navigates through the router (SPA, no full
  // reload); a real `href` means the browser already does the right thing for
  // every other case — middle-click, Ctrl/Cmd-click, Shift-click, right-click
  // "open in new tab" — natively, so there is nothing left to intercept here.
  const handleAnchorClick = useCallback((event: ReactMouseEvent<HTMLAnchorElement>) => {
    const shouldUseBrowserNavigation =
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey;
    if (shouldUseBrowserNavigation) return;

    event.preventDefault();
    handlePress();
  }, [handlePress]);

  const handleAnchorKeyDown = useCallback((event: ReactKeyboardEvent<HTMLAnchorElement>) => {
    // Enter already triggers the anchor's native click activation. Space does
    // not — anchors scroll the page on Space instead of activating — so it is
    // handled explicitly here (same contract as `screens/tabs/QuestCard.tsx`).
    if (event.key !== ' ') return;
    event.preventDefault();
    handlePress();
  }, [handlePress]);

  const cardContent = (
    <Card style={styles.card}>
      <View style={styles.imageWrapper}>
        <ImageCardMedia
            src={mediaSrc}
            alt={name}
            height={mediaHeight}
            fit="cover"
            borderRadius={0}
            testID="article-list-media"
            onError={() => setImageFailed(true)}
        />
      </View>
      <Card.Content>
        <Title numberOfLines={2} testID="article-list-title"
          {...(Platform.OS === 'web' ? webAccessibilityProps({ id: articleTitleId, lang: contentLocale ?? '' }) : {})}>
          {name}
        </Title>
        {languageNotice ? <Text style={styles.htmlText} testID="article-list-language"
          {...(Platform.OS === 'web' ? webAccessibilityProps({ id: articleLanguageId }) : {})}>{languageNotice}</Text> : null}
        {archived && <ArticleArchiveBadge />}
        {archiveDate && (
          <Paragraph testID="article-archive-publication-date">{i18nT('sharedStatic:newsCatalog.published', { date: archiveDate })}</Paragraph>
        )}
        {!!excerpt && (
          <Paragraph style={styles.htmlText} numberOfLines={4} testID="article-list-excerpt"
            {...(Platform.OS === 'web' ? webAccessibilityProps({ lang: contentLocale ?? '' }) : {})}>
            {excerpt}
          </Paragraph>
        )}
        {article_type?.name && (
            <Paragraph>
              <Text style={styles.textOrange}>{article_type.name}</Text>
            </Paragraph>
        )}
      </Card.Content>
    </Card>
  );

  return (
      <View style={styles.container}>
        {Platform.OS === 'web' ? (
          <a
            href={articleRouteWithOrigin}
            // Name remains the article title. Refer to its language-marked
            // node instead of flattening a known authored title into the UI
            // language; describe language separately without marking the link
            // subtree, which includes localized controls and archive status.
            aria-label={contentLocale ? undefined : name}
            aria-labelledby={contentLocale ? articleTitleId : undefined}
            aria-describedby={languageNotice ? articleLanguageId : undefined}
            title={webOpenHint}
            onClick={handleAnchorClick}
            onKeyDown={handleAnchorKeyDown}
            style={webCardAnchorStyle}
            data-testid="article-list-item-link"
          >
            {cardContent}
          </a>
        ) : (
          <Pressable onPress={handlePress}>
            {cardContent}
          </Pressable>
        )}
      </View>
  );
};

// ✅ МИГРАЦИЯ: Вынесена функция создания стилей для мемоизации
const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
  container: {
    marginVertical: DESIGN_TOKENS.spacing.md,
    width: '100%',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: DESIGN_TOKENS.radii.md,
    elevation: 2,
    padding: wp(1.5),
    marginHorizontal: wp(1.5),
    maxWidth: 500,
  },
  imageWrapper: {
    borderTopLeftRadius: DESIGN_TOKENS.radii.md,
    borderTopRightRadius: DESIGN_TOKENS.radii.md,
    overflow: 'hidden',
  },
  htmlText: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    color: colors.textSecondary, // ✅ МИГРАЦИЯ: Заменен hardcoded #444
  },
  textOrange: {
    color: colors.primaryText, // ✅ МИГРАЦИЯ: Заменен hardcoded #ff9f5a
  },
});

export default React.memo(ArticleListItem);
