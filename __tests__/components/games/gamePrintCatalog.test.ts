import { parseGameActivityCard, type GameActivity } from '@/components/games/gameActivity'
import { filterPrintActivities, groupPrintActivities, getPrintAgeKey, printKnownSheetCount, printSheetPreview } from '@/components/games/printCatalogModel'

import { verifiedPrintPilots } from '@/__tests__/fixtures/gamePrintVerifiedPilots'

const root = 'https://metravel.by/travel-games-media/coloring-03-fixture/'
const fixture = (suffix: string, ageMin: number | null, ageMax: number | null, codes: string[] = []) => parseGameActivityCard({
  slug: `raskraska-fixture-rocks-${suffix}`, legacy_id: `fixture-rocks-${suffix}`,
  kind: 'coloring', edition: 1, title: `Fixture Rocks · ${suffix}`, content_locale: 'en',
  age_min: ageMin, age_max: ageMax, country_codes: codes,
  print_url: `${root}fixture-rocks-${suffix}.pdf`, print_locale: 'en',
  cover_url: `${root}fixture-rocks-${suffix}.webp`, cover_origin: 'illustration',
}) as GameActivity
const a = fixture('3-5', 3, 5, ['CZ'])
const b = fixture('6-10', 6, 10, ['CZ'])
const c = fixture('10-plus', 10, null, ['CZ'])
const half = fixture('complete-half', null, null)
describe('print rubric model', () => {
  it('groups known release variants by place family without rewriting four individual slugs', () => {
    const groups = groupPrintActivities([a,b,c,half,{ ...b, id: 'other', legacyId: 'other-rocks-6-10', title: 'Other rocks · 6-10' }])
    expect(groups).toHaveLength(2)
    expect(groups[0].title).toBe('Fixture Rocks')
    expect(groups[0].variants.map(x => x.id)).toEqual([a.id,b.id,c.id,half.id])
  })
  it('uses exact age metadata, no age distinct from any age; combines country and place text', () => {
    const rows = [a,b,c,half]
    expect(filterPrintActivities(rows,{ age: getPrintAgeKey(b), country: 'CZ', search: 'rocks' })).toEqual([b])
    expect(filterPrintActivities(rows,{ age: 'none', country: 'unknown', search: 'fixture' })).toEqual([half])
    expect(filterPrintActivities(rows,{ age: 'all', country: 'PL', search: '' })).toEqual([])
    expect(filterPrintActivities(rows,{ age: 'all', country: 'all', search: '' })).toEqual(rows)
  })
  it('never presents a manifest sheet count inherited by a different API PDF as verified', () => {
    const manifest = { ...a, origin: 'manifest' as const, sheetCount: 12, printUrl: `${root}book.pdf` }
    const merged = { ...manifest, origin: 'api' as const, printUrl: `${root}newer-book.pdf` }
    expect(printKnownSheetCount(manifest)).toBe(12)
    expect(printKnownSheetCount(merged)).toBeNull()
  })
  it('only treats a verified matching coloring sheet asset as a preview, not any cover or PDF', () => {
    expect(printSheetPreview(a)).toBeNull() // matching immutable stem alone is not proof
    const reviewed = parseGameActivityCard(verifiedPrintPilots[0])!
    expect(printSheetPreview(reviewed)).toBe(reviewed.coverUrl)
    expect(printSheetPreview({ ...reviewed, printUrl: reviewed.printUrl?.replace('.pdf', '-new.pdf') ?? null })).toBeNull()
    expect(printSheetPreview({ ...reviewed, printLocale: 'pl' })).toBeNull()
    expect(printSheetPreview({ ...reviewed, coverUrl: `${root}other.webp` })).toBeNull()
    expect(printSheetPreview({ ...a, origin: 'manifest', bindings: [{targetType:'travel', targetId:'1',label:'Fixture', travelSlug:null, questCityId:null}] })).toBe(a.coverUrl)
    expect(printSheetPreview({ ...a, coverUrl: `${root}other.webp` })).toBeNull()
    expect(printSheetPreview({ ...a, coverUrl: a.printUrl })).toBeNull()
    expect(printSheetPreview({ ...a, kind: 'deck' })).toBeNull()
  })
})

it('matches optional API-only public place names without indexing hidden-answer context (#4552/#5312)', () => {
  const printed = { ...a, searchPlaceLabels: ['Величка'], bindings: null }
  const hidden = { ...printed, kind: 'mini-game' as const, engine: 'reveal' as const }
  expect(filterPrintActivities([printed, hidden], { age: 'all', country: 'all', search: 'Величка' })).toEqual([printed])
})

it('filters only direct verified geography for public pilot rows and separately treats unknown', () => {
  const mir = parseGameActivityCard(verifiedPrintPilots[0])!
  const babia = parseGameActivityCard(verifiedPrintPilots[1])!
  const polishControl = { ...a, countryCodes: ['PL'], searchPlaceLabels: ['Kraków'] }
  const rows = [mir, babia, polishControl]
  expect(filterPrintActivities(rows, { age: 'all', country: 'BY', search: '' })).toEqual([mir])
  expect(filterPrintActivities(rows, { age: 'all', country: 'PL', search: '' })).toEqual([polishControl])
  expect(filterPrintActivities(rows, { age: 'all', country: 'unknown', search: '' })).toEqual([babia])
  expect(filterPrintActivities(rows, { age: 'all', country: 'PL', search: 'krakow' })).toEqual([polishControl])
  // A stale manifest binding on an API twin cannot become an asserted current place.
  const stale = { ...mir, bindings: [{targetType:'travel' as const,targetId:'1',label:'Stale venue',travelSlug:null,questCityId:null}] }
  expect(filterPrintActivities([stale], { age: 'all', country: 'all', search: 'Stale venue' })).toEqual([])
})

it('preserves normalized manifest preview paths, empty markers and exact proof identity', () => {
  const manifest: GameActivity = {
    ...a, origin: 'manifest', bindings: [{targetType:'travel', targetId:'1',label:'Fixture', travelSlug:null, questCityId:null}],
    coverUrl: `${root}sheet.webp`, printUrl: `${root}sheet.pdf`,
  }
  for (const coverUrl of [
    `${root}sheet.webp?`, `${root}sheet.webp#`, `${root}sheet.webp?#`,
    `${root}nested/../sheet.webp`, manifest.coverUrl!.replace('https://metravel.by',''),
    manifest.coverUrl!.replace('metravel.by', 'metravel.by:443'),
  ]) expect(printSheetPreview({...manifest, coverUrl})).toBe(coverUrl)
  for (const coverUrl of [
    `${root}sheet.webp?x=1`, `${root}sheet.webp#x`, `${root}sheet.pdf`, `${root}Sheet.webp`,
    `${root}%73heet.webp`, `${root}nested/sheet.webp`, `${root}sheet.webp/extra`,
    manifest.coverUrl!.replace('https://', 'http://'),
    manifest.coverUrl!.replace('metravel.by', 'metravel.by:444'),
    manifest.coverUrl!.replace('metravel.by', 'user:pass@metravel.by'),
    manifest.coverUrl!.replace('metravel.by', 'metravel.by.evil'),
    `blob:${manifest.coverUrl}`,
  ]) expect(printSheetPreview({...manifest, coverUrl})).toBeNull()
  const reviewed = parseGameActivityCard(verifiedPrintPilots[0])!
  expect(printSheetPreview({...reviewed, coverUrl: `${reviewed.coverUrl}?`})).toBeNull()
  expect(printSheetPreview({...reviewed, printUrl: `${reviewed.printUrl}#`})).toBeNull()
})
