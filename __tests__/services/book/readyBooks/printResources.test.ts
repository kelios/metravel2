import {createHash} from 'node:crypto';
import providerData from '@/data/travelBooks/providers.json';
import { assertBookPrintResource, loadCurrentPrintDirectory } from '@/services/book/readyBooks/printResources';
import {publishedFixture} from './publicationFixtures';

const originalFetch=global.fetch;
const subtle=Object.getOwnPropertyDescriptor(global.crypto,'subtle');
const payload=Buffer.from(JSON.stringify(providerData));
const sha256=createHash('sha256').update(payload).digest('hex');
const resourceBook=()=>{
  const book=publishedFixture();
  book.printDirectory={mime:'application/json',uri:`https://metravel.by/travel-books/${book.id}/${book.revision}/providers.json`,bytes:payload.length,sha256};
  return book;
};
it('loads current walk-in information separately from immutable book resources without a request',async()=>{
  global.fetch=jest.fn();
  await expect(loadCurrentPrintDirectory()).resolves.toEqual(providerData);
  expect(global.fetch).not.toHaveBeenCalled();
});
beforeEach(()=>{
  Object.defineProperty(global.crypto,'subtle',{configurable:true,value:{digest:jest.fn().mockResolvedValue(Uint8Array.from(Buffer.from(sha256,'hex')).buffer)}});
  global.fetch=jest.fn().mockResolvedValue({ok:true,arrayBuffer:async()=>Uint8Array.from(payload).buffer});
});
afterEach(()=>{
  global.fetch=originalFetch;
  if(subtle)Object.defineProperty(global.crypto,'subtle',subtle);
  else Reflect.deleteProperty(global.crypto,'subtle');
});

it('checks document MIME and immutable URL shape before opening',()=>{
  const book=resourceBook(),file=book.printDirectory!;
  expect(()=>assertBookPrintResource(book,{...file,uri:file.uri+'?other=1'})).toThrow();
  expect(()=>assertBookPrintResource(book,{...file,mime:'text/html'})).toThrow();
});
