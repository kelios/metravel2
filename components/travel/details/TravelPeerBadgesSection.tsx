import React, { memo, useMemo } from 'react'
import { View } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useAuth } from '@/context/AuthContext'
import { useTravelPeerBadges } from '@/hooks/useAchievementsApi'
import PeerBadgeGiveButton from '@/components/achievements/PeerBadgeGiveButton'
import PeerBadgeReceivedRow from '@/components/achievements/PeerBadgeReceivedRow'
import type { PeerBadgeReceived } from '@/api/achievements'
import DesktopGuestPeerBadgeFlow from './DesktopGuestPeerBadgeFlow'
import type { Travel } from '@/types/types'

import { useTravelDetailsStyles } from './TravelDetailsStyles'
import { translate as i18nT } from '@/i18n'
import { resolveTravelAuthorId } from '@/utils/travelAuthorProfile'


const EMPTY_RECEIVED: PeerBadgeReceived[] = []
const ROW_SPACING = { marginTop: DESIGN_TOKENS.spacing.md } as const

const TravelPeerBadgesSection: React.FC<{ travel: Travel; stageGuestDesktopGrowth?: boolean }> = memo(
  function TravelPeerBadgesSection({ travel, stageGuestDesktopGrowth }) {
    const styles = useTravelDetailsStyles()
    const { userId: currentUserId, isAuthenticated, authReady } = useAuth()

    const travelId = travel?.id
    const peerBadges = useTravelPeerBadges(travelId)
    const received = peerBadges.data ?? EMPTY_RECEIVED

    const isOwnTravel = useMemo(() => {
      const ownerId = resolveTravelAuthorId(travel)
      if (currentUserId == null || ownerId == null) return false
      return String(Number(currentUserId)) === String(Number(ownerId))
    }, [currentUserId, travel])

    const canGive = isAuthenticated && !isOwnTravel

    if (travelId == null) return null
    const renderReceived = (items: PeerBadgeReceived[]) => {
      if (items.length === 0 && !canGive) return null
      return (
        <View
          testID="travel-details-peer-badges"
          role="region"
          accessibilityLabel={i18nT('travel:components.travel.details.TravelPeerBadgesSection.nagrady_ot_soobschestva_8ec3eeb7')}
          style={[styles.sectionContainer, styles.contentStable]}
        >
          <PeerBadgeReceivedRow items={items} title={i18nT('travel:components.travel.details.TravelPeerBadgesSection.nagrady_ot_soobschestva_8ec3eeb7')} />
          {canGive && (
            <PeerBadgeGiveButton
              target="travel"
              travelId={travelId}
              received={items}
              label={i18nT('travel:components.travel.details.TravelPeerBadgesSection.nagradit_statyu_3b604dba')}
              pickerTitle={i18nT('travel:components.travel.details.TravelPeerBadgesSection.nagradit_statyu_3b604dba')}
              style={items.length > 0 ? ROW_SPACING : undefined}
            />
          )}
        </View>
      )
    }
    // Guest-only public data. A change of travel or auth unmounts the staged
    // subtree, so a pending frame cannot publish another visit's result.
    if (stageGuestDesktopGrowth && authReady && !isAuthenticated) {
      return <DesktopGuestPeerBadgeFlow key={travelId} received={received}>{renderReceived}</DesktopGuestPeerBadgeFlow>
    }
    return renderReceived(received)
  }
)

export default TravelPeerBadgesSection
