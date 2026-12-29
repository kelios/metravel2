import { useLocalSearchParams } from 'expo-router'

import { buildTravelPath } from '@/utils/routePaths'

/**
 * Путь самой статьи — из параметра её экрана, а не из `usePathname()` (#3467).
 *
 * `usePathname()` — глобальный адрес. Если читатель ушёл из статьи раньше, чем её
 * границы гидратированы, они догидратируются уже под чужим адресом, и разметка,
 * зависящая от сравнения с ним, расходится с серверной: React #418.
 */
export function useTravelOwnPath(): string {
  const { param } = useLocalSearchParams<{ param?: string | string[] }>()
  const slug = Array.isArray(param) ? param[0] : param
  return (slug && buildTravelPath(slug)) || ''
}
