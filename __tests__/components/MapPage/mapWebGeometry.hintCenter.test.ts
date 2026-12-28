import { getHintCenterLatLng } from '@/components/MapPage/Map/mapWebGeometry'
import { strToLatLng } from '@/components/MapPage/Map/utils'

// #3397 — the order hint resolves loosely written catalog coordinates by distance
// to the search anchor. A points-only surface writes canonical "lat,lng"; with the
// centroid of a continent-wide quest catalog as the hint, every pair lying nearer
// to it when swapped (Tbilisi, Tashkent, Dubai…) was drawn at the mirrored spot.
describe('getHintCenterLatLng', () => {
  const circle = { lat: 53.9, lng: 27.56 }
  const anchor = { lat: 49.37, lng: 26.28 }

  it('uses the circle centre, then the anchor, for a radius search', () => {
    expect(getHintCenterLatLng('radius', circle, anchor)).toBe(circle)
    expect(getHintCenterLatLng('radius', null, anchor)).toBe(anchor)
    expect(getHintCenterLatLng('route', circle, anchor)).toBe(anchor)
  })

  it('gives a points-only surface no hint', () => {
    expect(getHintCenterLatLng('radius', circle, anchor, true)).toBeNull()
  })

  it('keeps a canonical pair where the catalog centroid would mirror it', () => {
    const tbilisi = '41.7151,44.8271'
    const [mirroredLng, mirroredLat] = strToLatLng(tbilisi, anchor) as [number, number]
    expect([mirroredLat, mirroredLng]).toEqual([44.8271, 41.7151])

    const [lng, lat] = strToLatLng(tbilisi, getHintCenterLatLng('radius', null, anchor, true)) as [number, number]
    expect([lat, lng]).toEqual([41.7151, 44.8271])
  })
})

it('does not coerce empty, hex, suffix or split-number coordinates through swapped fallback or cached valid pairs', () => {
  expect(strToLatLng('50,20')).toEqual([20, 50]);
  for (const raw of ['5 0;20', '5 0x;20junk', '50,', ',20', '0x10,20', '50N,20']) {
    expect(strToLatLng(raw)).toBeNull();
  }
  expect(strToLatLng(' 50 ; 20 ')).toEqual([20, 50]);
  expect(strToLatLng('0,0')).toEqual([0, 0]);
});

it('rejects a malformed pair even after caching the matching hinted coordinates', () => {
  expect(strToLatLng('50,20', { lat: 50, lng: 20 })).toEqual([20, 50])
  expect(strToLatLng('50,20|50.000,20.000')).toBeNull()
})

it('keeps malformed input separate when it precedes the hinted lookup', () => {
  const malformed = '51,21|21.000,51.000'
  expect(strToLatLng(malformed)).toBeNull()
  expect(strToLatLng('51,21', { lat: 21, lng: 51 })).toEqual([51, 21])
  expect(strToLatLng(malformed)).toBeNull()
  expect(strToLatLng('51,21')).toEqual([21, 51])
})
