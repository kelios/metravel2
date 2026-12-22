import React from 'react'
import type { PlannedTrip } from '@/api/plannedTrips'
import TripChatPanel from '@/components/trips/chat/TripChatPanel'
import TripInvitePanel from '@/components/trips/planning/TripInvitePanel'
import TripParticipantsList from '@/components/trips/planning/TripParticipantsList'
import TripRsvpControl from '@/components/trips/planning/TripRsvpControl'
import TripSuggestPointForm from '@/components/trips/planning/TripSuggestPointForm'
import TripSuggestionsPanel from '@/components/trips/planning/TripSuggestionsPanel'
import TripTelegramGroupCard from '@/components/trips/communication/TripTelegramGroupCard'

// All seven sections mount together. Keep one lazy entry for the whole tab.
export default function TripPlanPeoplePanel({ trip }: { trip: PlannedTrip }) {
  return (
    <>
      <TripParticipantsList trip={trip} />
      <TripRsvpControl trip={trip} />
      <TripInvitePanel trip={trip} />
      <TripSuggestPointForm trip={trip} />
      <TripSuggestionsPanel trip={trip} />
      <TripTelegramGroupCard tripId={trip.id} isOwner={trip.isOwner} />
      <TripChatPanel tripId={trip.id} participants={trip.participants} />
    </>
  )
}
