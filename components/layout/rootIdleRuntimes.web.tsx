import { safeLazy } from '@/components/layout/safeLazy'

// These runtimes are not part of the first paint. On web they stay out of the
// root layout chunk and load after hydration from ONE shared chunk
// (rootIdleRuntimeModules): they mount together, and each extra file counts
// against `all.maxFiles` in config/bundle-budget.json. Native keeps static imports.
// safeLazy: a failed chunk renders nothing instead of throwing into the
// app-wide ErrorBoundary — these runtimes draw nothing on success either.
// Promise.resolve: Metro may hand back a bare thenable (docs/NATIVE_COMPAT_RULES.md rule 3).
const loadRootIdleRuntimes = () => Promise.resolve(import('./rootIdleRuntimeModules'))

export const QuestProgressQueueRuntime = safeLazy(
  () => loadRootIdleRuntimes().then((m) => ({ default: m.QuestProgressQueueRuntime })),
  'QuestProgressQueueRuntime',
)
export const ProfileLanguageSyncRuntime = safeLazy(
  () => loadRootIdleRuntimes().then((m) => ({ default: m.ProfileLanguageSyncRuntime })),
  'ProfileLanguageSyncRuntime',
)
export const TermsReacceptGate = safeLazy(
  () => loadRootIdleRuntimes().then((m) => ({ default: m.TermsReacceptGate })),
  'TermsReacceptGate',
)
export const GuestPlanIntentCompletion = safeLazy(
  () => loadRootIdleRuntimes().then((m) => ({ default: m.GuestPlanIntentCompletion })),
  'GuestPlanIntentCompletion',
)
