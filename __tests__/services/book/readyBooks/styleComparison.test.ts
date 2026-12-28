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

it('compares only place editions of the same family and exact revision', () => {
  const book=publishedFixture()
  const photo={...book,id:'photo-style',slug:'photo-style',visualStyle:'photo'} as PublishedBook
  const stop=book.stops[0], profile='album-a5'
  const summaries=[photo] as unknown as ReadyBookSummary[]
  expect(comparableStopPage(photo,book,stop.id,profile)?.page.number).toBe(stop.page)
  expect(comparableStyles(book,summaries).map(item=>item.id)).toEqual([photo.id])

  // The loader restores the kind of legacy editions, so a missing one is as invalid here as any other.
  for(const kind of [undefined,null,'','invalid','quests']){
    const invalid={...photo,kind} as unknown as PublishedBook
    expect(comparableStopPage(invalid,book,stop.id,profile)).toBeNull()
    expect(comparableStopPage(photo,invalid,stop.id,profile)).toBeNull()
    expect(comparableStyles(invalid,summaries)).toEqual([])
    expect(comparableStyles(book,[invalid] as unknown as ReadyBookSummary[])).toEqual([])
  }
  expect(comparableStopPage({...photo,sourceContract:'thematic-v1'} as PublishedBook,book,stop.id,profile)).toBeNull()
  expect(comparableStopPage(photo,{...book,sourceContract:'thematic-v1'} as PublishedBook,stop.id,profile)).toBeNull()
  expect(comparableStopPage({...photo,country:'PL'} as PublishedBook,book,stop.id,profile)).toBeNull()
  expect(comparableStopPage({...photo,revision:'different-revision'} as PublishedBook,book,stop.id,profile)).toBeNull()
  expect(comparableStopPage({...photo,preview:photo.preview.map(item=>({...item,sourceSha256:'0'.repeat(64)}))} as PublishedBook,book,stop.id,profile)).toBeNull()
})
