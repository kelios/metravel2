import { StyleSheet, View } from 'react-native'

import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { GameSource } from '@/utils/gameAnalytics'
import { GameNextStepRow } from './GameFinale'
import GameIntro from './GameIntro'
import GameColoringTool from './GameColoringTool'
import ColoringCompletion from './passport/ColoringCompletion'
import GamesPdfButton from './GamesPdfButton'
import {gameProgressKey,gameEditionKey,type GameActivity} from './gameActivity'
import type { GameNextStep } from './gameNextStep'

const { spacing } = DESIGN_TOKENS

/**
 * Лист или книжка раскраски на своей странице (#4272): крупное превью с пометкой о
 * сгенерированном изображении, формат и скачивание PDF. Предпросмотр листов книжки — #4294.
 */
export default function GameColoringPage({ activity, source, nextStep }: {
  activity: GameActivity; source: GameSource; nextStep: GameNextStep | null
}) {
  const { t } = useTranslation()
  const book = activity.sheetCount !== null
  return (
    <View style={styles.page}>
      <GameIntro activity={activity}>
        {book && <Body muted>{t('gamesStatic:bookFormat', { count: formatInteger(activity.sheetCount ?? 0) })}</Body>}
        {!book && <GameColoringTool legacyId={activity.legacyId} coverUrl={activity.coverUrl} progressKey={gameProgressKey(activity)} edition={gameEditionKey(activity)} />}
        {activity.printUrl && (
          <GamesPdfButton
            url={activity.printUrl}
            documentTitle={activity.title}
            label={t(book ? 'gamesStatic:downloadBook' : 'gamesStatic:activityDownloadSheet')}
            analytics={{ activityId: activity.id, kind: 'coloring', source, asset: book ? 'book' : 'sheet' }}
          />
        )}
        <ColoringCompletion activity={activity} />
      </GameIntro>
      {nextStep && <GameNextStepRow step={nextStep} />}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { gap: spacing.lg },
})
