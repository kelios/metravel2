import { mergeMapUrlPoint } from '@/components/map-core/mergeMapUrlPoint';
import type { Point } from '@/components/map-core/types';
import { getMapLinkPopupKey } from '@/utils/mapPopupIdentity';
import { groupMapPlaces } from '@/api/mapPlaces';

const target: Point = { id: 'url-49.261877,19.930121', coord: '49.261877,19.930121', address: 'Тропа над Реглями, Закопане' };

describe('explicit map URL point', () => {
  it('does not substitute the contextual source point for the precise physical target', () => {
    const context = { id: 14967, coord: '49.259,19.932', address: 'Context photo location', urlTravel: '/travels/context' };
    const points = mergeMapUrlPoint([context], target);
    expect(points).toEqual([context, target]);
    expect(points[1]).not.toHaveProperty('placeId');
    expect(points[1].id).not.toBe(14967);
    expect(points[1]).not.toHaveProperty('urlTravel');
  });

  it('uses one pin for a published point already represented by the server, retaining its source actions', () => {
    const existing = { id: 14117, placeId: 87, coord: '49.250260,19.934727', address: 'Giewont', sourceCount: 2,
      urlTravel: '/travels/giewont', travelImageThumbUrl: 'https://example.test/giewont.webp' };
    const published = { id: '14117', coord: '49.2502602,19.9347267', address: 'Гевонт (крест на вершине)',
      urlPopupKey: getMapLinkPopupKey('14117') };
    expect(mergeMapUrlPoint([existing], published)).toEqual([{ ...existing, coord: published.coord,
      address: published.address, urlPopupKey: published.urlPopupKey }]);
  });

  it('does not merge by an accidental identical id at a different coordinate', () => {
    const existing = { id: target.id, coord: '50.0,20.0', address: 'Another place' };
    expect(mergeMapUrlPoint([existing], target)).toEqual([existing, target]);
  });

  it('retains the localized catalog category for the same point even when its address is already equal', () => {
    const fetched = {
      id: 15661, coord: '50.72423,15.94816', address: 'Плотина Букувка', categoryName: 'Дамба',
      travelId: 643, urlTravel: '/travels/bukowka',
    };
    const urlPoint = { ...fetched, id: '15661', categoryName: 'Zapora', urlCategoryName: 'Zapora' };

    expect(mergeMapUrlPoint([fetched], urlPoint)).toEqual([{ ...fetched, categoryName: 'Zapora' }]);
  });

  it('prefers the exact source to a colocated point and keeps unrelated category labels', () => {
    const fetched = { id: 15661, coord: '50.7242300,15.9481600', address: 'Плотина Букувка', categoryName: 'Дамба' };
    const neighbor = { ...fetched, id: 79, categoryName: 'Река' };
    const urlPopupKey = getMapLinkPopupKey('15661');
    const urlPoint = { ...fetched, id: '15661', coord: '50.72423,15.94816', categoryName: 'Zapora',
      urlCategoryName: 'Zapora', urlPopupKey, urlTravel: '/travels/bukowka' };

    const exact = { ...fetched, coord: urlPoint.coord, categoryName: 'Zapora', urlPopupKey };
    expect(mergeMapUrlPoint([neighbor, fetched], urlPoint)).toEqual([neighbor, exact]);
    expect(mergeMapUrlPoint([fetched, neighbor], urlPoint)).toEqual([exact, neighbor]);
    expect(mergeMapUrlPoint([neighbor], urlPoint)).toEqual([neighbor, urlPoint]);
  });

  it('lets the exact linked article represent a grouped physical place', () => {
    const coord = '53.97937,26.976397';
    const first = { id: 124, placeId: 'isc', coord, address: 'Маршруты выходного дня', urlTravel: '/travels/weekend' };
    const linked = { id: 356, placeId: 'isc', coord, address: 'Туристическая Поляна', urlTravel: '/travels/isloch' };
    const urlPopupKey = getMapLinkPopupKey('356');
    const urlLinkedTravel = { url: '/travels/selected-from-pager', id: 21, imageUrl: '/selected.jpg' };
    const grouped = groupMapPlaces(mergeMapUrlPoint([first, linked], { ...linked, urlPopupKey, urlLinkedTravel }));
    expect(grouped).toHaveLength(1);
    expect(grouped[0].record).toEqual({ ...linked, urlPopupKey, urlLinkedTravel });
    expect(grouped[0].sources.map(source => source.pointId)).toEqual([356, 124]);
  });

  it.each([{ id: 'legacy-id' }, { id: 356, placeId: 'legacy-id' }])(
    'matches a nonnumeric source or canonical id without duplicating a published marker (%j)',
    (identity) => {
      const record = { ...identity, coord: '53.97937,26.976397', address: 'Published title', urlTravel: '/travels/isloch' };
      const urlPopupKey = getMapLinkPopupKey('legacy-id');
      expect(mergeMapUrlPoint([record], { id: 'legacy-id', coord: record.coord, address: 'Catalog label', urlPopupKey }))
        .toEqual([{ ...record, address: 'Catalog label', urlPopupKey }]);
    },
  );

  it('does not replace a marker label with a category filter from the map URL', () => {
    const fetched = { id: 15661, coord: '50.72423,15.94816', address: 'Плотина Букувка', categoryName: 'Дамба' };
    const points = [fetched];

    expect(mergeMapUrlPoint(points, { ...fetched, id: '15661', categoryName: '33' })).toBe(points);
  });

  it('preserves the dataset identity without a new valid or changed URL target', () => {
    const points = [target];
    expect(mergeMapUrlPoint(points, null)).toBe(points);
    expect(mergeMapUrlPoint(points, { ...target, coord: 'invalid' })).toBe(points);
    expect(mergeMapUrlPoint(points, target)).toBe(points);
  });
});
