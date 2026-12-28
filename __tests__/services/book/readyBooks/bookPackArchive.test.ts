/** @jest-environment node */
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import {buildBookPackArchive} from '@/services/book/readyBooks/bookPackArchive';
import {extractBookPages} from '@/services/book/readyBooks/pageExtract';
import * as actions from '@/services/book/readyBooks/bookGenerationActions';
import fs from 'node:fs';
import path from 'node:path';
import {readBoundedBookAsset} from '@/services/book/readyBooks/readBoundedBookAsset';
import {withBookGeneration} from '@/services/book/readyBooks/bookGenerationLease';
import type {BookPackPlan} from '@/services/book/readyBooks/bookPackPlan';
import type {PublishedArtifact} from '@/services/book/readyBooks/publication';
const fixtures=[new TextEncoder().encode('%PDF-fixture-body'),new TextEncoder().encode('%PDF-fixture-cover'),new TextEncoder().encode('%PDF-fixture-instructions')];
const entries:BookPackPlan['entries']=fixtures.map((bytes,index)=>({name:`${['body','cover','instructions'][index]}.pdf`,file:{uri:`https://metravel.by/book/${index}.pdf`,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),mime:'application/pdf'} as PublishedArtifact}));
afterEach(()=>jest.restoreAllMocks());
it('shares the two click-only export entries without eagerly loading PDF or starting CRC work',async()=>{
  expect(actions.extractBookPages).toBe(extractBookPages);
  expect(actions.buildBookPackArchive).toBe(buildBookPackArchive);
  const root=path.resolve(__dirname,'../../../..');
  for(const name of ['components/books/edition/BookPackAction.web.tsx','components/books/preview/BookPageExtract.web.tsx']){
    const source=fs.readFileSync(path.join(root,name),'utf8');
    const match=source.indexOf("import('@/services/book/readyBooks/bookGenerationActions')");
    expect(match).toBeGreaterThan(source.indexOf('const start=async()=>'));
    expect(source).not.toMatch(/from\s+['"][^'"]*bookGenerationActions['"]/);
  }
  const pageSource=fs.readFileSync(path.join(root,'services/book/readyBooks/pageExtract.ts'),'utf8');
  expect(pageSource).toContain("await import('./pdfCoverVendor')");
  expect(pageSource).not.toMatch(/from\s+['"]\.\/pdfCoverVendor['"]/);
  const archiveSource=fs.readFileSync(path.join(root,'services/book/readyBooks/bookPackArchive.ts'),'utf8');
  expect(archiveSource.indexOf('Uint32Array.from')).toBeGreaterThan(archiveSource.indexOf('function updateCrc'));
  let finish!:()=>void;const original=withBookGeneration(()=>new Promise<void>(resolve=>{finish=resolve;}));
  const fetchMock=jest.spyOn(globalThis,'fetch').mockRejectedValue(new Error('unexpected fetch'));
  const signal=new AbortController().signal;
  await expect(actions.buildBookPackArchive({entries,bytes:0,filename:'fixture.zip'},signal,()=>{})).rejects.toThrow('BOOK_GENERATION_BUSY');
  await expect(actions.extractBookPages({source:{...entries[0].file,pageCount:1},pages:[1],filename:'fixture.pdf'},signal)).rejects.toThrow('BOOK_GENERATION_BUSY');
  expect(fetchMock).not.toHaveBeenCalled();finish();await original;
});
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

const archivePlan = (): BookPackPlan => ({
  entries: entries.map(entry => ({ ...entry })),
  bytes: fixtures.reduce((sum, bytes) => sum + bytes.length, 0),
  filename: 'fixture.zip',
});

it.each(['../body.pdf', 'a\\b.pdf', '', 'cover.pdf', 'я'.repeat(32768)])(
  'rejects unsafe, duplicate or oversized archive names before reading files (%#)',
  async name => {
    const plan = archivePlan();
    plan.entries[0].name = name;
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected fetch'));
    await expect(buildBookPackArchive(plan, new AbortController().signal, jest.fn())).rejects.toThrow('BOOK_PACK_NAME');
    expect(fetchMock).not.toHaveBeenCalled();
  },
);

it('stores UTF-8 filenames, binary data and valid CRCs across checksum batches', async () => {
  const plan = archivePlan();
  const data = [new Uint8Array(2 ** 21 + 7).map((_, i) => i % 251), fixtures[1], fixtures[2]];
  const names = ['Беларусь — 15×10 — страницы.pdf', 'Okładka 🗺️.pdf', 'Інструкція.pdf'];
  plan.entries = plan.entries.map(({ file }, i) => ({
    name: names[i],
    file: { ...file, bytes: data[i].length, sha256: createHash('sha256').update(data[i]).digest('hex') },
  }));
  plan.bytes = data.reduce((sum, bytes) => sum + bytes.length, 0);
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input =>
    new Response(data[plan.entries.findIndex(entry => entry.file.uri === input)]));
  const blob = await buildBookPackArchive(plan, new AbortController().signal, jest.fn());
  expect(blob.type).toBe('application/zip');
  const bytes = await blob.arrayBuffer();
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  expect(Object.keys(zip.files)).toEqual(names);
  const view = new DataView(bytes);
  let offset = 0;
  let central = view.getUint32(bytes.byteLength - 6, true);
  for (const [i, name] of names.entries()) {
    expect(view.getUint32(central, true)).toBe(0x02014b50);
    expect(view.getUint32(central + 42, true)).toBe(offset);
    expect(view.getUint32(offset, true)).toBe(0x04034b50);
    expect(view.getUint16(offset + 6, true) & 0x800).toBe(0x800);
    expect(view.getUint16(central + 8, true) & 0x800).toBe(0x800);
    expect(view.getUint16(offset + 8, true)).toBe(0);
    expect(view.getUint16(central + 10, true)).toBe(0);
    const decoded = await zip.file(name)!.async('uint8array');
    expect(Buffer.from(decoded).equals(Buffer.from(data[i]))).toBe(true);
    offset += 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true) + data[i].length;
    central += 46 + view.getUint16(central + 28, true) + view.getUint16(central + 30, true);
  }
  expect(central).toBe(bytes.byteLength - 22);
});

it('stops immediately when progress cancels and releases the generation lease', async () => {
  const controller = new AbortController();
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(fixtures[0]));
  const progress = jest.fn(() => controller.abort());
  await expect(buildBookPackArchive(archivePlan(), controller.signal, progress)).rejects.toMatchObject({ name: 'AbortError' });
  expect(progress).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await expect(withBookGeneration(async () => true)).resolves.toBe(true);
});

it('rejects a pack larger than the plan limit before fetching even when each entry fits', async () => {
  const plan = archivePlan();
  plan.entries = plan.entries.map(entry => ({ ...entry, file: { ...entry.file, bytes: 24 * 1024 * 1024 } }));
  plan.bytes = 72 * 1024 * 1024;
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected fetch'));
  await expect(buildBookPackArchive(plan, new AbortController().signal, jest.fn())).rejects.toThrow('BOOK_PACK_SIZE');
  expect(fetchMock).not.toHaveBeenCalled();
});
