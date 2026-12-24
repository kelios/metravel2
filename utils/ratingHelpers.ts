import { formatNumber } from '@/i18n/format'

/**
 * Канонический вывод оценки (#1459): дробную часть печатает локаль — русскому
 * пользователю «4,6», а не «4.6». Новое место, где показывается рейтинг, зовёт
 * этот форматтер, а не собирает строку через `toFixed`.
 */
export function formatRatingValue(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/**
 * Вычисляет приблизительный новый рейтинг при добавлении/изменении оценки
 */
export function calculateNewRating(
  currentRating: number,
  count: number,
  newValue: number,
  previousUserRating: number | null,
): number {
  if (count === 0) return newValue

  if (previousUserRating !== null && previousUserRating !== 0) {
    const totalSum = currentRating * count
    const newSum = totalSum - previousUserRating + newValue
    return Number((newSum / count).toFixed(1))
  }

  const totalSum = currentRating * count
  const newSum = totalSum + newValue
  return Number((newSum / (count + 1)).toFixed(1))
}

export type RatingSnapshot = { rating: number; rating_count: number; user_rating: number | null }
export type RatingDisplay = { rating: number | null; ratingCount: number; userRating: number | null }

/** Pure optimistic projection only. Unknown snapshot is not the same as a
 * confirmed `user_rating:null`; keep the known aggregate until the server
 * provides its denominator and the current user's previous contribution. */
export function selectOptimisticRating(
  current: RatingSnapshot | undefined,
  pending: number | null,
  initial: RatingDisplay,
): RatingDisplay {
  const userRating = pending ?? (current ? current.user_rating : initial.userRating)
  if (!current) return { ...initial, userRating }
  if (pending === null) return { rating: current.rating, ratingCount: current.rating_count, userRating }
  return {
    rating: calculateNewRating(current.rating, current.rating_count, pending, current.user_rating),
    ratingCount: current.rating_count + (current.user_rating === null ? 1 : 0),
    userRating,
  }
}
