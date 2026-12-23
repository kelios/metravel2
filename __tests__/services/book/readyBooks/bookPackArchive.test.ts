/** @jest-environment node */
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import {buildBookPackArchive} from '@/services/book/readyBooks/bookPackArchive';
import {readBoundedBookAsset} from '@/services/book/readyBooks/readBoundedBookAsset';
import {withBookGeneration} from '@/services/book/readyBooks/bookGenerationLease';
import type {BookPackPlan} from '@/services/book/readyBooks/bookPackPlan';
import type {PublishedArtifact} from '@/services/book/readyBooks/publication';
const fixtures=[new TextEncoder().encode('%PDF-fixture-body'),new TextEncoder().encode('%PDF-fixture-cover'),new TextEncoder().encode('%PDF-fixture-instructions')];
const entries:BookPackPlan['entries']=fixtures.map((bytes,index)=>({name:`${['body','cover','instructions'][index]}.pdf`,file:{uri:`https://metravel.by/book/${index}.pdf`,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),mime:'application/pdf'} as PublishedArtifact}));
afterEach(()=>jest.restoreAllMocks());
it('verifies exact bytes before producing a real ZIP with unmodified entries and ordered progress',async()=>{
  const fetchMock=jest.spyOn(globalThis,'fetch').mockImplementation(async input=>{const index=entries.findIndex(entry=>entry.file.uri===input);return new Response(fixtures[index],{headers:{'content-length':String(fixtures[index].length)}});});
  const progress=jest.fn();const plan={entries,bytes:fixtures.reduce((sum,bytes)=>sum+bytes.length,0),filename:'fixture.zip'};
  const blob=await buildBookPackArchive(plan,new AbortController().signal,progress);
  const zip=await JSZip.loadAsync(await blob.arrayBuffer());expect(Object.keys(zip.files).sort()).toEqual(entries.map(entry=>entry.name).sort());
  for(const [index,entry] of entries.entries())expect(await zip.file(entry.name)!.async('uint8array')).toEqual(fixtures[index]);
  expect(progress.mock.calls).toEqual([[1,3],[2,3],[3,3]]);expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(fetchMock.mock.calls.every(call=>call[1]?.credentials==='omit')).toBe(true);
});
it('rejects same-size different bytes instead of exporting a corrupt original',async()=>{
  const wrong=new Uint8Array(fixtures[0]);wrong[0]^=1;
  jest.spyOn(globalThis,'fetch').mockResolvedValue(new Response(wrong));
  await expect(readBoundedBookAsset(entries[0].file,new AbortController().signal)).rejects.toThrow('BOOK_PACK_HASH');
});
it.each([503,200])('cancels the response body on initial HTTP/length failure %s',async status=>{
  const cancel=jest.fn();const body=new ReadableStream<Uint8Array>({cancel});
  jest.spyOn(globalThis,'fetch').mockResolvedValue(new Response(body,{status,headers:{'content-length':'1'}}));
  await expect(readBoundedBookAsset(entries[0].file,new AbortController().signal)).rejects.toThrow(status===503?'BOOK_PACK_HTTP':'BOOK_PACK_SIZE');
  expect(cancel).toHaveBeenCalledTimes(1);
});
it('holds one generation lease until a noninterruptible job actually settles, even after abort',async()=>{
  let finish!:()=>void;const original=withBookGeneration(()=>new Promise<void>(resolve=>{finish=resolve;}));
  const premature=jest.fn(async()=>{});await expect(withBookGeneration(premature)).rejects.toThrow('BOOK_GENERATION_BUSY');expect(premature).not.toHaveBeenCalled();
  finish();await original;await withBookGeneration(premature);expect(premature).toHaveBeenCalledTimes(1);
});
