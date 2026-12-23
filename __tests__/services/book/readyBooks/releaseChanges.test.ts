import {bookReleaseChange} from '@/services/book/readyBooks/releaseChanges'
import {readyBooks} from '@/services/book/readyBooks/catalog'

it('matches only the exact current edition and selected profile, with conservative sticker compatibility',()=>{
  const book=readyBooks.find(item=>item.slug==='belarus')!
  const entry=bookReleaseChange(book,'album-a5')!
  expect(entry.change.date).toBe('2026-11-03')
  expect(entry.change.stops.added).toBe(0)
  expect(entry.change.stops.removed).toBe(0)
  expect(entry.change.bodyPagesBefore).toBe(entry.change.bodyPagesAfter)
  expect(entry.comparison.files.changed).toBeGreaterThan(0)
  expect(entry.comparison.stickers).toBe('unverified')
  expect(bookReleaseChange({...book,revision:'future-fixture'},'album-a5')).toBeNull()
  expect(bookReleaseChange(book,'unknown')).toBeNull()
  const quest=readyBooks.find(item=>item.slug==='belarus-quests-1')!
  expect(bookReleaseChange(quest,'album-a5')?.change.note).toBe('osm-credits')
})
