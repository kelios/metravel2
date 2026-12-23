import { readCatalogMatchReason } from '@/utils/catalogMatchReason'
import { normalizeTravelItem } from '@/api/travelsNormalize'
import { compileTravelWhere } from '@/api/travelQueryShared'
import { buildTravelCardDecisionMeta } from '@/components/listTravel/travelCardDecisionMeta'

test('only explicit positive typed proof can be shown; general normalization discards it', () => {
  const title = { kind: 'title' }
  const point = { kind: 'point', point_id: 17, point_name: 'Kraków Castle' }
  expect(readCatalogMatchReason(title)).toEqual(title)
  expect(readCatalogMatchReason(point)).toEqual(point)
  for (const invalid of [{ kind: 'country', name: 'Poland' }, { ...point, point_id: '17' }, { ...point, point_name: '<secret>' }, { ...title, excerpt: 'body' }]) {
    expect(readCatalogMatchReason(invalid)).toBeUndefined()
    expect(buildTravelCardDecisionMeta({ matchReason: invalid }).searchMatchReason).toBeUndefined()
  }
  expect(normalizeTravelItem({ id: 1, match_reason: point })).not.toHaveProperty('match_reason')
  expect(compileTravelWhere({ include_match_reason: 1 }, 'list')).not.toHaveProperty('include_match_reason')
  expect(buildTravelCardDecisionMeta({ matchReason: title }).searchMatchReason).toBeTruthy()
  expect(buildTravelCardDecisionMeta({ matchReason: point }).searchMatchReason).toContain('Kraków Castle')
})
test('same actual point does not duplicate visible name, unknown proof does not change ordinary category evidence', () => {
  const matchedPoints = [{ id: 17, name: 'Kraków Castle', category_id: 2 }, { id: 18, name: 'Museum', category_id: 2 }]
  const reason = { kind: 'point', point_id: 17, point_name: 'Kraków Castle' }
  const meta = buildTravelCardDecisionMeta({ matchedPoints, matchReason: reason })
  expect(meta.match?.label).toContain('Kraków Castle')
  expect(meta.match?.more).toBeTruthy()
  expect(meta.searchMatchReason).toBeUndefined()
  expect(buildTravelCardDecisionMeta({ matchedPoints, matchReason: null })).toEqual(buildTravelCardDecisionMeta({ matchedPoints }))
})

test('rejects each raw C0 control, DEL and angle delimiters without rejecting authored Unicode', () => {
  const point = { kind: 'point', point_id: 17 }
  for (const code of [...Array.from({ length: 32 }, (_, index) => index), 127, 60, 62]) {
    expect(readCatalogMatchReason({ ...point, point_name: `Kra${String.fromCharCode(code)}ków` })).toBeUndefined()
  }
  expect(readCatalogMatchReason({ ...point, point_name: '\tKraków' })).toBeUndefined()
  expect(readCatalogMatchReason({ ...point, point_name: ' Łódź – Кракаў ' })).toEqual({ ...point, point_name: 'Łódź – Кракаў' })
})
