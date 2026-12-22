import { memo, useCallback, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useRouter } from 'expo-router'

import { ASK_FEEDBACK_REASONS, type AskFeedbackReason, type AskFeedbackVote } from '@/api/aiAssist/askProvider'
import type { AiSource } from '@/api/aiAssist/types'
import UIButton from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import type { ThemedColors } from '@/hooks/useTheme'
import { AI_OFFTOPIC_STRIKES_TO_BLOCK } from '@/api/aiAssist/policy'
import { translate as i18nT } from '@/i18n'

import { hasDisplayFields, splitAnswerSources } from './answerSources'
import { AssistantAnswerText } from './AssistantAnswerText'
import { AssistantPlanDays } from './AssistantPlanDays'
import { AssistantSourceCards } from './AssistantSourceCards'
import { AssistantWorldTrails } from './AssistantWorldTrails'
import type { AssistantStyles } from './assistantStyles'
import type { AssistantTurn } from './useAssistantChat'

type SourceRowProps = {
  source: AiSource
  styles: AssistantStyles
  colors: ThemedColors
}

const SourceRow = memo(function SourceRow({ source, styles, colors }: SourceRowProps) {
  const router = useRouter()
  const navigate = useCallback(() => {
    router.push(source.path as never)
  }, [router, source.path])
  // Справка о сайте (#3293) — третий вид источника: запись корпуса, ведёт на страницу сайта, а не на материал.
  const typeLabel =
    source.type === 'quest' ? i18nT('aiAssistStatic:ask.sourceQuest') : source.type === 'help' ? i18nT('aiAssistStatic:ask.sourceHelp') : i18nT('aiAssistStatic:ask.sourceTravel')
  return (
    <Pressable
      // #3511: на web `<a href>` на страницу материала, обычный клик — SPA-переход.
      {...webLinkPressProps({ href: source.path, navigate })}
      accessibilityRole="link"
      accessibilityLabel={`${typeLabel}: ${source.title}`}
      style={({ pressed }) => [styles.sourceRow, pressed && styles.sourceRowPressed]}
      testID={`assistant-source-${source.type}-${source.source_id}`}
    >
      <View style={styles.sourceIcon}>
        <Feather name={source.type === 'quest' ? 'flag' : source.type === 'help' ? 'help-circle' : 'file-text'} size={16} color={colors.primaryDark} />
      </View>
      <View style={styles.sourceTextCol}>
        <Text style={styles.sourceType}>{typeLabel}</Text>
        <Text style={styles.sourceTitle} numberOfLines={2}>
          {source.title}
        </Text>
      </View>
      <Feather name="chevron-right" size={18} color={colors.textMuted} />
    </Pressable>
  )
})

const FEEDBACK_REASON_KEYS: Record<AskFeedbackReason, string> = {
  place: 'aiAssistStatic:ask.feedbackReasonPlace',
  facts: 'aiAssistStatic:ask.feedbackReasonFacts',
  no_answer: 'aiAssistStatic:ask.feedbackReasonNoAnswer',
}

type FeedbackProps = {
  turn: AssistantTurn
  styles: AssistantStyles
  colors: ThemedColors
  onRate: (turnId: string, vote: AskFeedbackVote, reason?: AskFeedbackReason | null) => void
}

/**
 * Оценка ответа (#3296): «Помогло» и «Не помогло» под завершённым ответом; после «Не помогло» —
 * необязательная причина. Один голос на ход: после голоса кнопки сменяет благодарность.
 */
const TurnFeedback = memo(function TurnFeedback({ turn, styles, colors, onRate }: FeedbackProps) {
  const up = useCallback(() => onRate(turn.id, 'up'), [onRate, turn.id])
  const down = useCallback(() => onRate(turn.id, 'down'), [onRate, turn.id])
  if (!turn.vote) {
    return (
      <View style={styles.feedbackRow} testID="assistant-feedback">
        <Text style={styles.feedbackLabel}>{i18nT('aiAssistStatic:ask.feedbackQuestion')}</Text>
        {/* Группа стоит в ряду рядом с вопросом — своей ширины у неё нет, кнопки по подписи. */}
        <ButtonGroup fill={false}>
          <UIButton
            variant="tonal"
            label={i18nT('aiAssistStatic:ask.feedbackUp')}
            icon={<Feather name="thumbs-up" size={16} color={colors.primaryText} />}
            onPress={up}
            testID="assistant-feedback-up"
          />
          <UIButton
            variant="tonal"
            label={i18nT('aiAssistStatic:ask.feedbackDown')}
            icon={<Feather name="thumbs-down" size={16} color={colors.primaryText} />}
            onPress={down}
            testID="assistant-feedback-down"
          />
        </ButtonGroup>
      </View>
    )
  }
  // «Не помогло» без причины: причину можно назвать один раз, можно и не называть.
  const askReason = turn.vote === 'down' && !turn.voteReason
  return (
    <View style={styles.feedbackRow} testID="assistant-feedback-done" accessibilityLiveRegion="polite">
      <Text style={styles.feedbackLabel}>{askReason ? i18nT('aiAssistStatic:ask.feedbackReasonTitle') : i18nT('aiAssistStatic:ask.feedbackThanks')}</Text>
      {askReason
        ? ASK_FEEDBACK_REASONS.map((reason) => (
            <UIButton
              key={reason}
              variant="tonal"
              size="sm"
              label={i18nT(FEEDBACK_REASON_KEYS[reason])}
              onPress={() => onRate(turn.id, 'down', reason)}
              testID={`assistant-feedback-reason-${reason}`}
            />
          ))
        : null}
    </View>
  )
})

