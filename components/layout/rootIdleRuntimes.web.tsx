import { lazy } from 'react'

// These runtimes are not part of the first paint. On web they stay out of the
// root layout chunk and load after hydration. Native keeps the static imports.
export const QuestProgressQueueRuntime = lazy(() => import('@/components/quests/QuestProgressQueueRuntime'))
export const ProfileLanguageSyncRuntime = lazy(() => import('@/components/profile/ProfileLanguageSyncRuntime'))
export const TermsReacceptGate = lazy(() => import('@/components/auth/TermsReacceptGate'))
