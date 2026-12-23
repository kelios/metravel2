import { GUEST_MAP_DRAFT_KEY, GUEST_MAP_DRAFT_TTL_MS, OWNED_MAP_ROUTE_KEY, makeMapRouteDraft, readMapRouteDraft, writeMapRouteDraft } from '@/utils/mapRouteDraft';
import type { RoutePoint } from '@/types/route';

const newStorage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) } as Storage;
};
const points: RoutePoint[] = [
  { id: 's', coordinates: { lat: 50, lng: 19 }, address: 'Start', type: 'start', timestamp: 10 },
  { id: 'e', coordinates: { lat: 50.01, lng: 19.01 }, address: 'End', type: 'end', timestamp: 11 },
];

it('keeps guest endpoint snapshot and transport only in its independent tab for 30 minutes', () => {
  const tab = newStorage();
  const independentTab = newStorage();
  const draft = makeMapRouteDraft('guest', 'bike', points, 1000)!;
  expect(writeMapRouteDraft(tab, GUEST_MAP_DRAFT_KEY, draft)).toBe(true);
  expect(readMapRouteDraft(tab, GUEST_MAP_DRAFT_KEY, 'guest', 2000)).toEqual(draft);
  expect(readMapRouteDraft(independentTab, GUEST_MAP_DRAFT_KEY, 'guest', 2000)).toBeNull();
  expect(readMapRouteDraft(tab, GUEST_MAP_DRAFT_KEY, 'guest', 1000 + GUEST_MAP_DRAFT_TTL_MS)).toBeNull();
  expect(tab.getItem(GUEST_MAP_DRAFT_KEY)).toBeNull();
});

it('never gives a different authenticated owner or guest the existing route', () => {
  const local = newStorage();
  const draft = makeMapRouteDraft('user:104', 'foot', points, 1000)!;
  expect(writeMapRouteDraft(local, OWNED_MAP_ROUTE_KEY, draft)).toBe(true);
  expect(readMapRouteDraft(local, OWNED_MAP_ROUTE_KEY, 'user:104', 2000)).toEqual(draft);
  expect(readMapRouteDraft(local, OWNED_MAP_ROUTE_KEY, 'user:105', 2000)).toBeNull();
  expect(local.getItem(OWNED_MAP_ROUTE_KEY)).toBeNull();
});

it('rejects invalid coordinates, malformed storage and an unconfirmed guest with fewer than two endpoints', () => {
  const tab = newStorage();
  expect(makeMapRouteDraft('guest', 'car', [points[0]])).toBeNull();
  expect(makeMapRouteDraft('guest', 'car', [points[0], { ...points[1], coordinates: { lat: 500, lng: 19 } }])).toBeNull();
  tab.setItem(GUEST_MAP_DRAFT_KEY, '{bad-json');
  expect(readMapRouteDraft(tab, GUEST_MAP_DRAFT_KEY, 'guest')).toBeNull();
  expect(tab.getItem(GUEST_MAP_DRAFT_KEY)).toBeNull();
  expect(writeMapRouteDraft(undefined, GUEST_MAP_DRAFT_KEY, makeMapRouteDraft('guest', 'car', points)!)).toBe(false);
});

it('restores a validated bike choice only within the actual saved owner/tab draft', () => {
  const local = newStorage()
  const draft = makeMapRouteDraft('user:104', 'bike', points, 1000, 'road')!
  expect(draft.bikeType).toBe('road')
  expect(writeMapRouteDraft(local, OWNED_MAP_ROUTE_KEY, draft)).toBe(true)
  expect(readMapRouteDraft(local, OWNED_MAP_ROUTE_KEY, 'user:104', 2000)).toEqual(draft)
  expect(readMapRouteDraft(local, OWNED_MAP_ROUTE_KEY, 'user:105', 2000)).toBeNull()
  expect(makeMapRouteDraft('guest','bike',points,1000,'gravel' as never)).toBeNull()
})
