import type { Travel } from '@/types/types'
import TravelQuestTeaserLine from './TravelQuestTeaserLine'

/**
 * Строка-вход в начале статьи — вариант приложения. Блока «В дорогу» в приложении пока
 * нет (#4276), поэтому здесь остаётся строка квестов города.
 */
export default function TravelInTripLine({ travel }: { travel: Travel; unavailable?: boolean }) {
  return <TravelQuestTeaserLine travel={travel} />
}
