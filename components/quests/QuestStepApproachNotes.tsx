import type { StyleProp, TextStyle } from 'react-native'
import { Text } from 'react-native'

import { translate as i18nT } from '@/i18n'

import { legSummaryText } from './questLegSummary'
import type { QuestLegInfo } from './questStepDistance'

type Props = {
  style: StyleProp<TextStyle>
  /** Заметный перегон от последней отвеченной точки. */
  approachLeg: QuestLegInfo | null | undefined
  /** Ответов ещё нет: расстояние считать не от чего, а квест часто открывают из дома. */
  notThereYet: boolean
}

/** Короткие строки над историей шага: сколько идти или что делать, если вы ещё не на месте. */
export function QuestStepApproachNotes({ style, approachLeg, notThereYet }: Props) {
  return (
    <>
      {approachLeg && (
        <Text style={style} testID="quest-step-approach-note">
          {i18nT('quests:components.quests.questWizardStepCard.approachNote', { value1: legSummaryText(approachLeg) })}
        </Text>
      )}
      {notThereYet && (
        <Text style={style} testID="quest-step-not-there-yet">
          {i18nT('quests:components.quests.questWizardStepCard.notThereYet')}
        </Text>
      )}
    </>
  )
}
