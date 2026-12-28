import type { ResumeProgressCallbacks, ResumeProgressInput } from './unfinishedQuestProgress.types'

// Native owns the next-day offer. Keep the original callback references on web.
export function useUnfinishedQuestProgress(input: ResumeProgressInput): ResumeProgressCallbacks {
  return input
}
