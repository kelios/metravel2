import type {PublishedBook} from './publication';
import {bookPreview} from './preview';
import {buildReadyBookPagePlan} from './composition';
export const MAX_BOOK_EXTRACT_PAGES=3;
export function placePageTriplet(book:PublishedBook,page:number):number[]|null{
  if(book.kind!=='places')return null;
  const plan=buildReadyBookPagePlan(book);
  const stopId=plan.find(item=>item.number===page)?.stopId;
  if(!stopId)return null;
  const pages=plan.filter(item=>item.stopId===stopId).map(item=>item.number);
  return pages.length===MAX_BOOK_EXTRACT_PAGES&&pages.every(number=>number<=book.bodyPageCount)?pages:null;
}
export function pageExtractPlan(book:PublishedBook,profileId:string,pages:readonly number[]){
  const source=book.artifacts.find(a=>a.profileId===profileId&&a.purpose==='read'&&a.component==='body'&&a.revision===book.revision);
  if(!source||source.bytes>64*1024*1024||source.pageCount!==bookPreview(book,profileId,'body').pages.length||pages.length<1||pages.length>MAX_BOOK_EXTRACT_PAGES||new Set(pages).size!==pages.length||!pages.every(page=>Number.isSafeInteger(page)&&page>=1&&page<=source.pageCount))return null;
  const ordered=[...pages].sort((a,b)=>a-b);
  return {source,pages:ordered,filename:`${book.slug}-${book.revision}-${profileId}-pages-${ordered.join('-')}.pdf`};
}
export type PageExtractPlan=NonNullable<ReturnType<typeof pageExtractPlan>>;
