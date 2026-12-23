import type {PageExtractPlan} from './pageExtractPlan';
import {readBoundedBookAsset} from './readBoundedBookAsset';
import {withBookGeneration} from './bookGenerationLease';
export async function extractBookPages(plan:PageExtractPlan,signal:AbortSignal):Promise<Blob>{
  return withBookGeneration(async()=>{
  const bytes=await readBoundedBookAsset(plan.source,signal);
  const {PDFDocument}=await import('./pdfCoverVendor');signal.throwIfAborted();
  const source=await PDFDocument.load(bytes,{updateMetadata:false});
  if(source.getPageCount()!==plan.source.pageCount)throw new Error('BOOK_PAGE_COUNT');
  const output=await PDFDocument.create();
  const copied=await output.copyPages(source,plan.pages.map(page=>page-1));
  for(const page of copied)output.addPage(page);
  signal.throwIfAborted();const result=await output.save();signal.throwIfAborted();
  return new Blob([new Uint8Array(result)],{type:'application/pdf'});
  });
}
