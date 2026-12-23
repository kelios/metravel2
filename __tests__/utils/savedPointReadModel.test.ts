import { decodeSavedPointId, readSavedPointIdentities, parseSavedPointRouteCoord, rawSavedPointRows } from '@/utils/savedPointReadModel';

it('decodes lightweight pins, full legacy records and negative optimistic IDs, keeping extras', () => {
  const full = { id: '42', latitude: '50.05', longitude: '19.9', name: 'Point', notes: 'Local note' };
  const pin = { id: 43, latitude: 0, longitude: 0, color: '#000' };
  const pending = { id: -1, latitude: 90, longitude: -180 };
  expect(readSavedPointIdentities([full, pin, pending])).toEqual([
    { ...full, id: 42, latitude: 50.05, longitude: 19.9 }, pin, pending,
  ]);
  expect(full.latitude).toBe('50.05');
});

it('does not coerce malformed coordinates/IDs into real saved locations or drop unrelated raw rows', () => {
  const rows = [null, 4, { id: 1, latitude: null, longitude: 0 },
    { id: 2, latitude: '', longitude: 0 }, { id: 3, latitude: false, longitude: 0 },
    { id: 4, latitude: 91, longitude: 0 }, { id: 5, latitude: 0, longitude: Infinity },
    { id: 6, latitude: 0, longitude: '0x10' }, { id: 0, latitude: 0, longitude: 0 }];
  expect(readSavedPointIdentities(rows)).toEqual([]);
  expect(rawSavedPointRows(rows)).toBe(rows);
  expect(decodeSavedPointId(rows[2])).toBe(1);
});

it.each(['0,', ',0', '0,0,1', '91,0', '0,181', 'NaN,0'])('rejects malformed route coordinate %s', (coord) => {
  expect(parseSavedPointRouteCoord(coord)).toBeNull();
});
it('preserves legitimate zero, decimal and semicolon coordinates', () => {
  expect(parseSavedPointRouteCoord('0; 0')).toEqual({ lat: 0, lon: 0 });
  expect(parseSavedPointRouteCoord('50.05,19.9')).toEqual({ lat: 50.05, lon: 19.9 });
});
