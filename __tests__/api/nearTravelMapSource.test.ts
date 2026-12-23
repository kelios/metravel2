import { decodeNearTravelMapSource, selectNearTravelData, MAX_NEAR_TRAVEL_MAP_POINTS } from '@/api/map/nearTravelMapSource';
import type { Travel } from '@/types/types';

const travel = (raw: Record<string, unknown> = {}) => ({ id: 17, name: 'Route', countryName: 'Polska', travel_image_thumb_url: '/cover', ...raw } as Travel);

describe('near travel map source boundary (#5225)', () => {
  it.each(['points', 'travelAddress', 'travel_address', 'travel_points', 'pointsList'])('accepts each historical array alias %s', alias => {
    expect(decodeNearTravelMapSource(travel({ [alias]: [{ latitude: '50.05', longitude: '19.9', title: 'Location', travelImageThumbUrl: '/photo', categoryName: 'Lake', urlTravel: '/travel' }] }))).toEqual({
      travelId: 17, kind: 'embedded', points: [{ id: '17-0', coord: '50.05,19.9', address: 'Location', travelImageThumbUrl: '/photo', categoryName: 'Lake', articleUrl: '/travel' }],
    });
  });
  it('preserves direct coordinate and point alias precedence without guessing missing data', () => {
    expect(decodeNearTravelMapSource(travel({ lat: 0, lng: 0 }))).toMatchObject({ kind: 'embedded', points: [{ coord: '0,0', address: 'Route', travelImageThumbUrl: '/cover', categoryName: 'Polska' }] });
    expect(decodeNearTravelMapSource(travel({ coord: '50.1,19.2', lat: 0, lng: 0 }))).toMatchObject({ points: [{ coord: '50.1,19.2' }] });
    expect(decodeNearTravelMapSource(travel({ points: [], travelAddress: [{ coord: '50,19' }], lat: 1, lng: 1 }))).toEqual({ travelId: 17, kind: 'missing', points: [] });
    expect(decodeNearTravelMapSource(travel({ points: [null, { coord: 'bad,0', lat: 0, lng: 0 }, { coordinates: [91, 0] }, { location: '0,' }, { coord: '1,2,3' }] }))).toEqual({ travelId: 17, kind: 'missing', points: [] });
    expect(decodeNearTravelMapSource(travel({ points: [{ location: '1.2,3.4', lat: 0, lng: 0 }] }))).toMatchObject({ points: [{ coord: '1.2,3.4' }] });
  });
  it('uses the existing card limit and bounds embedded point normalization without mutating raw cards', () => {
    const raw = Array.from({ length: 60 }, (_, i) => ({ coord: `50,${i / 100}`, title: `Stop ${i}` }));
    const cards = Array.from({ length: 25 }, (_, i) => travel({ id: i + 1, points: raw }));
    const selected = selectNearTravelData(cards);
    expect(selected.travels).toHaveLength(6);
    expect(selected.mapSources).toHaveLength(6);
    expect(selected.mapSources[0].points).toHaveLength(MAX_NEAR_TRAVEL_MAP_POINTS);
    expect(selected.mapSources[0].points[49]).toMatchObject({ id: '1-49', coord: '50,0.49' });
    expect(raw).toHaveLength(60);
    expect(selected.travels[0]).toBe(cards[0]);
  });
});
