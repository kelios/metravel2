import OfflineSaveControl from '@/components/offline/OfflineSaveControl'
import { useTranslation } from '@/i18n/LocaleProvider'
import { ROAD_KIT_ID, saveRoadGames } from '@/services/offline/gameOfflineAdapter.native'
import type { GameActivity } from './gameActivity'

export default function RoadKitSave({ games }: { games: GameActivity[] }) {
  const { t } = useTranslation()
  const cards = games.filter(game => game.kind === 'quiz' || game.kind === 'deck')
  if (!cards.length) return null
  return <OfflineSaveControl type="game" sourceId={ROAD_KIT_ID} onSave={() => saveRoadGames(cards, t('offline:roadKit'))} />
}
