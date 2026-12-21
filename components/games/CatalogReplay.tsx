import { router, type Href } from 'expo-router'
import { memo, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import GameEngine from '@/components/gameKit/GameEngine'
import { GameProvider } from '@/components/gameKit/GameProvider'
import { gameText } from '@/components/gameKit/gameText'
import { isKitGame } from '@/components/gameKit/rules'
import { Body, Heading } from '@/components/ui/Typography'
import { getAdventNow } from '@/constants/advent'
import { useAdventContentOverlay } from '@/hooks/useAdventContentOverlay'
import { useLocalCalendarDate } from '@/hooks/useLocalCalendarDate'
import { useThemedColors } from '@/hooks/useTheme'
import { applyAdventOverlay } from '@/services/advent/applyOverlay'
import { getAdventCampaign } from '@/services/advent/loadCampaign'
import { isDoorUnlocked, todayIsoOf } from '@/utils/advent/adventCalendar'
import { openExternalUrl } from '@/utils/externalLinks'
import { resolveSitePath } from '@/utils/siteLinks'
import { GAME_PAGE_MAX_WIDTH } from './GameIntro'
import { GamesSection } from './GamesUi'

function openGameLink(link: string) {
  const path = resolveSitePath(link)
  if (path) router.push(path as Href)
  else void openExternalUrl(link)
}

function ReplayMedal({ title, caption }: { title: string; caption: string }) {
  return (
    <View>
      <Body muted>{caption}</Body>
      <Heading level={3}>{title}</Heading>
    </View>
  )
}

// Движок сам показывает итог. Повтор не меняет ни прогресс, ни награды.
const finishReplay = () => undefined

function CatalogReplay({ kind }: { kind: string }) {
  const colors = useThemedColors()
  const overlay = useAdventContentOverlay()
  const campaign = useMemo(() => applyAdventOverlay(getAdventCampaign(), overlay), [overlay])
  const today = todayIsoOf(useLocalCalendarDate({ readNow: getAdventNow }))
  const door = campaign.doors.find(item => item.task.game?.kind === kind && isDoorUnlocked(item, today))
  const game = door?.task.game
  if (!door || !isKitGame(game)) return null

  return (
    <View style={styles.column} testID={`catalog-replay-${kind}`}>
      <GamesSection icon="repeat" title={door.gift.title} hint={door.gift.text}>
        <GameProvider
          namespace={gameText}
          paper={{
            paper: colors.surface, tag: colors.primarySoft, ink: colors.text, inkMuted: colors.textMuted,
            gold: colors.primaryText, edge: colors.border, success: colors.successDark,
          }}
          cover={{ tile: colors.backgroundSecondary, icon: colors.primaryText, edge: colors.border }}
          Medal={ReplayMedal}
          renderResult={({ text }) => <Body variant="strong" aria-live="polite" testID="catalog-replay-result">{text}</Body>}
        >
          <GameEngine
            key={`${door.day}:${overlay?.locale ?? 'ru'}`}
            game={game}
            seed={`${campaign.year}:${door.day}`}
            onOpenLink={openGameLink}
            onComplete={finishReplay}
          />
        </GameProvider>
      </GamesSection>
    </View>
  )
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: GAME_PAGE_MAX_WIDTH, alignSelf: 'center' },
})

export default memo(CatalogReplay)