type AssistantTurnCardProps = {
  turn: AssistantTurn
  styles: AssistantStyles
  colors: ThemedColors
  busy: boolean
  onRetry: (turnId: string) => void
  onOpenCatalog: () => void
  /** Оценка ответа (#3296); нет — кнопок оценки нет. */
  onRate?: (turnId: string, vote: AskFeedbackVote, reason?: AskFeedbackReason | null) => void
  /** Узкая раскладка (#3295): карточки названных материалов уже. */
  narrow?: boolean
}

function AssistantTurnCardComponent({ turn, styles, colors, busy, onRetry, onOpenCatalog, onRate, narrow = false }: AssistantTurnCardProps) {
  const retry = useCallback(() => onRetry(turn.id), [onRetry, turn.id])
  // Оценивается ход, который служба довела до ответа (`feedbackId`): ответ модели, запасной ответ, справка.
  const showFeedback = Boolean(onRate) && turn.status === 'done' && Boolean(turn.feedbackId)
  const isWorking = turn.status === 'searching' || turn.status === 'streaming'
  const showSources = turn.sources.length > 0 && turn.status !== 'searching'
  // Группа «Ещё по теме»: в режиме страницы (#3290) — соседние материалы; в общем подборе (#3289) —
  // карточки, не прошедшие отбор по месту и условиям вопроса. Модель их не видела.
  // Названные в ответе карточки — первыми, с обложкой и действиями (#3295); остальное свёрнуто под «Ещё
  // материалы». Карточкой рисуется источник с полями показа; без них (старая служба, справка)
  // и когда в ответе не названо ничего — прежний список строк, развёрнутый.
  const cards = useMemo(
    () => (turn.status === 'done' ? splitAnswerSources(turn.answer, turn.sources).recommended.filter(hasDisplayFields) : []),
    [turn.answer, turn.sources, turn.status],
  )
  const listed = cards.length ? turn.sources.filter((source) => !cards.includes(source)) : turn.sources
  const mainSources = listed.filter((source) => source.group !== 'nearby')
  const nearbySources = listed.filter((source) => source.group === 'nearby')
  const [moreOpen, setMoreOpen] = useState(false)
  const toggleMore = useCallback(() => setMoreOpen((open) => !open), [])
  const collapsible = cards.length > 0 && listed.length > 0
  const showList = showSources && (!collapsible || moreOpen)
  // Маршруты мира (#3357) — второй ярус: после ответа по сайту либо под «на сайте материалов нет».
  const worldTrails = turn.status === 'done' || turn.status === 'no_sources' ? (turn.world ?? []) : []
  // Пустой ответ модели (#3291): вместо повтора вопроса — честная фраза; источники остаются ниже.
  // Пустая подсказка (#3345): модель не вызывалась — «на сайте пока нет материалов», найденное рядом ниже.
  const noMaterial = turn.status === 'done' && turn.fallback === true && turn.noMaterial === true
  const answerText =
    turn.status === 'done' && turn.fallback ? (noMaterial ? i18nT('aiAssistStatic:ask.noSources') : i18nT('aiAssistStatic:ask.fallbackAnswer')) : turn.answer

  let notice: string | null = null
  let noticeAction: 'retry' | 'catalog' | null = null
  switch (turn.status) {
    case 'no_sources':
      notice = i18nT('aiAssistStatic:ask.noSources')
      noticeAction = 'catalog'
      break
    case 'off_topic':
      // Отказ модели (второй рубеж) счётчиком не идёт — без предупреждения.
      if (turn.offTopicStrikes === null) break
      {
        // Порог называет служба (#3479): он настраивается, и на отладочном стеке (`AI_ASK_OFFTOPIC_STRIKES`)
        // третий вопрос не по теме ввод не закрывает. Продуктовая константа — только когда служба промолчала.
        const strikesToBlock = turn.offTopicStrikesToBlock ?? AI_OFFTOPIC_STRIKES_TO_BLOCK
        notice =
          turn.offTopicStrikes >= strikesToBlock
            ? i18nT('aiAssistStatic:ask.offTopicBlocked')
            : i18nT('aiAssistStatic:ask.offTopicWarning', { count: turn.offTopicStrikes, max: strikesToBlock })
      }
      break
    case 'unavailable':
    case 'error':
      notice = i18nT('aiAssistStatic:ask.unavailable')
      noticeAction = 'retry'
      break
    case 'busy':
      notice = i18nT('aiAssistStatic:ask.busy')
      noticeAction = 'retry'
      break
    case 'aborted':
      // Иначе остановленный вопрос оставался бы пустой карточкой без подписи и
      // без способа повторить.
      notice = i18nT('aiAssistStatic:ask.stopped')
      noticeAction = 'retry'
      break
    case 'done':
      // Запасной ответ стража (#3291) — не сбой модели: повтор не предлагается. План по дням (#3298) текста не несёт.
      if (!turn.answer.trim() && !turn.fallback && !turn.plan) {
        notice = i18nT('aiAssistStatic:ask.emptyAnswer')
        noticeAction = 'retry'
      }
      // «Материала нет» зовёт в каталог — кнопка та же, что у хода без источников.
      if (noMaterial) noticeAction = 'catalog'
      break
    default:
      break
  }

  return (
    <View style={styles.turn} testID={`assistant-turn-${turn.status}`}>
      <View style={styles.questionBubble}>
        <Text style={styles.roleLabel}>{i18nT('aiAssistStatic:ask.you')}</Text>
        <Text style={styles.questionText}>{turn.question}</Text>
      </View>

      <View style={styles.answerCard}>
        <Text style={styles.roleLabel}>{i18nT('aiAssistStatic:ask.assistant')}</Text>

        {turn.status === 'off_topic' ? (
          <Text style={styles.answerText} testID="assistant-offtopic">
            {i18nT('aiAssistStatic:ask.offTopic')}
          </Text>
        ) : null}

        {answerText ? (
          <AssistantAnswerText
            text={answerText}
            sources={turn.sources}
            style={styles.answerText}
            linkColor={colors.primaryDark}
            testID="assistant-answer-text"
          />
        ) : null}

        {turn.status === 'done' && turn.plan ? <AssistantPlanDays plan={turn.plan} question={turn.question} styles={styles} colors={colors} narrow={narrow} /> : null}

        {isWorking ? (
          <View style={styles.statusRow} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.statusText}>
              {turn.status === 'searching' ? i18nT('aiAssistStatic:ask.searching') : i18nT('aiAssistStatic:ask.writing')}
            </Text>
          </View>
        ) : null}

        {notice || noticeAction ? (
          <>
            {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
            <ButtonGroup>
              {noticeAction === 'retry' ? (
                <UIButton
                  variant="soft"
                  label={i18nT('aiAssistStatic:ask.retry')}
                  onPress={retry}
                  disabled={busy}
                  testID="assistant-retry"
                />
              ) : null}
              {noticeAction === 'catalog' ? (
                <UIButton
                  variant="soft"
                  label={i18nT('aiAssistStatic:ask.openCatalog')}
                  onPress={onOpenCatalog}
                  testID="assistant-open-catalog"
                />
              ) : null}
            </ButtonGroup>
          </>
        ) : null}

        {turn.status === 'done' && turn.removedLinks > 0 ? (
          <Text style={styles.noticeText} testID="assistant-links-removed">
            {i18nT('aiAssistStatic:ask.linksRemoved')}
          </Text>
        ) : null}

        {showFeedback && onRate ? <TurnFeedback turn={turn} styles={styles} colors={colors} onRate={onRate} /> : null}

        {showSources && cards.length > 0 ? (
          <>
            <Text style={styles.sourcesTitle}>{i18nT('aiAssistStatic:ask.sourcesTitle')}</Text>
            <AssistantSourceCards sources={cards} colors={colors} narrow={narrow} />
          </>
        ) : null}

        {showSources && collapsible ? (
          <View style={styles.noticeActions}>
            <UIButton
              variant="ghost"
              size="sm"
              label={moreOpen ? i18nT('aiAssistStatic:ask.moreMaterialsCollapse') : `${i18nT('aiAssistStatic:ask.moreMaterials')} (${listed.length})`}
              icon={<Feather name={moreOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primaryText} />}
              onPress={toggleMore}
              testID="assistant-sources-more"
            />
          </View>
        ) : null}

        {showList && mainSources.length > 0 ? (
          <>
            {/* Заголовок «Источники» уже стоит над карточками; без карточек список — он и есть источники. */}
            {cards.length === 0 ? <Text style={styles.sourcesTitle}>{i18nT('aiAssistStatic:ask.sourcesTitle')}</Text> : null}
            {mainSources.map((source) => (
              <SourceRow key={`${source.type}-${source.source_id}`} source={source} styles={styles} colors={colors} />
            ))}
          </>
        ) : null}

        {showList && nearbySources.length > 0 ? (
          <>
            <Text style={styles.sourcesTitle} testID="assistant-sources-nearby">
              {i18nT('aiAssistStatic:ask.nearbyTitle')}
            </Text>
            {nearbySources.map((source) => (
              <SourceRow key={`${source.type}-${source.source_id}`} source={source} styles={styles} colors={colors} />
            ))}
          </>
        ) : null}

        {worldTrails.length > 0 ? <AssistantWorldTrails trails={worldTrails} styles={styles} colors={colors} layerUrl={turn.worldLayerUrl} /> : null}
      </View>
    </View>
  )
}

export const AssistantTurnCard = memo(AssistantTurnCardComponent)
