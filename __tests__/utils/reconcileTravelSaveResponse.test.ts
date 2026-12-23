import { reconcileTravelSaveResponse } from '@/utils/reconcileTravelSaveResponse';
import { getEmptyFormData } from '@/utils/travelFormUtils';
import type { MarkerData, TravelFormData } from '@/types/types';

const a: MarkerData = { id: 101, lat: 53.9, lng: 27.56, country: 19, address: 'A', categories: [1], image: null };
const b: MarkerData = { ...a, id: 102, lat: 53.91, address: 'B' };
const base = (): TravelFormData => ({
  ...getEmptyFormData('42'), id: '42', name: 'Before', description: '<p>Before</p>',
  publication_status: 'draft', coordsMeTravel: [a, b],
  gallery: [{ id: 5, url: 'https://example.test/one.jpg', caption: 'Before' }],
});

it('preserves simultaneous edits and deletes while applying server-owned canonical data and keeping dispatch baseline', () => {
  const dispatched = base();
  const live = { ...dispatched, name: 'Edited', description: '<p>Edited</p>', coordsMeTravel: [b],
    gallery: [{ id: 5, url: 'https://example.test/one.jpg', caption: 'Edited' }] };
  const server: TravelFormData = { ...dispatched, slug: 'canonical', publication_status: 'pending_review' };
  const inputs = JSON.stringify([dispatched, live, server]);
  const result = reconcileTravelSaveResponse(dispatched, live, server, { preserveEditingState: true });
  expect(result.finalData).toMatchObject({ name: 'Edited', description: '<p>Edited</p>', slug: 'canonical',
    publication_status: 'pending_review', coordsMeTravel: [b],
    gallery: [{ id: 5, caption: 'Edited' }] });
  expect(result.persistedBaselineData).toMatchObject({ name: 'Before', publication_status: 'pending_review' });
  expect(result.markersFromResponse).toEqual([a, b]);
  expect(result.shouldSkipFormReset).toBe(false);
  expect(JSON.stringify([dispatched, live, server])).toBe(inputs);
});

it('enriches only dispatched local marker ids and never grafts a removed id onto a new marker', () => {
  const pending = { ...a, id: null, image: 'blob:http://localhost/pending' };
  const dispatched = { ...base(), coordsMeTravel: [pending, b] };
  const added = { ...a, id: null, address: 'Added', image: 'blob:http://localhost/added' };
  const live = { ...dispatched, coordsMeTravel: [added, pending] };
  const server = { ...dispatched, coordsMeTravel: [{ ...pending, id: 201, image: null }, b] };
  const result = reconcileTravelSaveResponse(dispatched, live, server);
  expect(result.effectiveMarkers).toEqual([added, { ...pending, id: 201 }]);
  expect(server.coordsMeTravel).toEqual([{ ...pending, id: 201, image: null }, b]);
});

it('retains explicit cover deletion despite a stale server cover', () => {
  const dispatched = { ...base(), travel_image_thumb_url: 'https://example.test/cover.jpg' };
  const live = { ...dispatched, travel_image_thumb_url: null };
  expect(reconcileTravelSaveResponse(dispatched, live, dispatched).finalData.travel_image_thumb_url).toBeNull();
});
