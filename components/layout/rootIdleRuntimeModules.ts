// Single async chunk for the root runtimes that wait until after hydration on web
// (rootIdleRuntimes.web.tsx). One module = one release file instead of one per
// runtime: they all mount at the same moment, so splitting them further buys nothing.
export { default as QuestProgressQueueRuntime } from '@/components/quests/QuestProgressQueueRuntime'
export { default as ProfileLanguageSyncRuntime } from '@/components/profile/ProfileLanguageSyncRuntime'
export { default as TermsReacceptGate } from '@/components/auth/TermsReacceptGate'
export { default as GuestPlanIntentCompletion } from '@/components/favorites/GuestPlanIntentCompletion'
