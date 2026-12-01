import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventThisOrThatGame } from '@/types/advent'
import { adventSelfcheckTier } from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import AdventTitleMedal from './AdventTitleMedal'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventThisOrThatGame
  xp?: number
  guest?: boolean
  onComplete: () => void
  onOpenLink: (link: string) => void
}

/**
 * «Или — или» (#3552): раунды по одному, в каждом выбор из двух. Звание — по числу
 * правых («смелых») вариантов, как у теста-самопроверки. Засчитывается при любом итоге.
 */
function AdventThisOrThatTask({ game, xp, guest = false, onComplete, onOpenLink }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const [picks, setPicks] = useState<boolean[]>([])
  const completed = useRef(false)
  const round = game.rounds[picks.length]
  const done = picks.length >= game.rounds.length
  const tier = useMemo(() => (done ? adventSelfcheckTier(game, picks.filter(Boolean).length) : null), [done, game, picks])

  const pick = useCallback(
    (bold: boolean) => {
      if (picks.length >= game.rounds.length) return
      const next = [...picks, bold]
      setPicks(next)
      if (next.length === game.rounds.length && !completed.current) {
        completed.current = true
        onComplete()
      }
    },
    [game.rounds.length, onComplete, picks],
  )

  if (tier) {
    return (
      <View style={styles.wrap} testID="advent-thisorthat-result">
        <AdventTitleMedal title={tier.title} caption={i18nT('adventStatic:game.selfcheck.yourTitle')} />
        <Text style={styles.softText}>{tier.text}</Text>
        {tier.link ? (
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={tier.linkLabel ?? i18nT('adventStatic:sheet.openLink')}
            variant="outline"
            size="sm"
            onPress={() => onOpenLink(tier.link as string)}
            testID="advent-thisorthat-link"
          />
        ) : null}
        <AdventCelebration
          testID="advent-thisorthat-celebration"
          text={guest ? i18nT('adventStatic:game.selfcheck.doneGuest') : i18nT('adventStatic:game.selfcheck.done')}
          xp={xp}
        />
      </View>
    )
  }
  if (!round) return null

  return (
    <View style={styles.wrap} testID="advent-thisorthat">
      {picks.length === 0 ? <Text style={styles.lead}>{i18nT('adventStatic:game.thisorthat.lead')}</Text> : null}
      <Text style={styles.meta} accessibilityLiveRegion="polite">
        {i18nT('adventStatic:game.thisorthat.counter', { value1: formatInteger(picks.length + 1), value2: formatInteger(game.rounds.length) })}
      </Text>
      <View style={styles.columns}>
        {[round.left, round.right].map((label, side) => (
          <Pressable
            key={`${picks.length}-${side}`}
            onPress={() => pick(side === 1)}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={[styles.card, local.side]}
            testID={`advent-thisorthat-${side === 0 ? 'left' : 'right'}`}
          >
            <Text style={[styles.cardText, local.label]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

const local = StyleSheet.create({
  // Равные половины на 320 px: основа 0 вместо 45% сетки, ширина не зависит от длины подписи.
  side: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: 88, justifyContent: 'center' },
  label: { textAlign: 'center' },
})

export default memo(AdventThisOrThatTask)
