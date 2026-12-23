import type { PublishedBook } from './publication'
import { bookPreview } from './preview'

const MAX_PAGES=200
const MAX_INPUT_BYTES=16*1024*1024
const MAX_PAGE_BYTES=1024*1024
const MAX_OUTPUT_BYTES=32*1024*1024
const MAX_DECODE_SIDE=4096
const MAX_DECODE_PIXELS=12_000_000
const MAX_SCREEN_SIDE=1500
export const SCREEN_PDF_TIMEOUT_MS=180_000
const MM=72/25.4
type Asset={url:string;bytes:number;sha256:string}
export class ScreenPdfError extends Error {
  constructor(readonly code:'source'|'size'|'browser'|'timeout'){super(code);this.name='ScreenPdfError'}
}
const check=(signal:AbortSignal,deadline:number)=>{
  if(signal.aborted)throw new DOMException('Aborted','AbortError')
  if(performance.now()>=deadline)throw new ScreenPdfError('timeout')
}
export function screenPdfPlan(book:PublishedBook,profileId:string){
  const profile=book.profiles.find(p=>p.id===profileId)
  const original=book.artifacts.find(a=>a.profileId===profileId&&a.purpose==='read'&&a.component==='body')
  if(!profile||!original||!Number.isSafeInteger(original.bytes)||original.bytes<1||!Number.isSafeInteger(original.pageCount)||original.pageCount<1||original.pageCount>MAX_PAGES||original.pageCount!==book.bodyPageCount)
    throw new ScreenPdfError('source')
  const preview=bookPreview(book,profileId,'body')
  if(preview.pages.length!==original.pageCount)throw new ScreenPdfError('source')
  let inputBytes=0
  const assets=preview.pages.map((page,index):Asset=>{
    const url=new URL(page.uri,'https://metravel.by').href
    const expected=`https://metravel.by/travel-books/${book.id}/${book.revision}/${profileId}/preview-body-${index+1}.webp`
    if(url!==expected||page.number!==index+1||!Number.isSafeInteger(page.bytes)||page.bytes<1||page.bytes>MAX_PAGE_BYTES||!/^[a-f0-9]{64}$/.test(page.sha256))
      throw new ScreenPdfError('source')
    inputBytes+=page.bytes
    return {url,bytes:page.bytes,sha256:page.sha256}
  })
  // No reason to fetch a preview set already larger than the original read PDF.
  if(inputBytes>MAX_INPUT_BYTES||inputBytes>=original.bytes)throw new ScreenPdfError('size')
  if(![profile.widthMm,profile.heightMm].every(n=>Number.isFinite(n)&&n>0&&n<=300))throw new ScreenPdfError('source')
  return {assets,original,inputBytes,width:profile.widthMm*MM,height:profile.heightMm*MM}
}
const fourCC=(bytes:Uint8Array,offset:number)=>String.fromCharCode(...bytes.subarray(offset,offset+4))
const u24=(bytes:Uint8Array,offset:number)=>bytes[offset]|bytes[offset+1]<<8|bytes[offset+2]<<16
/** Bounded static WebP header before decode. No animation or oversized pixels. */
export function screenWebpDimensions(bytes:Uint8Array):{width:number;height:number}{
  if(bytes.length<20||fourCC(bytes,0)!=='RIFF'||fourCC(bytes,8)!=='WEBP')throw new ScreenPdfError('source')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(view.getUint32(4,true)+8!==bytes.length)throw new ScreenPdfError('source')
  let dimensions:{width:number;height:number}|undefined, image:{width:number;height:number}|undefined
  for(let offset=12;offset+8<=bytes.length;){
    const type=fourCC(bytes,offset),size=view.getUint32(offset+4,true),start=offset+8,end=start+size
    if(end>bytes.length)throw new ScreenPdfError('source')
    if(type==='ANIM'||type==='ANMF')throw new ScreenPdfError('source')
    if(type==='VP8X'){
      if(size!==10||(bytes[start]&2)!==0)throw new ScreenPdfError('source')
      dimensions={width:1+u24(bytes,start+4),height:1+u24(bytes,start+7)}
    }else if(type==='VP8 '){
      if(size<10||bytes[start+3]!==0x9d||bytes[start+4]!==1||bytes[start+5]!==0x2a)throw new ScreenPdfError('source')
      image={width:view.getUint16(start+6,true)&0x3fff,height:view.getUint16(start+8,true)&0x3fff}
    }else if(type==='VP8L'){
      if(size<5||bytes[start]!==0x2f)throw new ScreenPdfError('source')
      image={width:1+(bytes[start+1]|(bytes[start+2]&63)<<8),height:1+((bytes[start+2]>>6)|bytes[start+3]<<2|(bytes[start+4]&15)<<10)}
    }
    offset=end+(size&1)
  }
  if(!image||dimensions&&(dimensions.width!==image.width||dimensions.height!==image.height)||image.width<1||image.height<1||image.width>MAX_DECODE_SIDE||image.height>MAX_DECODE_SIDE||image.width*image.height>MAX_DECODE_PIXELS)
    throw new ScreenPdfError('source')
  return image
}
async function verifiedPage(asset:Asset,signal:AbortSignal,deadline:number){
  check(signal,deadline)
  const response=await fetch(asset.url,{credentials:'omit',signal,redirect:'error',referrerPolicy:'no-referrer'})
  const length=response.headers.get('content-length')
  if(!response.ok||response.url!==asset.url||response.headers.get('content-type')?.split(';')[0].trim()!=='image/webp'||!response.body||(length!==null&&Number(length)!==asset.bytes)){
    await response.body?.cancel().catch(()=>undefined);throw new ScreenPdfError('source')
  }
  const bytes=new Uint8Array(asset.bytes),reader=response.body.getReader()
  let offset=0
  try{
    while(true){
      check(signal,deadline)
      const {done,value}=await reader.read()
      check(signal,deadline)
      if(done)break
      if(offset+value.length>bytes.length)throw new ScreenPdfError('source')
      bytes.set(value,offset);offset+=value.length
    }
  }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
  if(offset!==bytes.length)throw new ScreenPdfError('source')
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==asset.sha256)throw new ScreenPdfError('source')
  check(signal,deadline)
  return bytes
}
async function decodePage(blob:Blob,signal:AbortSignal){
  if(typeof createImageBitmap==='function'){
    const bitmap=await createImageBitmap(blob)
    return {image:bitmap,width:bitmap.width,height:bitmap.height,release:()=>bitmap.close()}
  }
  // Older Safari lacks createImageBitmap; decoding an already verified local
  // Blob URL does not make another HTTP request.
  if(typeof Image!=='function')throw new ScreenPdfError('browser')
  const url=URL.createObjectURL(blob)
  const image=new Image()
  try{
    await new Promise<void>((resolve,reject)=>{
      const cleanup=()=>{image.onload=null;image.onerror=null;signal.removeEventListener('abort',abort)}
      const abort=()=>{cleanup();reject(new DOMException('Aborted','AbortError'))}
      image.onload=()=>{cleanup();resolve()}
      image.onerror=()=>{cleanup();reject(new ScreenPdfError('browser'))}
      signal.addEventListener('abort',abort,{once:true})
      if(signal.aborted){abort();return}
      image.src=url
    })
    return {image,width:image.naturalWidth,height:image.naturalHeight,release:()=>URL.revokeObjectURL(url)}
  }catch(error){URL.revokeObjectURL(url);throw error}
}
async function toJpeg(bytes:Uint8Array,signal:AbortSignal,deadline:number){
  const dimensions=screenWebpDimensions(bytes)
  const decoded=await decodePage(new Blob([bytes.slice().buffer],{type:'image/webp'}),signal)
  const canvas=document.createElement('canvas')
  try{
    check(signal,deadline)
    if(decoded.width!==dimensions.width||decoded.height!==dimensions.height)throw new ScreenPdfError('source')
    const scale=Math.min(1,MAX_SCREEN_SIDE/Math.max(decoded.width,decoded.height))
    canvas.width=Math.max(1,Math.round(decoded.width*scale));canvas.height=Math.max(1,Math.round(decoded.height*scale))
    const context=canvas.getContext('2d',{alpha:false})
    if(!context)throw new ScreenPdfError('browser')
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height)
    context.drawImage(decoded.image,0,0,canvas.width,canvas.height)
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.78))
    check(signal,deadline)
    if(!blob||blob.type!=='image/jpeg'||blob.size>MAX_PAGE_BYTES)throw new ScreenPdfError('size')
    return new Uint8Array(await blob.arrayBuffer())
  }finally{decoded.release();canvas.width=0;canvas.height=0}
}
export function ensureSmallerScreenPdf(bytes:Uint8Array,originalBytes:number){
  if(!bytes.length||bytes.length>=originalBytes||bytes.length>MAX_OUTPUT_BYTES)throw new ScreenPdfError('size')
  return bytes
}
/** Explicit local screen-only raster derivative: exact source page order/count;
 * never the printable original and never automatic download. */
