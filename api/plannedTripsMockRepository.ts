import { ApiError } from '@/api/client';
import type { DevPlannedTripRepository } from '@/api/plannedTripRepository';
import { MOCK_PLANNED_TRIPS, MOCK_ROUTE_TEMPLATES, MOCK_TRIP_SUGGESTIONS, cloneTrip, cloneMockPoint } from '@/api/plannedTripsMock';
import type { CommunityTripsFilters, CreateTripInput, PlannedTrip, SuggestionStatus, TripRouteElevation, TripSuggestion } from '@/api/plannedTripsTypes';
import { translate as i18nT } from '@/i18n';

// Геометрия, сводка и routingState описывают один конкретный расчёт. После
// правки точек/транспорта/велопрофиля мок не умеет перестроить его и обязан
// сбросить все три поля вместе, иначе UI показывает старую дорогу как новую.
const clearMockRouteCalculation = (trip: PlannedTrip): void => {
  trip.routeGeometry = null;
  trip.routeSummary = null;
  trip.routingState = null;
};

const matchesCommunity = (
  trip: PlannedTrip,
  filters?: CommunityTripsFilters,
): boolean => {
  if (!trip.publishedToCommunity) return false;
  if (!filters) return true;
  if (filters.transport && trip.transport !== filters.transport) return false;
  if (filters.region && trip.region !== filters.region) return false;
  const dist = trip.routeSummary?.distanceKm ?? 0;
  if (filters.minDistanceKm != null && dist < filters.minDistanceKm) return false;
  if (filters.maxDistanceKm != null && dist > filters.maxDistanceKm) return false;
  return true;
};

// Высоты не мокаются: выдуманный профиль неотличим от настоящего, поэтому в
// mock-режиме и на маршруте без ORS-полилинии график просто не показывается.
const unavailableRouteElevation = (): TripRouteElevation => ({
  status: 'unavailable',
  provider: 'unknown',
  ascentM: null,
  descentM: null,
  preview: null,
  geometry: null,
  calculatedAt: null,
});

const cloneSuggestion = (value: TripSuggestion): TripSuggestion =>
  ({ ...value, author: { ...value.author }, point: cloneMockPoint(value.point) });

