import React, { Suspense, useDeferredValue, useMemo } from 'react'
import type { Travel } from '@/types/types'
import { useTravelLoaderPayload } from '../travelLoaderData'
import { lazyWithRetry } from '@/utils/chunkReload'

const SelectedTravelLinks = lazyWithRetry(() => import('./TravelSelectedLinks.web'), { name: 'TravelSelectedLinks' })

// The selected links are real SSR content. An urgent update on the surrounding
// article must not force a still-hydrating Suspense boundary to show its empty
// fallback. Only defer presentation props inside the same public graph owner;
// graph data itself stays authoritative and updates immediately.
function AvailableGraph({ travel, styles, graph }: React.ComponentProps<typeof SelectedTravelLinks>) {
  const props = useMemo(() => ({ travel, styles }), [travel, styles])
  const deferred = useDeferredValue(props)
  return useMemo(() => (
    <Suspense fallback={null}><SelectedTravelLinks {...deferred} graph={graph} /></Suspense>
  ), [deferred, graph])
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
