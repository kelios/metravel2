import type { ImmutableRequest } from 'expo-server'
import { useLoaderData, useLocalSearchParams } from 'expo-router'

import GameActivityScreen from '@/components/games/GameActivityScreen'
import type { GameActivityLoaderPayload } from '@/components/games/gameActivityRouteLoader'

export { default as ErrorBoundary } from '@/components/ui/LoaderScreenErrorBoundary'

/**
 * #4272: страница занятия. Loader и метаданные работают на сервере; клиент читает данные
 * loader'а (`/_expo/loaders/(tabs)/games/<slug>` nginx отдаёт рендереру, #4269) только в
 * SSR-сборке. `null` — данных у сервера нет: экран читает каталог и манифест сам.
 */
function LoaderGameActivity({ slug }: { slug: string | string[] | undefined }) {
  const loaderData = useLoaderData() as GameActivityLoaderPayload | undefined
  return <GameActivityScreen slug={slug} loaderData={loaderData ?? null} />
}

export default function GameActivityRoute() {
  const { slug } = useLocalSearchParams<{ slug?: string | string[] }>()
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
