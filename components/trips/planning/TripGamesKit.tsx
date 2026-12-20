// components/trips/planning/TripGamesKit.tsx
// «Набор в дорогу» (#4282) в приложении не показывается: раздела игр в приложениях ещё нет
// (#4276), страница `/games/<slug>` там — заглушка, и ссылки набора вели бы в пустоту.
// Web-версия — `TripGamesKit.web.tsx`.
import type { PlannedTrip } from '@/api/plannedTrips'

export default function TripGamesKit(_props: { trip: PlannedTrip }): null {
  return null
}
