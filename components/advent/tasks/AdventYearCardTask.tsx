import { memo, useCallback, useMemo, useRef } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { AdventYearCardGame } from '@/types/advent'
import AdventCelebration from '../AdventCelebration'
import AdventGameShare, { type AdventGameShareContext } from './AdventGameShare'
import { useAdventPaper } from '../useAdventPaper'
import { createAdventGameStyles } from './adventGameStyles'
import { useAdventLocalDraft } from './useAdventLocalDraft'

type Props = {
  game: AdventYearCardGame
  xp?: number
  guest?: boolean
  onComplete: () => void
  onOpenLink: (link: string) => void
  share: AdventGameShareContext
  draftKey?: string
  alreadyCompleted?: boolean
}

/**
 * «Открытка года» (#3554): вопросы о годе по одному, ответ — из готовых вариантов.
 * Итог — открытка из ответов, её можно отправить картинкой. Засчитывается, когда
 * отвечены все вопросы; ссылка зовёт написать заметку о поездке.
 */
function AdventYearCardTask({ game, xp, guest = false, onComplete, onOpenLink, share, draftKey, alreadyCompleted }: Props) {
  const paper = useAdventPaper()
  const styles = useMemo(() => createAdventGameStyles(paper), [paper])
  const signature = JSON.stringify(game.prompts)
  const draft = useAdventLocalDraft<number[]>(draftKey, signature, [], raw => {
    if (!Array.isArray(raw) || raw.length > game.prompts.length
      || !raw.every((index, question) => Number.isSafeInteger(index) && index >= 0
        && index < game.prompts[question].options.length)) return null
    return raw
  })
  const answers = draft.value
  const completed = useRef(false)
  const prompt = game.prompts[answers.length]
  const done = answers.length >= game.prompts.length
  const answer = useCallback((index: number) => {
    if (!draft.ready || completed.current || answers.length >= game.prompts.length
      || !game.prompts[answers.length].options[index]) return
    const next = [...answers, index]
    if (!draft.save(next)) return
    if (next.length === game.prompts.length) {
      completed.current = true
      if (!alreadyCompleted) onComplete()
    }
  }, [answers, draft, game.prompts, alreadyCompleted, onComplete])

  const lines = game.prompts.map((item, index) => ({ prompt: item.prompt, answer: item.options[answers[index]] ?? '' }))

  if (!draft.ready) return <Text style={styles.meta}>{i18nT('adventStatic:game.draftLoading')}</Text>

  if (done) {
    return (
      <View style={styles.wrap} testID="advent-yearcard-result">
        <View style={[local.card, { borderColor: paper.gold, backgroundColor: paper.tag }]} testID="advent-yearcard-card">
          <Text style={[styles.softTitle, local.title]}>{game.title}</Text>
          {lines.map((line, index) => (
            <View key={index} style={local.line}>
              <Text style={styles.meta}>{line.prompt}</Text>
              <Text style={[styles.softText, local.answer]}>{line.answer}</Text>
            </View>
          ))}
        </View>
        <ButtonGroup>
          {game.link ? (
            <Button
              labelNumberOfLines={2}
              style={styles.button}
              label={game.linkLabel ?? i18nT('adventStatic:sheet.openLink')}
              variant="outline"
              size="sm"
              onPress={() => onOpenLink(game.link as string)}
              testID="advent-yearcard-link"
            />
          ) : null}
          {!alreadyCompleted && !completed.current && draftKey ? (
            <Button label={i18nT('adventStatic:sheet.markDone')} onPress={() => {
              if (completed.current) return
              completed.current = true
              onComplete()
            }} />
          ) : null}
        </ButtonGroup>
        <AdventCelebration
          testID="advent-yearcard-celebration"
          text={!alreadyCompleted && !completed.current && draftKey
            ? i18nT('adventStatic:game.yearcard.restored')
            : guest ? i18nT('adventStatic:game.yearcard.doneGuest') : i18nT('adventStatic:game.yearcard.done')}
          xp={alreadyCompleted || !completed.current ? undefined : xp}
        />
        <AdventGameShare
          {...share}
          kind="fortune"
          title={game.title}
          subtitle={lines.map((line) => line.answer).join(' · ')}
          shareLabel={i18nT('adventStatic:game.yearcard.share')}
          shareText={i18nT('adventStatic:game.yearcard.shareText')}
          filename={`metravel-otkrytka-${share.year}.png`}
          testIDPrefix="advent-yearcard"
        />
      </View>
    )
  }
  if (!prompt) return null

  return (
    <View style={styles.wrap} testID="advent-yearcard">
      {answers.length === 0 ? <Text style={styles.lead}>{i18nT('adventStatic:game.yearcard.lead')}</Text> : null}
      <Text style={styles.meta} accessibilityLiveRegion="polite">
        {i18nT('adventStatic:game.yearcard.counter', { value1: formatInteger(answers.length + 1), value2: formatInteger(game.prompts.length) })}
      </Text>
      <Text style={[styles.softText, local.prompt]}>{prompt.prompt}</Text>
      <View style={styles.grid}>
        {prompt.options.map((option, index) => (
          <Pressable
            key={`${answers.length}-${index}`}
            onPress={() => answer(index)}
            accessibilityRole="button"
            accessibilityLabel={option}
            style={styles.card}
            testID={`advent-yearcard-option-${index}`}
          >
            <Text style={styles.cardText}>{option}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

const local = StyleSheet.create({
  card: { gap: DESIGN_TOKENS.spacing.xs, padding: DESIGN_TOKENS.spacing.sm, borderRadius: DESIGN_TOKENS.radii.md, borderWidth: 1 },
  title: { fontSize: 17 },
  line: { gap: 2 },
  answer: { fontWeight: '600' },
  prompt: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
})

export default memo(AdventYearCardTask)
