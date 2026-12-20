import type { ImmutableRequest } from 'expo-server'
import { useLoaderData, useLocalSearchParams } from 'expo-router'

import GameActivityScreen from '@/components/games/GameActivityScreen'
import GameCategoryScreen from '@/components/games/GameCategoryScreen'
import { parseGameCategory } from '@/components/games/gameCategory'
import { parseGameActivitySlug } from '@/components/games/gameActivityAddress'
import { gameActivityNotFoundMarker } from '@/components/games/gameActivityNotFound'
import type { GameRouteLoaderPayload } from '@/components/games/gameActivityRouteLoader'

export { default as ErrorBoundary } from '@/components/ui/LoaderScreenErrorBoundary'

/**
 * #4272: страница занятия. Loader и метаданные работают на сервере; клиент читает данные
 * loader'а (`/_expo/loaders/(tabs)/games/<slug>` nginx отдаёт рендереру, #4269) только в
 * SSR-сборке. `null` — данных у сервера нет: экран читает каталог и манифест сам.
 */
function LoaderGameActivity({ slug }: { slug: string | string[] | undefined }) {
  const loaderData = useLoaderData() as GameRouteLoaderPayload | undefined
  const category = parseGameCategory(slug)
  if (category) return <GameCategoryScreen category={category} loaderData={loaderData?.kind === 'category' ? loaderData : undefined} />
  return <GameActivityScreen slug={slug} loaderData={loaderData?.kind === 'category' ? null : loaderData ?? null} />
}

export default function GameActivityRoute() {
  const { slug } = useLocalSearchParams<{ slug?: string | string[] }>()
  const category = parseGameCategory(slug)
  if (category) {
    return process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR === 'true'
      ? <LoaderGameActivity key={category} slug={slug} />
      : <GameCategoryScreen key={category} category={category} />
  }
  // #4391: сегмент, который занятием быть не может (`/games/Kids`, `/games/foo_bar`, рубрика), —
  // «не найдено» без запроса loader'а. Шлюз и loader пропускают только `[a-z0-9-]`: такой запрос
  // ушёл бы в общую 404-оболочку, и `useLoaderData` оставил бы пустой экран. То же дерево рисует
  // оболочка `games/[slug].html` (её `slug` — «[slug]», тоже не занятие).
  if (!parseGameActivitySlug(slug)) {
    return <GameActivityScreen key={String(slug)} slug={slug} loaderData={gameActivityNotFoundMarker(slug)} />
  }
  return process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR === 'true'
    ? <LoaderGameActivity key={String(slug)} slug={slug} />
    : <GameActivityScreen key={String(slug)} slug={slug} loaderData={null} />
}

export async function loader(request: ImmutableRequest | undefined, params: Record<string, string | string[]>) {
  const { loadGameActivityRoute } = await import('@/components/games/gameActivityRouteLoader')
  return loadGameActivityRoute(request, params)
}

export async function generateMetadata(request: ImmutableRequest | undefined, params: Record<string, string | string[]>) {
  const { gameActivityRouteMetadata } = await import('@/components/games/gameActivityRouteLoader')
  return gameActivityRouteMetadata(request, params)
}
