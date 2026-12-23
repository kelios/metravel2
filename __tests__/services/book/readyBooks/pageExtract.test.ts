/** @jest-environment node */
import {PDFDocument} from '@cantoo/pdf-lib';
import {pageExtractPlan,placePageTriplet} from '@/services/book/readyBooks/pageExtractPlan';
import {extractBookPages} from '@/services/book/readyBooks/pageExtract';
import {publishedFixture} from './publicationFixtures';
const mockRead=jest.fn();
jest.mock('@/services/book/readyBooks/readBoundedBookAsset',()=>({readBoundedBookAsset:(...args:unknown[])=>mockRead(...args)}));
it('proposes the exact three place pages and rejects invalid selection (#4618)',()=>{
  const book=publishedFixture(31),page=book.stops[0].page;
  expect(placePageTriplet(book,page+1)).toEqual([page,page+1,page+2]);
  expect(placePageTriplet(book,1)).toBeNull();
  expect(pageExtractPlan(book,'album-a5',[page+2,page,page+1])?.pages).toEqual([page,page+1,page+2]);
  expect(pageExtractPlan(book,'album-a5',[page,page])).toBeNull();
  expect(pageExtractPlan(book,'album-a5',[0])).toBeNull();
  expect(pageExtractPlan(book,'album-a5',[1,2,3,4])).toBeNull();
});
it('copies exact pages without changing original PDF or its page geometry',async()=>{
  const original=await PDFDocument.create();
  for(let i=1;i<=5;i++)original.addPage([100+i,150+i]);
  const bytes=await original.save();const snapshot=new Uint8Array(bytes);
  mockRead.mockResolvedValue(bytes);
  const book=publishedFixture(),source=book.artifacts.find(a=>a.component==='body'&&a.purpose==='read'&&a.profileId==='album-a5')!;
  const blob=await extractBookPages({source:{...source,pageCount:5},pages:[2,3,4],filename:'fixture.pdf'},new AbortController().signal);
  const extracted=await PDFDocument.load(await blob.arrayBuffer());expect(extracted.getPages().map(page=>page.getSize())).toEqual([{width:102,height:152},{width:103,height:153},{width:104,height:154}]);
  expect(bytes).toEqual(snapshot);expect((await PDFDocument.load(bytes)).getPageCount()).toBe(5);
});
