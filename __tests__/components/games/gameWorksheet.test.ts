import { parseGameActivityCard } from '@/components/games/gameActivity'
import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'
import { parseWorksheetPayload, worksheetSourceLinks } from '@/components/games/gameWorksheet'
import { keepGameContent, resolveGameActivityPage } from '@/components/games/useGameActivityPage'

const root = 'https://metravel.by/travel-games-media/worksheet-release-0123456789ab'
const a4 = { url: `${root}/navigator-a4.pdf`, pageCount: 2 }
const a5 = { url: `${root}/navigator-a5.pdf`, pageCount: 4 }
const payload = { schemaVersion: 1, worksheetType: 'navigator', contentLocale: 'ru', printVariants: { a4, a5 } }
const source = { target_type: 'travel', target_id: '201', travel_slug: 'nesvizh-i-mir', label: 'Несвиж и Мир' }
const detail = {
  slug: 'worksheet-navigator', kind: 'worksheet', engine: '', edition: 1,
  title: 'Штурманский лист', content_locale: 'ru', print_locale: 'ru', print_url: a4.url,
  works_offline: true, payload, bindings: [source],
}

it.each(['navigator', 'diary', 'tasting-bingo'])('recognizes the exact print-only worksheet contract (%s)', worksheetType => {
  const parsed = parseGameActivityDetail({ ...detail, payload: { ...payload, worksheetType } })!
  expect(parsed).toMatchObject({ kind: 'worksheet', worksOffline: false, printUrl: a4.url, situations: ['print'] })
  expect(parseWorksheetPayload(parsed)).toEqual({ ...payload, worksheetType })
  expect(worksheetSourceLinks(parsed.bindings)).toEqual([{ href: '/travels/nesvizh-i-mir', label: 'Несвиж и Мир' }])
})

it('accepts a translated worksheet only when all three language fields agree', () => {
  expect(parseGameActivityDetail({ ...detail, content_locale: 'pl', print_locale: 'pl', payload: { ...payload, contentLocale: 'pl' } }))
    .toMatchObject({ contentLocale: 'pl', printLocale: 'pl' })
  expect(parseGameActivityDetail({ ...detail, content_locale: 'pl' })).toBeNull()
  expect(parseGameActivityDetail({ ...detail, payload: { ...payload, contentLocale: 'pl' } })).toBeNull()
})

it.each([
  { schemaVersion: 2 }, { worksheetType: 'quiz' }, { extra: 'unexpected' },
  { printVariants: { a4 } }, { printVariants: { a4, a5: a4 } },
  { printVariants: { a4, a5: { ...a5, pageCount: 0 } } },
  { printVariants: { a4, a5: { ...a5, pageCount: 101 } } },
  { printVariants: { a4, a5: { ...a5, pageCount: 1.5 } } },
  { printVariants: { a4, a5: { ...a5, pageCount: '4' } } },
  { printVariants: { a4, a5: { ...a5, extra: true } } },
  { printVariants: { a4: { ...a4, url: `${root}/other-a4.pdf` }, a5 } },
  { printVariants: { a4, a5: { ...a5, url: 'https://example.com/a5.pdf' } } },
  { printVariants: { a4, a5: { ...a5, url: `${a5.url}?query=1` } } },
  { printVariants: { a4, a5: { ...a5, url: `${a5.url}#page=1` } } },
  { printVariants: { a4, a5: { ...a5, url: `${a5.url}\n` } } },
])('rejects invalid worksheet detail %j rather than presenting a partial download', patch => {
  expect(parseGameActivityDetail({ ...detail, payload: { ...payload, ...patch } })).toBeNull()
})

it.each([[], [{ ...source, travel_slug: null }], [{ ...source, travel_slug: 'undefined' }], [{ ...source, travel_slug: '201' }], [{ ...source, target_type: 'point' }]].map(bindings => ({ bindings })))(
  'fails closed when no public source article remains ($bindings)', ({ bindings }) => {
    expect(parseGameActivityDetail({ ...detail, bindings })).toBeNull()
  },
)

it('rejects invalid A4 URLs in catalog cards and does not infer a playable payload from the card', () => {
  expect(parseGameActivityCard({ ...detail, print_url: 'https://metravel.by:443/travel-games-media/rev/a4.pdf' })).toBeNull()
  expect(parseGameActivityCard({ ...detail, print_url: null })).toBeNull()
  expect(parseGameActivityCard(detail)).toMatchObject({ kind: 'worksheet', payload: null, bindings: null, worksOffline: false })
})

it('uses only fresh worksheet detail, never a stale catalog card or a withdrawn source in a loader', () => {
  const card = parseGameActivityCard(detail)!
  const publicDetail = parseGameActivityDetail(detail)!
  const catalog = { data: [card], isPending: false, isError: false }
  const base = { slug: card.id, catalog, loader: null }
  expect(resolveGameActivityPage({ ...base, detail: { data: undefined, isPending: true } })).toEqual({ status: 'loading' })
  expect(resolveGameActivityPage({ ...base, detail: { data: null, isPending: false } })).toEqual({ status: 'not_found' })
  const loader = { kind: 'activity' as const, activity: publicDetail }
  expect(resolveGameActivityPage({ ...base, loader, detail: { data: undefined, isPending: true } })).toEqual({ status: 'found', activity: publicDetail })
  expect(resolveGameActivityPage({ ...base, loader, allowWorksheetLoader: false, detail: { data: undefined, isPending: true } })).toEqual({ status: 'loading' })
  expect(resolveGameActivityPage({ ...base, loader, detail: { data: publicDetail, isPending: false, isFetching: true } })).toEqual({ status: 'loading' })
  expect(resolveGameActivityPage({ ...base, loader, detail: { data: publicDetail, isPending: false, error: { status: 404 } } })).toEqual({ status: 'not_found' })
  expect(resolveGameActivityPage({ ...base, loader, detail: { data: publicDetail, isPending: false, isPaused: true } })).toEqual({ status: 'error' })
  const translated = parseGameActivityDetail({ ...detail, edition: 2, content_locale: 'pl', print_locale: 'pl', payload: { ...payload, contentLocale: 'pl' } })!
  expect(resolveGameActivityPage({ ...base, detail: { data: translated, isPending: false } })).toEqual({ status: 'found', activity: translated })
  expect(keepGameContent(publicDetail, translated)).toBe(translated)
})
