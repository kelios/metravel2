import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { GameSource } from '@/utils/gameAnalytics'
import GameIntro from './GameIntro'
import WorksheetDigitalScreen from './WorksheetDigitalScreen'
import GamesPdfButton from './GamesPdfButton'
import type { GameActivity } from './gameActivity'
import { parseWorksheetPayload, worksheetSourceLinks, type WorksheetFormat } from './gameWorksheet'

const { spacing } = DESIGN_TOKENS
const FORMATS: readonly WorksheetFormat[] = ['a4', 'a5']

/** A print document, not a playable round: no timer, scores, progress or offline payload. */
export default function GameWorksheetPage({ activity, source }: { activity: GameActivity; source: GameSource }) {
  const { t } = useTranslation()
  const payload = parseWorksheetPayload(activity)
  if (!payload) return <Body accessibilityRole="alert">{t('gamesStatic:notFoundText')}</Body>

  return (
    <View style={styles.stack}>
      <GameIntro activity={activity}>
        <Body>{t('gamesStatic:worksheetPrintNote')}</Body>
        <Body variant="small" muted>{t('gamesStatic:worksheetLanguage', { language: payload.contentLocale.toUpperCase() })}</Body>
        {FORMATS.map(format => {
          const paper = format.toUpperCase()
          const variant = payload.printVariants[format]
          return (
            <View key={format} style={styles.stack}>
              <Heading level={2}>{paper}</Heading>
              <Body variant="small" muted>{t('gamesStatic:worksheetPageCount', { count: formatInteger(variant.pageCount) })}</Body>
              <GamesPdfButton url={variant.url}
                documentTitle={`${activity.title} (${paper})`}
                label={t('gamesStatic:worksheetDownload', { format: paper })}
                analytics={{ activityId: activity.id, kind: 'worksheet', source, asset: 'sheet' }}
                testID={`worksheet-download-${format}`} />
            </View>
          )
        })}
      </GameIntro>
      <WorksheetDigitalScreen activity={activity} payload={payload}/>
      <Heading level={2}>{t('gamesStatic:worksheetSources')}</Heading>
      {worksheetSourceLinks(activity.bindings).map(link => (
        <LinkPressable key={link.href} href={link.href as Href} style={styles.link}>
          <Body variant="strong">{link.label ?? t('gamesStatic:routeArticle')}</Body>
        </LinkPressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: { gap: spacing.sm, maxWidth: '100%' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
})
