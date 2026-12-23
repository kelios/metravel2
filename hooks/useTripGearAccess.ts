import { useLayoutEffect, useState } from 'react'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import type { PlannedTrip } from '@/api/plannedTrips'
import type { TripGearScope } from '@/api/plannedTripsGear'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'

// Only currently mounted verified views participate. Gear is not in the
// persisted-query allowlist, and every committed view receives a fresh key.
type DenialGroup = { denied: boolean; members: Map<string, () => void> }
const groups = new Map<string, DenialGroup>()
let nextActivation = 0

export function useTripGearAccess(trip: PlannedTrip) {
  const owner = useQueryOwner()
  const organizer = Boolean(owner) && trip.isOwner && String(trip.organizer?.id) === owner
  const participant = Boolean(owner) && !trip.isOwner && trip.myRsvp === 'going'
    && Boolean(trip.participants?.some(row => String(row.id) === owner && row.rsvp === 'going'))
  const lease = useCommittedSettingsOwnerScope(organizer || participant ? owner : null, JSON.stringify(['trip-gear', trip.id, organizer ? 'organizer' : participant ? 'participant' : 'denied']))
  const [committed, setCommitted] = useState<{ lease: typeof lease; scope: TripGearScope } | null>(null)
  useLayoutEffect(() => {
    const active = lease.getScope()
    if (!active) { setCommitted(null); return }
    const groupKey = JSON.stringify([active.owner, trip.id, getCatalogMatchScopeKey()])
    const group = groups.get(groupKey) ?? { denied: false, members: new Map<string, () => void>() }
    groups.set(groupKey, group)
    const cacheKey = JSON.stringify([lease.key, ++nextActivation])
    let live = true
    const isCurrent = () => live && !group.denied && active.isCurrent()
    const scope: TripGearScope = { ...active, cacheKey, isCurrent,
      beforeFetch: () => {
        if (!isCurrent()) throw Object.assign(new Error('Gear access changed'), { name: 'AbortError' })
        active.beforeFetch()
      },
      retireAccess: () => {
        if (!isCurrent()) return
        // Invalidate every existing sibling synchronously before notifying React.
        group.denied = true
        for (const notify of group.members.values()) notify()
      },
      siblingCacheKeys: () => isCurrent() ? [...group.members.keys()].filter(key => key !== cacheKey) : [],
    }
    group.members.set(cacheKey, () => setCommitted(null))
    setCommitted(group.denied ? null : { lease, scope })
    return () => {
      live = false
      group.members.delete(cacheKey)
      if (!group.members.size && groups.get(groupKey) === group) groups.delete(groupKey)
    }
  }, [lease, trip.id])
  const scope = committed?.lease === lease && committed.scope.isCurrent() ? committed.scope : null
  return { owner, scope, canWrite: organizer && Boolean(scope), canRead: Boolean(scope) }
}
