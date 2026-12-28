import type { RouteWrite } from './plannedTripRouteWrite';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import type {
  CommunityTripsFilters, CreateTripInput, DecideSuggestionInput, InviteInput, PlannedTrip,
  RouteTemplate, RsvpInput, SubmitReportInput, SuggestPointInput, SuggestionStatus,
  TripRouteElevation, TripSuggestion, UpdateTripBikeTypeInput,
  UpdateTripInput, UpdateTripTransportInput,
} from '@/api/plannedTripsTypes';

/** The same planning operation contract for the remote transport and isolated dev fixture repository. */
export interface PlannedTripRepository {
  fetchMyPlannedTrips(): Promise<PlannedTrip[]>;
  fetchPlannedTrip(tripId: number | string): Promise<PlannedTrip>;
  fetchCommunityTrips(filters?: CommunityTripsFilters): Promise<PlannedTrip[]>;
  fetchTripRouteElevation(tripId: number | string): Promise<TripRouteElevation>;
  refreshTripRouteElevation(tripId: number | string): Promise<TripRouteElevation>;
  fetchRouteTemplates(): Promise<RouteTemplate[]>;
  fetchTripSuggestions(tripId: number | string): Promise<TripSuggestion[]>;
  createTrip(input: CreateTripInput): Promise<PlannedTrip>;
  updatePlannedTrip(input: UpdateTripInput): Promise<PlannedTrip>;
  updatePlannedTripTransport(input: UpdateTripTransportInput): Promise<PlannedTrip>;
  updatePlannedTripBikeType(input: UpdateTripBikeTypeInput): Promise<PlannedTrip>;
  deletePlannedTrip(tripId: number | string): Promise<{ id: number }>;
  updateTripRoute(input: RouteWrite): Promise<PlannedTrip>;
  setRsvp(input: RsvpInput): Promise<PlannedTrip>;
  inviteParticipants(input: InviteInput, scope: SettingsOwnerScope): Promise<{ invited: number }>;
  suggestPoint(input: SuggestPointInput): Promise<TripSuggestion>;
  decideSuggestion(input: DecideSuggestionInput): Promise<{ id: number; status: SuggestionStatus }>;
  submitTripReport(input: SubmitReportInput): Promise<PlannedTrip>;
}

export interface DevPlannedTripRepository extends PlannedTripRepository {
  /** Legacy missing-endpoint fallback updated only myRsvp, unlike explicit dev RSVP. */
  setRsvpFallback(input: RsvpInput): Promise<PlannedTrip>;
}
