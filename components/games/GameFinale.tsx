import Feather from '@expo/vector-icons/Feather'
import type { Href } from 'expo-router'
import type { Ref } from 'react'
import { StyleSheet, View, type ViewInstance } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { GameActivity } from './gameActivity'
import { gameActivityTitle } from './gameActivityText'
import { gameLeaders } from './gamePlayMode'
import { GamePlayerBadge } from './GamePlayModeSheet'
import type { GameNextStep } from './gameNextStep'
import { gameResultDifficultyKey, gameStampMark, useGameResultShare, type GameResult } from './useGameResultShare'

const { radii, spacing } = DESIGN_TOKENS
const STAMP_SIZE = 96

const NEXT_ACTIONS: Record<GameNextStep['kind'], string> = {
  article: 'gamesStatic:nextArticle',
  quest: 'gamesStatic:nextQuest',
  game: 'gamesStatic:nextGame',
  catalog: 'gamesStatic:allGames',
}

export function GameNextStepRow({ step }: { step: GameNextStep }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const name = step.kind === 'game' ? gameActivityTitle(step.activity) : { text: step.kind === 'catalog' ? '' : step.label ?? '', lang: undefined }
  return (
    <View style={[styles.next, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="game-next-step">
      <Heading level={2} style={styles.nextTitle}>{t('gamesStatic:nextTitle')}</Heading>
      {name.text ? <Body variant="strong" lang={name.lang}>{name.text}</Body> : null}
      {step.kind === 'game' && step.reason && <Body variant="small" muted>{t(
        step.reason === 'samePlace' ? 'gamesStatic:nextColoringSamePlace'
          : step.reason === 'sameRoute' ? 'gamesStatic:nextColoringSameRoute' : 'gamesStatic:nextColoringAge',
      )}</Body>}
      {step.kind === 'catalog' && <Body variant="small" muted>{t('gamesStatic:nextColoringCatalog')}</Body>}
      <LinkPressable href={step.href as Href} style={styles.nextLink}>
        <Body variant="strong" color={colors.primaryText}>{t(NEXT_ACTIONS[step.kind])}</Body>
        <Feather name="arrow-right" size={18} color={colors.primaryText} aria-hidden />
      </LinkPressable>
    </View>
  )
}

/** Таблица очков по игрокам; победитель назван словом, а не только цветом. */
function Scoreboard({ scores, label, points }: { points: boolean; scores: readonly number[]; label: 'team' | 'player' }) {
  const { t } = useTranslation()
  const leaders = gameLeaders(scores)
  return (
    <View style={styles.group} testID="game-scoreboard">
      <Heading level={2} style={styles.nextTitle}>{t('gamesStatic:scoreboardTitle')}</Heading>
      {scores.map((score, player) => (
        <View key={player} testID={`game-score-row-${player}`} style={styles.scoreRow}>
          {label === 'team'
            ? <Body variant="strong">{t('gamesStatic:quizTeamName', { number: formatInteger(player + 1) })}</Body>
            : <GamePlayerBadge player={player} />}
          <Body variant="strong">{t(points ? 'gamesStatic:miniPoints' : 'gamesStatic:scorePlayer', { value1: formatInteger(score) })}</Body>
          {leaders.includes(player) && <Body variant="small" muted>{t('gamesStatic:scoreboardLeader')}</Body>}
        </View>
      ))}
    </View>
  )
}

/**
 * Финал раунда (`games-round.md` → 3): штамп, результат, таблица игроков, один шаг «Что
 * дальше», «Сыграть ещё раз», «Поделиться» и ссылка «Все игры в дорогу». «Сыграть ещё раз» —
 * главное действие, когда шага нет. Тихий режим — без «Поделиться».
 */
export default function GameFinale({ activity, title, summary, result, scores, scoreLabel = 'player', nextStep, onReplay, actionsRef }: {
  activity: GameActivity
  title: string
  summary: string
  result: GameResult
  /** Очки по игрокам; `null` — играли одним экраном. */
  scores: readonly number[] | null
  scoreLabel?: 'team' | 'player'
  nextStep: GameNextStep | null
  onReplay: () => void
  /** Ряд действий — цель прокрутки над нижней панелью (#4295). */
  actionsRef?: Ref<ViewInstance>
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { status, share } = useGameResultShare(activity, result)
  const difficultyKey = gameResultDifficultyKey(result)

  return (
    <View style={styles.group} testID="game-finale">
      <View style={styles.head}>
        <View aria-hidden style={[styles.stamp, { borderColor: colors.primaryDark, backgroundColor: colors.primarySoft }]}>
          <Body variant="strong" color={colors.primaryDark}>{gameStampMark(activity)}</Body>
          <Body variant="small" color={colors.primaryDark}>{`${formatInteger(result.score)}/${formatInteger(result.total)}`}</Body>
        </View>
        <View style={styles.headText}>
          <Heading level={2}>{difficultyKey ? `${title} · ${t(difficultyKey)}` : title}</Heading>
          <Body variant="large">{summary}</Body>
        </View>
      </View>
      {scores && <Scoreboard scores={scores} label={scoreLabel} points={result.kind === 'mini-game'} />}
      {nextStep && <GameNextStepRow step={nextStep} />}
      <View ref={actionsRef}>
        <ButtonGroup>
          {!activity.quietMode && (
            <Button
              label={t('gamesStatic:shareResult')}
              variant="soft"
              loading={status === 'busy'}
              icon={<Feather name="share-2" size={16} color={colors.primaryText} />}
              onPress={() => { void share() }}
            />
          )}
          <Button
            label={t('gamesStatic:replay')}
            variant={nextStep ? 'soft' : 'primary'}
            icon={<Feather name="rotate-ccw" size={16} color={nextStep ? colors.primaryText : colors.textOnPrimary} aria-hidden />}
            onPress={onReplay}
          />
        </ButtonGroup>
      </View>
      <Body variant="small" muted aria-live="polite">
        {status === 'copied' ? t('gamesStatic:shareCopied') : status === 'failed' ? t('gamesStatic:shareFailed') : ''}
      </Body>
      <LinkPressable href="/games" style={styles.nextLink}>
        <Body variant="strong" color={colors.primaryText}>{t('gamesStatic:allGames')}</Body>
        <Feather name="chevron-right" size={18} color={colors.primaryText} aria-hidden />
      </LinkPressable>
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  headText: { flexGrow: 1, flexBasis: 220, minWidth: 0, gap: spacing.xs },
  stamp: {
    width: STAMP_SIZE, height: STAMP_SIZE, borderRadius: STAMP_SIZE / 2, borderWidth: 3,
    alignItems: 'center', justifyContent: 'center', gap: 2,
  },
  next: { gap: spacing.xs, padding: spacing.md, borderWidth: 1, borderRadius: radii.lg },
  nextTitle: { fontSize: 18, lineHeight: 24 },
  nextLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, minHeight: 44 },
  scoreRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
})
