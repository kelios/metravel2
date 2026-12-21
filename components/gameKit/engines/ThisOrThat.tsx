import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import { formatInteger } from '@/i18n/format'
import type { ThisOrThatGame } from '../types'
import { gameSelfcheckTier } from '../rules'
import { GameResult, useGameKit } from '../GameProvider'

type Props = {
  game: ThisOrThatGame
  onComplete: () => void
  onOpenLink: (link: string) => void
}

/**
 * «Или — или» (#3552): раунды по одному, в каждом выбор из двух. Звание — по числу
 * правых («смелых») вариантов, как у теста-самопроверки. Засчитывается при любом итоге.
 */
function ThisOrThat({ game, onComplete, onOpenLink }: Props) {
  const { styles, t, prefix, Medal } = useGameKit()
  const [picks, setPicks] = useState<boolean[]>([])
  const completed = useRef(false)
  const round = game.rounds[picks.length]
  const done = picks.length >= game.rounds.length
  const tier = useMemo(() => (done ? gameSelfcheckTier(game, picks.filter(Boolean).length) : null), [done, game, picks])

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
      <View style={styles.wrap} testID={`${prefix}-thisorthat-result`}>
        <Medal title={tier.title} caption={t('game.selfcheck.yourTitle')} />
        <Text style={styles.softText}>{tier.text}</Text>
        {tier.link ? (
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={tier.linkLabel ?? t('sheet.openLink')}
            variant="outline"
            size="sm"
            onPress={() => onOpenLink(tier.link as string)}
            testID={`${prefix}-thisorthat-link`}
          />
        ) : null}
        <GameResult kind="thisorthat" />
      </View>
    )
  }
  if (!round) return null

  return (
    <View style={styles.wrap} testID={`${prefix}-thisorthat`}>
      {picks.length === 0 ? <Text style={styles.lead}>{t('game.thisorthat.lead')}</Text> : null}
      <Text style={styles.meta} accessibilityLiveRegion="polite">
        {t('game.thisorthat.counter', { value1: formatInteger(picks.length + 1), value2: formatInteger(game.rounds.length) })}
      </Text>
      <View style={styles.columns}>
        {[round.left, round.right].map((label, side) => (
          <Pressable
            key={`${picks.length}-${side}`}
            onPress={() => pick(side === 1)}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={[styles.card, local.side]}
            testID={`${prefix}-thisorthat-${side === 0 ? 'left' : 'right'}`}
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

export default memo(ThisOrThat)
