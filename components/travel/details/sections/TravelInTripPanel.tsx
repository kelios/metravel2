import { StyleSheet, View } from 'react-native'

import ActivitySlotSection from '@/components/games/slot/ActivitySlotSection'
import { articleSlotSource } from '@/components/games/slot/articleSlotSource'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useOfflineGames } from '@/services/offline/useOfflineGames'
import type { Travel } from '@/types/types'

/** В приложениях игры берём из пакета этой статьи, в том числе сразу после сохранения. */
export default function TravelInTripPanel({ travel, onUnavailable }: { travel: Travel; onUnavailable: () => void; onHydrated?: () => void }) {
  const { t } = useTranslation()
  const { activities, offline, pending, hidden } = useOfflineGames(travel.id)
  const source = articleSlotSource(travel)
  if (!source || pending || hidden) return null
  if (!activities.length) {
    return offline ? (
      <View style={styles.unavailable}>
        <Heading level={3}>{t('gamesStatic:slotTitle')}</Heading>
        <Body>{t('offline:gamesNeedNetwork')}</Body>
      </View>
    ) : null
  }
  return (
    <ActivitySlotSection
      context={{ kind: 'travel', source, points: travel.travelAddress, savedActivities: activities }}
      onUnavailable={onUnavailable}
    />
  )
}

const styles = StyleSheet.create({
  unavailable: { opacity: 0.6, gap: DESIGN_TOKENS.spacing.xs, marginVertical: DESIGN_TOKENS.spacing.md },
})
