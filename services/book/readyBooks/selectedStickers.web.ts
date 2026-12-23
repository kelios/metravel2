import type {PublishedBook, PublishedArtifact} from './publication'
import type {StickerVariant} from './stickers'
import {selectedStickerPlan,SELECTED_STICKERS_TIMEOUT_MS} from './selectedStickerPlan'

const MM=72/25.4
const A4={width:210*MM,height:297*MM}
const MAX_OUTPUT_BYTES=32*1024*1024
// The actual source contour has a 0.3pt stroke centered on the measured
// 35mm square. Preserve both stroke halves; the neighboring cell is >=2mm away.
const CLIP_MARGIN_PT=0.3

const check=(signal:AbortSignal,deadline:number)=>{
  if(signal.aborted)throw new DOMException('Aborted','AbortError')
  if(performance.now()>=deadline)throw new Error('STICKER_TIMEOUT')
}

async function sourceBytes(file:PublishedArtifact,signal:AbortSignal,deadline:number):Promise<Uint8Array<ArrayBuffer>>{
  check(signal,deadline)
  const response=await fetch(file.uri,{credentials:'omit',redirect:'error',signal})
  const body=response.body
  try{
    check(signal,deadline)
    if(!response.ok||!body||response.headers.get('content-type')?.split(';')[0].trim()!=='application/pdf')
      throw new Error('STICKER_SOURCE')
    const announced=response.headers.get('content-length')
    if(announced!==null&&Number(announced)!==file.bytes)throw new Error('STICKER_SIZE')
  }catch(error){
    // Refuse the body at the network boundary as well as the UI boundary.
    // Header/status failures must not leave the rejected download running.
    if(body)await body.cancel().catch(()=>undefined)
    throw error
  }
  if(!body)throw new Error('STICKER_SOURCE')
  const reader=body.getReader()
  const bytes=new Uint8Array(file.bytes)
  let length=0
  try{
    while(true){
      check(signal,deadline)
      const part=await reader.read()
      check(signal,deadline)
      if(part.done)break
      if(length+part.value.byteLength>bytes.length)throw new Error('STICKER_SIZE')
      bytes.set(part.value,length);length+=part.value.byteLength
    }
  }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
  if(length!==file.bytes)throw new Error('STICKER_SIZE')
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  check(signal,deadline)
  if(hash!==file.sha256)throw new Error('STICKER_HASH')
  return bytes
}

const near=(a:number,b:number)=>Number.isFinite(a)&&Math.abs(a-b)<0.02
/** Visible print composition, not a document redaction tool: the immutable
 * public source page is clipped into exact selected cells without resampling. */
export async function buildSelectedStickerPdf(book:PublishedBook,profileId:string,variant:StickerVariant,ids:readonly string[],signal:AbortSignal,deadline=performance.now()+SELECTED_STICKERS_TIMEOUT_MS){
  const plan=selectedStickerPlan(book,profileId,variant,ids)
  const bytes=await sourceBytes(plan.artifact,signal,deadline)
  const {PDFDocument}=await import('./pdfCoverVendor')
  check(signal,deadline)
  const source=await PDFDocument.load(bytes,{updateMetadata:false})
  check(signal,deadline)
  if(source.getPageCount()!==2)throw new Error('STICKER_SOURCE')
  const page=source.getPage(0)
  const media=page.getMediaBox(),crop=page.getCropBox()
  if(!near(media.x,0)||!near(media.y,0)||!near(media.width,A4.width)||!near(media.height,A4.height)
    ||!near(crop.x,0)||!near(crop.y,0)||!near(crop.width,A4.width)||!near(crop.height,A4.height)||page.getRotation().angle!==0)
    throw new Error('STICKER_GEOMETRY')
  const pdf=await PDFDocument.create()
  check(signal,deadline)
  const out=pdf.addPage([media.width,media.height])
  // Copy the original public title, 100% instruction and exact 50mm ruler.
  const headerHeight=26*MM
  const header={left:0,right:media.width,bottom:media.height-headerHeight,top:media.height}
  const boxes=[header,...plan.placements.map(({source:cell})=>({
    left:cell.xMm*MM-CLIP_MARGIN_PT,right:(cell.xMm+cell.widthMm)*MM+CLIP_MARGIN_PT,
    top:media.height-cell.yMm*MM+CLIP_MARGIN_PT,
    bottom:media.height-(cell.yMm+cell.heightMm)*MM-CLIP_MARGIN_PT,
  }))]
  // One embedPages call shares source page resources instead of repeatedly
  // loading/copying the same immutable PDF. The memories sheet is never drawn.
  const pieces=await pdf.embedPages(boxes.map(()=>page),boxes)
  check(signal,deadline)
  out.drawPage(pieces[0],{x:0,y:header.bottom,width:media.width,height:headerHeight})
  plan.placements.forEach(({destination},i)=>{
    check(signal,deadline)
    const piece=pieces[i+1]
    out.drawPage(piece,{x:destination.xMm*MM-CLIP_MARGIN_PT,
      y:media.height-(destination.yMm+destination.heightMm)*MM-CLIP_MARGIN_PT,
      width:piece.width,height:piece.height})
  })
  const output=await pdf.save()
  check(signal,deadline)
  if(!output.length||output.length>MAX_OUTPUT_BYTES)throw new Error('STICKER_OUTPUT')
  return output
}
