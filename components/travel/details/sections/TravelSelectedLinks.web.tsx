import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import { Link, type Href } from 'expo-router'
import type { Travel } from '@/types/types'
import type { TravelLinkGraph } from '@/utils/travelLinkGraph'
import { adaptMeta } from '@/utils/questAdapters'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { trackRelatedLinksClicked, trackRelatedLinksImpression } from '@/utils/growthFunnelAnalytics'
import { rememberRelatedTravelDeparture, restoreRelatedTravelReturn } from '../relatedTravelReturn'
import { QuestForCityMatches } from './QuestForCityMatches'
import { QUEST_TILE_MEDIA_SIZE, QUEST_TILE_MEDIA_SIZE_COMPACT } from '@/components/quests/questCoverTileGeometry'

const RESPONSIVE_CARDS_CSS = `
[data-travel-link-graph] [data-quest-card-media]{width:${QUEST_TILE_MEDIA_SIZE}px!important;height:${QUEST_TILE_MEDIA_SIZE}px!important}
@media(max-width:767.98px){[data-travel-link-graph] [data-quest-card-arrow]{display:none!important}}
@media(max-width:479.98px){[data-travel-link-graph] [data-quest-card-media]{width:${QUEST_TILE_MEDIA_SIZE_COMPACT}px!important;height:${QUEST_TILE_MEDIA_SIZE_COMPACT}px!important}}
`

export default function TravelSelectedLinks({ travel, styles, graph, onHydrated }: { travel: Travel; styles: any; graph: TravelLinkGraph; onHydrated?: () => void }) {
  // The actual lazy child's committed effect, rather than a resolved import or
  // parent update, releases the owner's first-document presentation snapshot.
  useEffect(() => { onHydrated?.() }, [onHydrated])
  const matches = useMemo(() => graph.quests.map((match) => ({
    quest: adaptMeta(match.quest), distanceKm: match.distance_km ?? Number.POSITIVE_INFINITY,
  })), [graph.quests])
  const { t } = useTranslation()
  const heading = t('travel:articleNext.otherRoutes')
  const relatedCount = graph.related.length
  // #3505: показ и клик списка — без них нельзя отличить «блок не видят» от «не интересен».
  const { ref: impressionRef } = useTrackedImpression(
    `related_links:${String(travel.id)}`,
    useCallback(() => trackRelatedLinksImpression({ travelId: travel.id, items: relatedCount }), [relatedCount, travel.id]),
  )
  const navRef = useRef<HTMLElement | null>(null)
  const setNavRef = useCallback((node: HTMLElement | null) => {
    navRef.current = node
    impressionRef(node)
  }, [impressionRef])
  useEffect(() => {
    const nav = navRef.current
    return nav ? restoreRelatedTravelReturn(nav) : undefined
  }, [travel.id, relatedCount])
  return <>
    <style>{RESPONSIVE_CARDS_CSS}</style>
    <QuestForCityMatches travel={travel} styles={styles} matches={matches} responsiveWeb />
    {graph.related.length ? <nav ref={setNavRef} onClickCapture={(event) => rememberRelatedTravelDeparture(event.nativeEvent)} aria-label={heading} data-travel-related-links style={{ margin: '24px 0', color: 'var(--color-text)' }}>
      <h2 style={{ fontSize: 22, lineHeight: 1.3 }}>{heading}</h2>
      <ul style={{ paddingInlineStart: 22, lineHeight: 1.65 }}>
        {graph.related.map((link, index) => <li key={link.path}><Link href={link.path as Href} style={{ color: 'var(--color-primaryText)' }}
          onPress={() => trackRelatedLinksClicked({ travelId: travel.id, position: index + 1, targetPath: link.path })}>{link.name}</Link></li>)}
      </ul>
    </nav> : null}
  </>
}
