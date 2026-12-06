import { memo, useCallback, useMemo, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { formatInteger } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { AdventSelfcheckGame } from '@/types/advent'
import { adventSelfcheckTier } from '@/utils/advent/adventGames'
import AdventCelebration from '../AdventCelebration'
import AdventGameShare, { type AdventGameShareContext } from './AdventGameShare'
import { useAdventPaper } from '../useAdventPaper'
import AdventTitleMedal from './AdventTitleMedal'
import { createAdventGameStyles } from './adventGameStyles'

type Props = {
  game: AdventSelfcheckGame
  xp?: number
  /** Гость (#3519): без «дверца засчитана». */
  guest?: boolean
  onComplete: (answers: readonly number[]) => void
  onOpenLink: (link: string) => void
  share: AdventGameShareContext
  savedAnswers?: readonly number[]
  alreadyCompleted?: boolean
}

/**
 * Тест «Настоящий ли вы путешественник?» (#3487): человек отмечает, что с ним
 * было, и получает звание с медалью. Обидных итогов нет — каждое звание
 * засчитывает дверцу (гостю — после входа, #3519) и зовёт к следующему окну.
 */
function AdventSelfcheckTask({ game, xp, guest = false, onComplete, onOpenLink, share, savedAnswers, alreadyCompleted }: Props) {
  const { t } = useTranslation()
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set())
  const [submittedAnswers, setSubmittedAnswers] = useState<readonly number[]>()
  const answers = savedAnswers ?? submittedAnswers
  const marked = useMemo(() => answers ? new Set(answers.filter((index) => index < game.items.length)) : checked,
    [answers, game.items.length, checked])
  const tier = answers ? adventSelfcheckTier(game, marked.size) : null

  const toggle = useCallback((index: number) => {
    setChecked((previous) => {
      const next = new Set(previous)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }, [])

  const submit = useCallback(() => {
    const selection = [...checked]
    setSubmittedAnswers(selection)
    onComplete(selection)
  }, [checked, onComplete])

  const answerGrid = (
    <View style={styles.grid}>
      {game.items.map((item, index) => {
        const isOn = marked.has(index)
        return (
          <Pressable
            key={index}
            onPress={tier ? undefined : () => toggle(index)}
            disabled={!!tier}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isOn, disabled: !!tier }}
            // accessibilityState не маппится в aria в RN Web — дублируем, как ConsentCheckbox.
            aria-checked={isOn}
            accessibilityLabel={item}
            style={[styles.card, isOn && styles.cardSelected]}
            testID={`advent-selfcheck-item-${index}`}
          >
            <Feather name={isOn ? 'check-square' : 'square'} size={18} color={isOn ? paper.gold : paper.inkMuted} />
            <Text style={styles.cardText}>{item}</Text>
          </Pressable>
        )
      })}
    </View>
  )

  if (tier) {
    return (
      <View style={styles.wrap} testID="advent-selfcheck-result">
        <AdventTitleMedal title={tier.title} caption={t('adventStatic:game.selfcheck.yourTitle')} />
        <Text style={styles.softText}>{tier.text}</Text>
        {tier.link ? (
          <Button
            labelNumberOfLines={2}
            style={styles.button}
            label={tier.linkLabel ?? t('adventStatic:sheet.openLink')}
            variant="outline"
            size="sm"
            onPress={() => onOpenLink(tier.link as string)}
            testID="advent-selfcheck-link"
          />
        ) : null}
        {alreadyCompleted ? null : (
          <AdventCelebration testID="advent-selfcheck-celebration" text={guest ? t('adventStatic:game.selfcheck.doneGuest') : t('adventStatic:game.selfcheck.done')} xp={xp} />
        )}
        <AdventGameShare
          {...share}
          kind="title"
          titleRank={game.tiers.filter((candidate) => candidate.min < tier.min).length}
          title={tier.title}
          subtitle={t('adventStatic:game.selfcheck.shareSubtitle')}
          shareLabel={t('adventStatic:game.selfcheck.share')}
          shareText={t('adventStatic:game.selfcheck.shareText', { value1: tier.title })}
          filename={`metravel-zvanie-${share.year}.png`}
          testIDPrefix="advent-selfcheck"
        />
        <Text style={styles.meta} accessibilityRole="header">{t('adventStatic:game.selfcheck.answers')}</Text>
        {answerGrid}
      </View>
    )
  }

  return (
    <View style={styles.wrap} testID="advent-selfcheck">
      <Text style={styles.lead}>
        {alreadyCompleted ? t('adventStatic:game.selfcheck.restorePrompt') : t('adventStatic:game.selfcheck.lead')}
      </Text>
      {answerGrid}
      <Text style={styles.meta} accessibilityLiveRegion="polite">
        {t('adventStatic:game.selfcheck.counter', { value1: formatInteger(checked.size), value2: formatInteger(game.items.length) })}
      </Text>
      <Button labelNumberOfLines={2} style={styles.button} label={t('adventStatic:game.selfcheck.submit')} onPress={submit} testID="advent-selfcheck-submit" />
    </View>
  )
}

export default memo(AdventSelfcheckTask)
