import { comparableStyles, comparableStopPage } from '@/services/book/readyBooks/styleComparison'
import type { PublishedBook } from '@/services/book/readyBooks/publication'
import type { ReadyBookSummary } from '@/services/book/readyBooks/bookMetadata'
import { publishedFixture } from './publicationFixtures'

it('resolves the selected stop independently in each exact edition/profile, never a guessed page', () => {
  const book = publishedFixture()
  const target = { ...book, id:'other-style', slug:'other-style', visualStyle:'photo',
    stops:book.stops.map((stop,index)=>index===0?{...stop,page:13}:stop),
  } as PublishedBook
  const stop = book.stops[0]
  expect(comparableStopPage(target,book,stop.id,'album-a5')?.page.number).toBe(13)
  expect(comparableStopPage({...target,stops:target.stops.slice(1)} as PublishedBook,book,stop.id,'album-a5')).toBeNull()
  expect(comparableStopPage(target,book,stop.id,'unknown')).toBeNull()
  expect(comparableStopPage({...target,stops:target.stops.map(item=>item.id===stop.id?{...item,pointId:999999}:item)} as PublishedBook,book,stop.id,'album-a5')).toBeNull()
  expect(comparableStopPage({...target,stops:target.stops.map(item=>({...item,pointId:undefined}))} as PublishedBook,
    {...book,stops:book.stops.map(item=>({...item,pointId:undefined}))} as PublishedBook,stop.id,'album-a5')).toBeNull()
  expect(comparableStopPage({...target,sourceContract:'thematic-v1'} as PublishedBook,
    {...book,sourceContract:'thematic-v1'} as PublishedBook,stop.id,'album-a5')).toBeNull()
  expect(comparableStopPage({...target,country:'PL'} as PublishedBook,book,stop.id,'album-a5')).toBeNull()
  const candidates = [
    target, {...target,id:'duplicate-style'}, {...target,id:'graphic', visualStyle:'graphic'},
    {...target,id:'fantasy',visualStyle:'fantasy'}, {...target,id:'other-country',country:'PL'},
  ] as unknown as ReadyBookSummary[]
  expect(comparableStyles(book,candidates).map(x=>x.id)).toEqual(['other-style','graphic','fantasy'])
})

it('compares legacy published metadata without kind, but rejects explicitly invalid and other families', () => {
  const book=publishedFixture()
  const explicit={...book,id:'legacy-photo',slug:'legacy-photo',visualStyle:'photo'} as PublishedBook
  const legacy=Object.fromEntries(Object.entries(explicit).filter(([key])=>key!=='kind')) as unknown as PublishedBook
  const legacyReference=Object.fromEntries(Object.entries(book).filter(([key])=>key!=='kind')) as unknown as PublishedBook
  const stop=book.stops[0], profile='album-a5'
  expect(Object.hasOwn(legacy,'kind')).toBe(false)
  expect(comparableStopPage(legacy,book,stop.id,profile)?.page.number).toBe(stop.page)
  expect(comparableStopPage(explicit,legacyReference,stop.id,profile)?.page.number).toBe(stop.page)
  expect(comparableStopPage(legacy,legacyReference,stop.id,profile)?.page.number).toBe(stop.page)
  const summaries=[explicit] as unknown as ReadyBookSummary[]
  expect(comparableStyles(legacyReference,summaries).map(item=>item.id)).toEqual([explicit.id])

  for(const kind of [null,'','invalid','quests']){
    const invalid={...legacy,kind} as unknown as PublishedBook
    expect(comparableStopPage(invalid,book,stop.id,profile)).toBeNull()
    expect(comparableStopPage(explicit,invalid,stop.id,profile)).toBeNull()
    expect(comparableStyles(invalid,summaries)).toEqual([])
  }
  expect(comparableStyles(book,[legacy] as unknown as ReadyBookSummary[])).toEqual([])
  expect(comparableStopPage({...legacy,sourceContract:'thematic-v1'} as PublishedBook,book,stop.id,profile)).toBeNull()
  expect(comparableStopPage(legacy,{...legacyReference,sourceContract:'thematic-v1'} as PublishedBook,stop.id,profile)).toBeNull()
  expect(comparableStopPage({...legacy,country:'PL'} as PublishedBook,book,stop.id,profile)).toBeNull()
  expect(comparableStopPage({...legacy,revision:'different-revision'} as PublishedBook,book,stop.id,profile)).toBeNull()
  expect(comparableStopPage({...legacy,preview:legacy.preview.map(item=>({...item,sourceSha256:'0'.repeat(64)}))} as PublishedBook,book,stop.id,profile)).toBeNull()
})
