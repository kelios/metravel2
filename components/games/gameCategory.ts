import { resolveStaticRouteSeo } from '@/utils/seoRoutes/staticRoutes'
import type { GameActivity } from './gameActivity'
import { GAME_CATEGORY_SLUGS } from './gameActivityAddress'

export type GameCategory = (typeof GAME_CATEGORY_SLUGS)[number]

export function parseGameCategory(value: unknown): GameCategory | null {
  const part = Array.isArray(value) ? value[0] : value
  return GAME_CATEGORY_SLUGS.find(category => category === part) ?? null
}

export function gameCategoryPath(category: GameCategory): `/games/${GameCategory}` {
  return `/games/${category}`
}

export function gameCategoryCopy(category: GameCategory, t: (key: string) => string) {
  const page = resolveStaticRouteSeo(gameCategoryPath(category), t)
  if (!page) throw new Error(`Missing SEO for game category ${category}`)
  return { title: page.title, description: page.description }
}

/** Stable editorial destinations, expressed in the same API fields as the interactive catalog. */
export function gameCategoryActivities(category: GameCategory, activities: readonly GameActivity[]) {
  return activities.filter(activity => {
    switch (category) {
      case 'kids': return activity.audience.includes('kids') || activity.audience.includes('family')
      case 'couples': return activity.audience.includes('couple')
      case 'friends': return activity.audience.includes('friends')
      case 'car': return activity.situations.includes('car')
      case 'walk': return activity.situations.includes('walk')
      case 'print': return activity.situations.includes('print') && activity.printUrl !== null
    }
  })
}
