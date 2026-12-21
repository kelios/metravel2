import React, { Suspense, useCallback, useMemo, useState } from 'react'
import type { Travel } from '@/types/types'
import { useTravelLoaderPayload } from '../travelLoaderData'
import { lazyWithRetry } from '@/utils/chunkReload'

const SelectedTravelLinks = lazyWithRetry(() => import('./TravelSelectedLinks.web'), { name: 'TravelSelectedLinks' })

// The selected links are real SSR content. An urgent update on the surrounding
// article must not force a still-hydrating Suspense boundary to show its empty
// fallback. A deferred value may still advance in a background lane before
// the network chunk hydrates; pin the initial presentation until the actual
// selected-links child commits. This latch lives only for the current article
// and never defers authoritative graph data or a withdrawal/route change.
function AvailableGraph({ travel, styles, graph }: React.ComponentProps<typeof SelectedTravelLinks>) {
  const [initial] = useState(() => ({ travel, styles }))
  const [hydrated, setHydrated] = useState(false)
  const onHydrated = useCallback(() => setHydrated(true), [])
  const presentation = useMemo(() => hydrated ? { travel, styles } : initial, [hydrated, initial, travel, styles])
  return useMemo(() => (
    <Suspense fallback={null}><SelectedTravelLinks {...presentation} graph={graph} onHydrated={onHydrated} /></Suspense>
  ), [presentation, graph, onHydrated])
}

export default function TravelLinkGraphSection({ travel, styles }: { travel: Travel; styles: any }) {
  const graph = useTravelLoaderPayload()?.linkGraph
  if (!graph || (graph.state === 'available' && graph.travel_id !== travel.id)) return null
  return (
    <section data-travel-link-graph={graph.state} aria-busy={graph.state === 'pending'}
      {...(graph.state !== 'available' ? { 'data-travel-graph-error': graph.errorCode } : {})}>
      {graph.state === 'available' ? <AvailableGraph key={travel.id} travel={travel} styles={styles} graph={graph} /> : null}
    </section>
  )
}
