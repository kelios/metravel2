import { useMemo } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'

import ResponsiveContainer from '@/components/layout/ResponsiveContainer'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { jsonLdScript } from '@/components/seo/jsonLdScript'
import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { buildCanonicalUrl } from '@/utils/seo'
import GamePageHeading, { GamePageHeadingProvider, useGamePageHeadingOwner } from './GamePageHeading'
import GameCardLink, { GameKindTile } from './GameCardLink'
import { manifestToGameActivities, mergeGameActivities, type GameActivity } from './gameActivity'
import { gameActivityHref, gameManifestPdfHref } from './gameActivityHref'
import { gameCoverMedia } from './gameCoverMedia'
import { GAME_CATEGORY_SLUGS } from './gameActivityAddress'
import type { GameCategoryLoaderPayload } from './gameActivityRouteLoader'
import { gameActivityTitle } from './gameActivityText'
import {
  gameCategoryActivities, gameCategoryCopy, gameCategoryPath, type GameCategory,
} from './gameCategory'
import { useColoringSheets, useGamesMediaManifest } from './gamesMedia'
import { useGameCatalog } from './useGameActivities'

const { spacing } = DESIGN_TOKENS
const noActivities: GameActivity[] = []

export default function GameCategoryScreen({ category, loaderData }: {
  category: GameCategory
  loaderData?: GameCategoryLoaderPayload
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { title, description } = gameCategoryCopy(category, t)
  const canonical = buildCanonicalUrl(gameCategoryPath(category))
  const heading = useGamePageHeadingOwner()
  useScreenHeader({ title, titleInContent: heading.inContent })
  const catalog = useGameCatalog()
  const print = category === 'print'
  const manifest = useGamesMediaManifest({ enabled: print })
  const sheets = useColoringSheets({ enabled: print })
  const ready = !catalog.isPending && (!print || manifest.isError || !sheets.isPending)
  const loadedActivities = loaderData?.activities ?? noActivities
  const activities = useMemo(() => {
    if (!ready || catalog.isError) return loadedActivities
    const media = catalog.data ?? noActivities
    const extra = print && manifest.data ? manifestToGameActivities(manifest.data, sheets.data) : noActivities
    return gameCategoryActivities(category, mergeGameActivities(extra, media))
  }, [ready, loadedActivities, catalog.data, catalog.isError, category, print, manifest.data, sheets.data])
  const awaitingFirstResult = !loaderData && !ready
  const unavailable = !activities.length && ((ready && catalog.isError) || (!ready && loaderData?.available === false))
  // The document gateway only serves published catalog rows. Public release PDFs remain
  // accessible as files, but are not canonical game documents in the ItemList.
  const documents = print ? activities.filter(activity => activity.origin === 'api') : activities
  const itemList = documents.length ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: title,
    itemListElement: documents.map((activity, index) => ({
      '@type': 'ListItem', position: index + 1,
      name: gameActivityTitle(activity).text, url: buildCanonicalUrl(`/games/${activity.id}`),
    })),
  } : null

  return (
    <GamePageHeadingProvider value={heading.claim}>
      <InstantSEO headKey="game-category" title={title} description={description} canonical={canonical}
        robots={!activities.length ? 'noindex, follow' : undefined} ogType="website" />
      {Platform.OS === 'web' && itemList && jsonLdScript(itemList, { marker: 'game-category' })}
      <ScrollView style={{ backgroundColor: colors.background }}>
        <ResponsiveContainer maxWidth={850} style={styles.content}>
          <LinkPressable href="/games" style={styles.link}><Body>{t('gamesStatic:allGames')}</Body></LinkPressable>
          <GamePageHeading>{title}</GamePageHeading>
          <Body>{description}</Body>
          {awaitingFirstResult && <Body aria-live="polite">{t('gamesStatic:loading')}</Body>}
          {unavailable && <View style={styles.content}>
            <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
            <Button label={t('gamesStatic:retry')} variant="soft" size="sm" onPress={() => {
              catalog.refetch()
              if (category === 'print') void sheets.refetch()
            }} />
          </View>}
          {!awaitingFirstResult && !unavailable && !activities.length && <Body muted>{t('gamesStatic:categoryEmpty')}</Body>}
          {activities.map(activity => {
            const label = gameActivityTitle(activity)
            const cover = gameCoverMedia(activity)
            const pdf = print && Platform.OS === 'web' ? gameManifestPdfHref(activity) : null
            const href = pdf ?? gameActivityHref(activity, { source: 'catalog' })
            return (
              <GameCardLink key={activity.id} href={href} documentLink={Boolean(pdf)} accessibilityLabel={pdf ? t('gamesStatic:deckAction', { action: t('gamesStatic:pdfShort'), deck: label.text }) : label.text}>
                <GameKindTile kind={activity.kind} cover={cover} />
                <View style={styles.cardText}>
                  <Body variant="strong" lang={label.lang}>{label.text}</Body>
                  {pdf && <Body variant="small" muted>{t('gamesStatic:pdfShort')}</Body>}
                  {activity.kind === 'worksheet' && <Body variant="small" muted>{t('gamesStatic:pdfShort')} A4/A5</Body>}
                  {cover.generated && <Body variant="small" muted>{t('gamesStatic:slotGeneratedCover')}</Body>}
                </View>
              </GameCardLink>
            )
          })}
          <Heading level={2}>{t('gamesStatic:allGames')}</Heading>
          <View style={styles.links}>
            {GAME_CATEGORY_SLUGS.filter(other => other !== category).map(other => (
              <LinkPressable key={other} href={gameCategoryPath(other)} style={styles.link}>
                <Body color={colors.primaryText}>{gameCategoryCopy(other, t).title}</Body>
              </LinkPressable>
            ))}
          </View>
        </ResponsiveContainer>
      </ScrollView>
    </GamePageHeadingProvider>
  )
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.lg },
  cardText: { flex: 1, minWidth: 0 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  link: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
})
