import type { QuestWizardProps } from '@/components/quests/QuestWizard'
import type { FrontendQuestBundle } from '@/utils/questAdapters'

export type ResumeProgressCallbacks = Required<Pick<QuestWizardProps, 'onProgressChange' | 'onProgressReset'>>
export type ResumeProgressInput = ResumeProgressCallbacks & {
  bundle: FrontendQuestBundle | null | undefined
  questId: string | undefined
  focused: boolean
  isAuthenticated: boolean
  userId: string | number | null | undefined
}