export async function buildScreenPdf(book:PublishedBook,profileId:string,signal:AbortSignal,onProgress:(done:number,total:number)=>void,deadline=performance.now()+SCREEN_PDF_TIMEOUT_MS){
  const plan=screenPdfPlan(book,profileId)
  check(signal,deadline)
  if(typeof globalThis.crypto?.subtle?.digest!=='function'||typeof document==='undefined')throw new ScreenPdfError('browser')
  const {PDFDocument}=await import('./pdfCoverVendor')
  check(signal,deadline)
  const pdf=await PDFDocument.create()
  pdf.setTitle(book.title);pdf.setLanguage(book.contentLocale)
  let encodedBytes=0
  for(const [index,asset] of plan.assets.entries()){
    const source=await verifiedPage(asset,signal,deadline)
    const jpeg=await toJpeg(source,signal,deadline)
    check(signal,deadline)
    encodedBytes+=jpeg.length
    if(encodedBytes>=Math.min(MAX_OUTPUT_BYTES,plan.original.bytes))throw new ScreenPdfError('size')
    const image=await pdf.embedJpg(jpeg)
    check(signal,deadline)
    const page=pdf.addPage([plan.width,plan.height])
    const scale=Math.min(plan.width/image.width,plan.height/image.height)
    const width=image.width*scale,height=image.height*scale
    page.drawImage(image,{x:(plan.width-width)/2,y:(plan.height-height)/2,width,height})
    onProgress(index+1,plan.assets.length)
    // Let queued Cancel/blur events run between CPU-bound stages.
    await new Promise<void>(resolve=>setTimeout(resolve,0))
    check(signal,deadline)
  }
  if(pdf.getPageCount()!==plan.original.pageCount)throw new ScreenPdfError('source')
  const output=await pdf.save()
  await new Promise<void>(resolve=>setTimeout(resolve,0))
  check(signal,deadline)
  return ensureSmallerScreenPdf(output,plan.original.bytes)
}
