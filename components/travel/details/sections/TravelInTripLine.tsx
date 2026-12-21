import type { Travel } from '@/types/types'
import TravelQuestTeaserLine from './TravelQuestTeaserLine'

/**
 * В приложении квесты города остаются над текстом. Сохранённые игры идут под текстом.
 */
export default function TravelInTripLine({ travel }: { travel: Travel; unavailable?: boolean }) {
  return <TravelQuestTeaserLine travel={travel} />
}
