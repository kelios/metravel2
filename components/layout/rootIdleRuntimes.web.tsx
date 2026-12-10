import { safeLazy } from '@/components/layout/safeLazy'

// These runtimes are not part of the first paint. On web they stay out of the
// root layout chunk and load after hydration. Native keeps the static imports.
// safeLazy: a failed chunk renders nothing instead of throwing into the
// app-wide ErrorBoundary — these runtimes draw nothing on success either.
export const QuestProgressQueueRuntime = safeLazy(
  () => import('@/components/quests/QuestProgressQueueRuntime'),
  'QuestProgressQueueRuntime',
)
export const ProfileLanguageSyncRuntime = safeLazy(
  () => import('@/components/profile/ProfileLanguageSyncRuntime'),
  'ProfileLanguageSyncRuntime',
)
export const TermsReacceptGate = safeLazy(
  () => import('@/components/auth/TermsReacceptGate'),
  'TermsReacceptGate',
)
