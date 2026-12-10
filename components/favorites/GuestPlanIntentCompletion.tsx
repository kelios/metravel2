import { useGuestPlanIntentCompletion } from '@/hooks/useGuestPlanIntentCompletion'

// Loaded after the first paint: finishing a guest "add to plan" intent needs
// the travel-status store, which is not part of the homepage or route shell.
export default function GuestPlanIntentCompletion({
  isAuthenticated,
  userId,
}: {
  isAuthenticated: boolean
  userId: string | null | undefined
}) {
  useGuestPlanIntentCompletion(isAuthenticated, userId)
  return null
}
