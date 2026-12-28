/** @jest-environment node */
import manifest from '@/data/travelBooks/manifest.json';
import {readyBooks} from '@/services/book/readyBooks/catalog';
import {loadReadyBookMetadata,type ReadyBookSummary} from '@/services/book/readyBooks/bookMetadata';
import {fetchVerifiedBookAsset} from '@/services/book/readyBooks/download';
import {placePageTriplet} from '@/services/book/readyBooks/pageExtractPlan';
import {publishedFixture} from './publicationFixtures';
import {thematicPublished} from './thematicFixtures';
jest.mock('@/services/book/readyBooks/download',()=>({fetchVerifiedBookAsset:jest.fn()}));
const fixture=()=>{
  const book=publishedFixture();
  const summary:ReadyBookSummary={...book,metadata:{kind:'book-metadata',bookId:book.id,revision:book.revision,uri:`https://metravel.by/travel-books/${book.id}/${book.revision}/book.json`,mime:'application/json',bytes:123,sha256:'a'.repeat(64)}};
  return {book,summary};
};
beforeEach(()=>jest.mocked(fetchVerifiedBookAsset).mockReset());
test('authenticates legacy raw metadata, restores its place kind and caches only its pinned identity',async()=>{
  const {book,summary}=fixture();
  const legacy={...book} as Partial<typeof book>;delete legacy.kind;
  jest.mocked(fetchVerifiedBookAsset).mockResolvedValue(new TextEncoder().encode(JSON.stringify(legacy)).buffer as ArrayBuffer);
  const value=await loadReadyBookMetadata(summary);
  expect(value).toEqual({...legacy,kind:'places'});
  // Consumers narrow by kind: without it the page selection silently disappeared from six editions.
  expect(placePageTriplet(value,value.stops[0].page)).toHaveLength(3);
  expect(await loadReadyBookMetadata(summary)).toBe(value);
  expect(fetchVerifiedBookAsset).toHaveBeenCalledTimes(1);
});
test('every published place edition offers its three-page selection and quest editions do not',async()=>{
  const legacy=manifest.books.filter(book=>!('kind'in book)).map(book=>book.id);
  expect(legacy).toHaveLength(6);
  for(const summary of readyBooks){
    const published=manifest.books.find(book=>book.id===summary.id)!;
    jest.mocked(fetchVerifiedBookAsset).mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify(published)).buffer as ArrayBuffer);
    const book=await loadReadyBookMetadata(summary),page=book.stops[0].page;
    expect([book.id,book.kind,placePageTriplet(book,page)]).toEqual([summary.id,summary.kind,summary.kind==='places'?[page,page+1,page+2]:null]);
  }
});
test('rejects a descriptor for another revision before any fetch',async()=>{
  const {summary}=fixture();summary.metadata={...summary.metadata,revision:'swapped'};
  await expect(loadReadyBookMetadata(summary)).rejects.toThrow('BOOK_METADATA_IDENTITY');
  expect(fetchVerifiedBookAsset).not.toHaveBeenCalled();
});
test('does not accept same-ID metadata with swapped style/count or a catalogue summary mismatch',async()=>{
  const {book,summary}=fixture();summary.metadata={...summary.metadata,sha256:'b'.repeat(64)};
  jest.mocked(fetchVerifiedBookAsset).mockResolvedValue(new TextEncoder().encode(JSON.stringify({...book,stopCount:book.stopCount+1})).buffer as ArrayBuffer);
  await expect(loadReadyBookMetadata(summary)).rejects.toThrow('BOOK_METADATA_IDENTITY');
  jest.mocked(fetchVerifiedBookAsset).mockResolvedValue(new TextEncoder().encode(JSON.stringify({...book,visualStyle:'photo'})).buffer as ArrayBuffer);
  await expect(loadReadyBookMetadata(summary)).rejects.toThrow('BOOK_METADATA_IDENTITY');
});
test('honours an already aborted selection before returning cached metadata',async()=>{
  const {summary}=fixture(),controller=new AbortController();controller.abort();
  await expect(loadReadyBookMetadata(summary,controller.signal)).rejects.toMatchObject({name:'AbortError'});
});

test('authenticates thematic series identity and rejects a swapped family even on cached bytes', async () => {
  const book = thematicPublished();
  const summary: ReadyBookSummary = {...book, metadata: {kind: 'book-metadata', bookId: book.id, revision: book.revision,
    uri: `https://metravel.by/travel-books/${book.id}/${book.revision}/book.json`, mime: 'application/json', bytes: 123, sha256: 'd'.repeat(64)}};
  jest.mocked(fetchVerifiedBookAsset).mockResolvedValue(new TextEncoder().encode(JSON.stringify(book)).buffer as ArrayBuffer);
  expect(await loadReadyBookMetadata(summary)).toEqual(book);
  const swapped: ReadyBookSummary = {...summary, seriesId: 'castles-pl', theme: 'castles'};
  await expect(loadReadyBookMetadata(swapped)).rejects.toThrow('BOOK_METADATA_IDENTITY');
  expect(fetchVerifiedBookAsset).toHaveBeenCalledTimes(1);
});
