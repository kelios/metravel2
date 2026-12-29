/** @jest-environment node */
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {webcrypto} from 'node:crypto';
import ts from 'typescript';
import {Duplex,PDFArray,PDFDict,PDFDocument,PDFName,PDFRawStream,PrintScaling,StandardFonts,decodePDFRawStream} from '@cantoo/pdf-lib';
import {createPersonalizedCoverPdf} from '@/services/book/readyBooks/coverText';
import {coverTextGeometry} from '@/services/book/readyBooks/render/coverGeometry';
import {assembleSewnCoverPdf,sewnCoverLayout,sewnCoverPaper} from '@/services/book/readyBooks/sewnCover';
import {publishedFixture} from './publicationFixtures';

const cryptoDescriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto');
beforeAll(()=>Object.defineProperty(globalThis,'crypto',{configurable:true,value:{subtle:{
  digest(algorithm:string,bytes:BufferSource){
    const view=ArrayBuffer.isView(bytes)?new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength):new Uint8Array(bytes);
    return webcrypto.subtle.digest(algorithm,Buffer.from(Array.from(view)));
  },
}}}));
afterAll(()=>{if(cryptoDescriptor)Object.defineProperty(globalThis,'crypto',cryptoDescriptor);else Reflect.deleteProperty(globalThis,'crypto');});
const pt=(mm:number)=>mm*72/25.4;
const fontBytes=new Uint8Array(readFileSync(path.resolve('data/travelBooks/assets/fonts/marckscript/MarckScript-Regular.ttf')));

