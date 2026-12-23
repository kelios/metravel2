delete process.env.EXPO_PUBLIC_TRIPS_MOCK;

import { createDevPlannedTripRepository } from '@/api/plannedTripsMockRepository';
import type { CreateTripInput } from '@/api/plannedTripsTypes';
import { apiClient, ApiError } from '@/api/client';
import { fetchMyPlannedTrips, fetchTripRouteElevation, inviteParticipants } from '@/api/plannedTripsRequests';

jest.mock('@/api/client', () => ({
  apiClient: { request: jest.fn(), get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) { super(message); this.status=status; }
  },
}));
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { getState: () => ({ userId: null, isAuthenticated: false }) },
}));

const input: CreateTripInput = {
  title: 'Synthetic route', description: '', startDate: '2026-07-28', startTime: '09:00',
  endDate: null, transport: 'bike', visibility: 'private', seatsTotal: 2,
  startPoint: { id: 'a', name: 'Point', type: 'place', coordinates: [20, 50], placeId: null, description: null },
};

describe('isolated planned trips mock repository', () => {
  it('creates/edits/deletes independently with honest route/elevation reset', async () => {
    const a = createDevPlannedTripRepository();
    const b = createDevPlannedTripRepository();
    const created = await a.createTrip(input);
    expect(created).toMatchObject({ title: input.title, endDate: null, visibility: 'private', routeGeometry: null });
    await expect(b.fetchPlannedTrip(created.id)).rejects.toMatchObject({ status: 404 });
    const independent = await b.createTrip({ ...input, title: 'Another route' });
    expect(independent.id).toBe(created.id);
    created.route[0].coordinates![0] = 100;
    expect((await a.fetchPlannedTrip(created.id)).route[0].coordinates).toEqual([20, 50]);
    expect((await b.fetchPlannedTrip(independent.id)).title).toBe('Another route');
    const changed = await a.updatePlannedTrip({ ...input, tripId: created.id, endDate: '2026-07-29', coverUrl: null, title: 'Edited' });
    expect(changed).toMatchObject({ title: 'Edited', endDate: '2026-07-29' });
    expect(await a.refreshTripRouteElevation(created.id)).toMatchObject({ status: 'unavailable', preview: null, geometry: null });
    await a.deletePlannedTrip(created.id);
    await expect(a.fetchPlannedTrip(created.id)).rejects.toMatchObject({ status: 404 });
    expect((await b.fetchPlannedTrip(independent.id)).title).toBe('Another route');
  });

  it('clones built-in coordinates and suggestion state rather than sharing objects', async () => {
    const a = createDevPlannedTripRepository();
    const b = createDevPlannedTripRepository();
    const route = (await a.fetchRouteTemplates())[0];
    route.points[0].coordinates![0] = 0;
    expect((await b.fetchRouteTemplates())[0].points[0].coordinates![0]).not.toBe(0);
    const suggestion = (await a.fetchTripSuggestions(8001))[0];
    await a.decideSuggestion({ tripId: 8001, suggestionId: suggestion.id, decision: 'approve' });
    expect((await b.fetchTripSuggestions(8001))[0].status).toBe('pending');
  });
});

describe('production-path errors are never hidden by mock repository', () => {
  const originalDev = __DEV__;
  afterEach(() => { (global as { __DEV__: boolean }).__DEV__ = originalDev; });
  it.each([0, 404, 501])('propagates even historically mockable HTTP %s when not development', async status => {
    (global as { __DEV__: boolean }).__DEV__ = false;
    const failure = new ApiError(status, 'failure');
    (apiClient.get as jest.Mock).mockRejectedValueOnce(failure);
    await expect(fetchMyPlannedTrips()).rejects.toBe(failure);
    (apiClient.get as jest.Mock).mockRejectedValueOnce(failure);
    await expect(fetchTripRouteElevation(1)).rejects.toBe(failure);
    (apiClient.request as jest.Mock).mockRejectedValueOnce(failure);
    await expect(inviteParticipants({ tripId: 1, userIds: [2] }, {owner:'1',beforeFetch:()=>{},isCurrent:()=>true})).rejects.toBe(failure);
  });
});
