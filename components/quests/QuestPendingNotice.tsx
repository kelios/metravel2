import { Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { BUTTON_MIN_TARGET } from '@/components/ui/buttonGroupLayout'
import { translate as i18nT, translatePlural } from '@/i18n'

export type QuestPendingPoint = { id: string; title: string; index: number }

/** Что даст «Завершить квест здесь»: зачёт (#1443), частичное прохождение или ничего. */
export type QuestPendingOutcome = 'credited' | 'partial' | 'unavailable'

type Props = {
  colors: any
  styles: any
  points: QuestPendingPoint[]
  outcome?: QuestPendingOutcome
  /** Внутри колонки финала рамка карточки лишняя: она отнимает ширину у названий. */
  embedded?: boolean
  onGoToStep?: (index: number) => void
  onFinishHere?: () => void
}

/**
 * Долг по отложенным точкам: какие остались, возврат к каждой и выход на финал (#1633).
 * Точек бывает до семи, поэтому возвраты — строки списка, а кнопка одна: на 320–390
 * ряд кнопок с длинными названиями разваливался в столбик.
 */
export default function QuestPendingNotice({ colors, styles, points, outcome = 'partial', embedded = false, onGoToStep, onFinishHere }: Props) {
  return (
    <View style={[styles.section, styles.farStepCard, embedded && localStyles.embedded]} testID="quest-step-pending-notice">
      <Text style={styles.farStepTitle}>
        {translatePlural('quests:components.quests.questWizardStepCard.pending.title', points.length, {
          count: points.length,
        })}
      </Text>
      <Text style={styles.farStepText}>
        {outcome === 'credited'
          ? i18nT('quests:components.quests.questWizardStepCard.pending.explainCredited')
          : outcome === 'unavailable'
            ? i18nT('quests:components.quests.questWizardStepCard.pending.explainNoAnswers')
            : i18nT('quests:components.quests.questWizardStepCard.pending.explain')}
      </Text>
      <View>
        {points.map((point) => {
          const label = i18nT('quests:components.quests.questWizardStepCard.pending.goBack', {
            value1: point.title || String(point.index),
          })
          return (
            <Pressable
              key={point.id}
              onPress={() => onGoToStep?.(point.index)}
              accessibilityRole="button"
              accessibilityLabel={label}
              style={({ pressed }) => [localStyles.row, pressed && localStyles.pressed]}
              testID={`quest-step-pending-go-${point.id}`}
            >
              <Feather name="corner-up-left" size={16} color={colors.brandText} />
              <Text style={[styles.farStepText, localStyles.rowText, { color: colors.primaryText }]}>{label}</Text>
            </Pressable>
          )
        })}
      </View>
      {onFinishHere && outcome !== 'unavailable' && (
        <Button
          label={i18nT('quests:components.quests.questWizardStepCard.farStep.finish')}
          onPress={onFinishHere}
          variant="primary"
          size="sm"
          style={localStyles.finish}
          testID="quest-step-pending-finish"
        />
      )}
    </View>
  )
}

const localStyles = StyleSheet.create({
  embedded: { alignSelf: 'stretch', padding: 0, borderWidth: 0, backgroundColor: 'transparent', marginBottom: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: BUTTON_MIN_TARGET, paddingVertical: 4 },
  pressed: { opacity: 0.7 },
  rowText: { flex: 1, minWidth: 0, fontWeight: '600' },
  finish: { alignSelf: 'flex-start' },
})
