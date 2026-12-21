import type { GameActivity } from '@/components/games/gameActivity'

// Web continues to use the current tab's React Query cache.
export function useOfflineGames(_travelId?: number | string, _slug?: string) {
  return { offline: false, activities: [] as GameActivity[], pending: false, hidden: false }
}