async function sides(count=4,widthMm=148) {
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
  for(let index=0;index<count;index++)pdf.addPage([pt(widthMm),pt(210)]).drawText('SIDE',{x:20,y:20+index,font,size:10});
  return pdf.save({useObjectStreams:false});
}
const decode=(stream:PDFRawStream)=>Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
/** What each face draws, left to right: the horizontal shift in points and the embedded side's own stream. */
function placements(pdf:PDFDocument,face:number) {
  const page=pdf.getPage(face),forms=page.node.Resources()!.lookup(PDFName.of('XObject'),PDFDict);
  const contents=page.node.Contents(),streams=contents instanceof PDFArray?contents.asArray().map(ref=>pdf.context.lookup(ref)):[contents];
  const content=streams.map(stream=>decode(stream as PDFRawStream)).join('\n');
  return Array.from(content.matchAll(/(?:^|\n)q\n((?:(?!\nQ)[\s\S])*?)\/(\S+) Do/g),([,matrices,name])=>{
    const all=Array.from(matrices.matchAll(/([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) cm/g),match=>match.slice(1).map(Number));
    return {
      x:all.reduce((sum,matrix)=>sum+matrix[4],0),y:all.reduce((sum,matrix)=>sum+matrix[5],0),
      scale:[all.reduce((value,matrix)=>value*matrix[0],1),all.reduce((value,matrix)=>value*matrix[3],1)],
      source:decode(forms.lookup(PDFName.of(name),PDFRawStream)),
    };
  });
}

// Body sides of the 12 published editions and the spines approved in #5384.
it.each([[52,8],[54,8],[68,10],[78,11],[88,12]])('derives the approved spine from %i sewn A4 sides: %i mm',(pageCount,spineMm)=>{
  const book=publishedFixture();
  book.artifacts.find(file=>file.purpose==='home-sewn')!.pageCount=pageCount;
  expect(sewnCoverLayout(book,'album-a5')).toEqual({pageMm:[148,210],spineMm,widthMm:296+spineMm,heightMm:210});
});
it('has no sewn cover for the compact size or without a published sewn body',()=>{
  const book=publishedFixture();
  expect(sewnCoverLayout(book,'pocket-150x100')).toBeNull();
  expect(sewnCoverLayout({...book,artifacts:book.artifacts.filter(file=>file.purpose!=='home-sewn')},'album-a5')).toBeNull();
});
it('uses the paper of the edition for the spine',()=>{
  expect(sewnCoverPaper('graphic')).toBe('#ffffff');
  for(const style of [undefined,'photo','fantasy'] as const)expect(sewnCoverPaper(style)).toBe('#fffefa');
});
it('places sides 4 | spine | 1 outside and 2 | spine | 3 inside at 100 % and keeps the inscription on the front',async()=>{
  const {textRegion}=coverTextGeometry({id:'album-a5',widthMm:148,heightMm:210,bleedMm:0});
  const templateBytes=await sides();
  const coverBytes=await createPersonalizedCoverPdf({templateBytes,fontBytes,text:'Мой дневник',maxCharacters:120,textRegion,expectedPageCount:4,widthMm:148,heightMm:210});
  const layout={pageMm:[148,210] as [number,number],spineMm:8,widthMm:304,heightMm:210};
  const result=await PDFDocument.load(await assembleSewnCoverPdf({coverBytes,layout,paperHex:'#fffefa'}),{updateMetadata:false});
  expect(result.getPageCount()).toBe(2);
  for(const page of result.getPages()) {
    const box=page.getMediaBox();
    expect(box.width).toBeCloseTo(pt(304),3);
    expect(box.height).toBeCloseTo(pt(210),3);
    expect(page.getRotation().angle).toBe(0);
  }
  const faces=[placements(result,0),placements(result,1)];
  const side=(source:string)=>Number(/1 0 0 1 20 (\d+) Tm/.exec(source)![1])-20+1;
  expect(faces.map(face=>face.map(item=>side(item.source)))).toEqual([[4,1],[2,3]]);
  for(const face of faces) {
    expect(face[0].x).toBeCloseTo(0,3);
    // The second fold: 148 mm of the page plus the 8 mm spine.
    expect(face[1].x).toBeCloseTo(pt(156),3);
    for(const item of face){expect(item.y).toBeCloseTo(0,3);expect(item.scale).toEqual([1,1]);}
  }
  // Only side 1 carries the handwritten line; the back and the inner sides stay as published.
  expect(faces.flat().map(item=>/<[A-Fa-f\d]+>\s*Tj[\s\S]*<[A-Fa-f\d]+>\s*Tj/.test(item.source))).toEqual([false,true,false,false]);
  const preferences=result.catalog.getViewerPreferences()!;
  expect(preferences.getPrintScaling()).toBe(PrintScaling.None);
  expect(preferences.getDuplex()).toBe(Duplex.DuplexFlipShortEdge);
});
it('rejects a cover that is not four A5 sides instead of printing a wrong wrap',async()=>{
  const layout={pageMm:[148,210] as [number,number],spineMm:8,widthMm:304,heightMm:210};
  for(const coverBytes of [await sides(2),await sides(4,150)])await expect(assembleSewnCoverPdf({coverBytes,layout,paperHex:'#fffefa'})).rejects.toThrow('COVER_TEMPLATE_INVALID');
});
it('gives the same wrap with the standalone PDF vendor shipped to the browser',async()=>{
  // Metro replaces the package entry of pdfCoverVendor with this distribution (#5275).
  const vendorPath=path.resolve(path.dirname(require.resolve('@cantoo/pdf-lib')),'../dist/pdf-lib.esm.min.js');
  const js=ts.transpileModule(readFileSync(vendorPath,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const vendor:Record<string,unknown>={};
  new Function('exports','require',js)(vendor,()=>{throw new Error('Standalone PDF vendor retained a dependency');});
  const input={coverBytes:await sides(),layout:{pageMm:[148,210] as [number,number],spineMm:12,widthMm:308,heightMm:210},paperHex:'#ffffff'};
  const regular=await assembleSewnCoverPdf(input);
  await jest.isolateModulesAsync(async()=>{
    jest.doMock('@/services/book/readyBooks/pdfCoverVendor',()=>vendor);
    const browser=await import('@/services/book/readyBooks/sewnCover');
    expect(Buffer.from(await browser.assembleSewnCoverPdf(input)).equals(Buffer.from(regular))).toBe(true);
  });
  jest.dontMock('@/services/book/readyBooks/pdfCoverVendor');
});
