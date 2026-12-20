import { useLocalSearchParams } from 'expo-router'

import GameActivityScreen from '@/components/games/GameActivityScreen'
import GameCategoryScreen from '@/components/games/GameCategoryScreen'
import { parseGameCategory } from '@/components/games/gameCategory'

export default function GameActivityRoute() {
  const { slug } = useLocalSearchParams<{ slug?: string | string[] }>()
  const category = parseGameCategory(slug)
  if (category) return <GameCategoryScreen category={category} />
  return <GameActivityScreen key={String(slug)} slug={slug} loaderData={null} />
}