/** Only instantiated by the explicit dev/test switch or an allowed dev endpoint fallback. */
export function createDevPlannedTripRepository(): DevPlannedTripRepository {
  if (!__DEV__ && process.env.NODE_ENV !== 'test') throw new Error('Dev trip repository is not available');
  const mockStore = MOCK_PLANNED_TRIPS.map(cloneTrip);
  const mockSuggestions = MOCK_TRIP_SUGGESTIONS.map(cloneSuggestion);
  let mockIdSeq = 9000;
  const findMock = (tripId: number | string): PlannedTrip => {
    const trip = mockStore.find(value => String(value.id) === String(tripId));
    if (!trip) throw new ApiError(404, 'Trip not found');
    return trip;
  };
  const buildMockTrip = (input: CreateTripInput): PlannedTrip => {
    mockIdSeq += 1;
    return {
      id: mockIdSeq,
      slug: String(mockIdSeq),
      title: input.title,
      description: input.description,
      startDate: input.startDate,
      endDate: input.endDate?.trim() || null,
      startTime: input.startTime,
      transport: input.transport,
      bikeType: 'regular',
      visibility: input.visibility,
      seatsTotal: input.seatsTotal,
      startPoint: input.startPoint,
      status: 'planning',
      organizer: { id: 0, name: i18nT('errorsStatic:api.plannedTrips.currentUser'), avatarUrl: null },
      route: input.startPoint ? [input.startPoint] : [],
      routeGeometry: null,
      routeSummary: null,
      routingState: null,
      participants: [
        { id: 0, name: i18nT('errorsStatic:api.plannedTrips.currentUser'), avatarUrl: null, rsvp: 'going', role: 'organizer' },
      ],
      coverUrl: null,
      region: input.startPoint?.name ?? '',
      publishedToCommunity: false,
      report: null,
      isOwner: true,
      myRsvp: 'going',
      createdAt: new Date().toISOString(),
    };
  };

  return {
    async fetchMyPlannedTrips() { return mockStore.map(cloneTrip); },
    async fetchPlannedTrip(tripId) { return cloneTrip(findMock(tripId)); },
    async fetchCommunityTrips(filters) { return mockStore.filter(t => matchesCommunity(t, filters)).map(cloneTrip); },
    async fetchTripRouteElevation() { return unavailableRouteElevation(); },
    async refreshTripRouteElevation() { return unavailableRouteElevation(); },
    async fetchRouteTemplates() {
      return MOCK_ROUTE_TEMPLATES.map(template => ({ ...template, points: template.points.map(cloneMockPoint) }));
    },
    async fetchTripSuggestions(tripId) {
      return mockSuggestions.filter(s => String(s.tripId) === String(tripId)).map(cloneSuggestion);
    },
    async createTrip(input) {
      const trip = cloneTrip(buildMockTrip(input));
      mockStore.unshift(trip);
      return cloneTrip(trip);
    },
    async updatePlannedTrip(input) {
      const trip = findMock(input.tripId);
      const transportChanged = trip.transport !== input.transport;
      trip.title = input.title;
      trip.description = input.description;
      trip.startDate = input.startDate;
      trip.endDate = input.endDate?.trim() || null;
      trip.startTime = input.startTime;
      trip.transport = input.transport;
      trip.visibility = input.visibility;
      trip.seatsTotal = input.seatsTotal;
      trip.coverUrl = input.coverUrl;
      if (transportChanged) clearMockRouteCalculation(trip);
      return cloneTrip(trip);
    },
    async updatePlannedTripTransport(input) {
      const trip = findMock(input.tripId);
      const changed = trip.transport !== input.transport;
      trip.transport = input.transport;
      if (changed) clearMockRouteCalculation(trip);
      return cloneTrip(trip);
    },
    async updatePlannedTripBikeType(input) {
      const trip = findMock(input.tripId);
      const changed = trip.bikeType !== input.bikeType;
      trip.bikeType = input.bikeType;
      if (changed) clearMockRouteCalculation(trip);
      return cloneTrip(trip);
    },
    async deletePlannedTrip(tripId) {
      const index = mockStore.findIndex(trip => String(trip.id) === String(tripId));
      if (index < 0) throw new ApiError(404, 'Trip not found');
      const [removed] = mockStore.splice(index, 1);
      for (let i = mockSuggestions.length - 1; i >= 0; i--) {
        if (String(mockSuggestions[i].tripId) === String(tripId)) mockSuggestions.splice(i, 1);
      }
      return { id: removed.id };
    },
    async updateTripRoute(input) {
      const trip = findMock(input.tripId);
      trip.route = input.route.map(cloneMockPoint);
      clearMockRouteCalculation(trip);
      return cloneTrip(trip);
    },
    async setRsvp(input) {
      const trip = findMock(input.tripId);
      trip.myRsvp = input.rsvp;
      const me = trip.participants.find(p => p.id === 0);
      if (me) me.rsvp = input.rsvp;
      else trip.participants.push({ id: 0, name: i18nT('errorsStatic:api.plannedTrips.currentUser'), avatarUrl: null, rsvp: input.rsvp, role: 'participant' });
      return cloneTrip(trip);
    },
    async setRsvpFallback(input) {
      const trip = findMock(input.tripId);
      trip.myRsvp = input.rsvp;
      return cloneTrip(trip);
    },
    async inviteParticipants(input) { return { invited: input.userIds.length }; },
    async suggestPoint(input) {
      mockIdSeq += 1;
      const suggestion: TripSuggestion = {
        id: mockIdSeq, tripId: input.tripId,
        author: { id: 0, name: i18nT('errorsStatic:api.plannedTrips.currentUser'), avatarUrl: null },
        point: cloneMockPoint({ id: `s-${mockIdSeq}`, ...input.point }),
        status: 'pending', createdAt: new Date().toISOString(),
      };
      mockSuggestions.unshift(suggestion);
      return cloneSuggestion(suggestion);
    },
    async decideSuggestion(input) {
      const status: SuggestionStatus = input.decision === 'approve' ? 'approved' : 'rejected';
      const suggestion = mockSuggestions.find(value => value.id === input.suggestionId);
      if (suggestion) suggestion.status = status;
      return { id: input.suggestionId, status };
    },
    async submitTripReport(input) {
      const trip = findMock(input.tripId);
      trip.status = 'completed';
      trip.publishedToCommunity = input.publishToCommunity;
      trip.report = {
        summary: input.summary, photoUrls: [...input.photoUrls], gpxUrl: input.gpxUrl,
        visitedPlaceIds: [...input.visitedPlaceIds], published: input.publishToCommunity,
        publishedAt: input.publishToCommunity ? new Date().toISOString() : null,
      };
      return cloneTrip(trip);
    },
  };
}
