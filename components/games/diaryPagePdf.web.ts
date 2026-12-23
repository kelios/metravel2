import {DIARY_FILES} from './worksheetDigital'
import type {WorksheetFormat} from './gameWorksheet'

/** Actual page copy, not screenshot/reconstruction; preserves original paper size and graphics. */
export async function copyDiaryPage(bytes:Uint8Array,format:WorksheetFormat,index:number):Promise<Uint8Array>{
 if(!Number.isInteger(index)||index<0||index>=10)throw new Error('Invalid diary page')
 const {PDFDocument}=await import('@/services/book/readyBooks/pdfCoverVendor')
 const original=await PDFDocument.load(bytes,{updateMetadata:false})
 if(original.getPageCount()!==10)throw new Error('Diary revision mismatch')
 const size=original.getPage(index).getSize(), expected=DIARY_FILES[format]
 if(Math.abs(size.width-expected.width)>1||Math.abs(size.height-expected.height)>1)throw new Error('Diary paper mismatch')
 const result=await PDFDocument.create()
 const [page]=await result.copyPages(original,[index])
 result.addPage(page)
 return result.save()
}
export async function downloadDiaryPage(format:WorksheetFormat,index:number,signal:AbortSignal):Promise<Uint8Array>{
 if(!Number.isInteger(index)||index<0||index>=10||signal.aborted)throw new Error('Invalid diary operation')
 const file=DIARY_FILES[format]
 const response=await fetch(file.url,{signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
 const size=response.headers.get('content-length')
 if(!response.ok||response.url!==file.url||response.headers.get('content-type')?.split(';')[0]!=='application/pdf'||
    (size!==null&&Number(size)!==file.bytes)||!response.body){
  await response.body?.cancel().catch(()=>undefined);throw new Error('Diary source changed')
 }
 const bytes=new Uint8Array(file.bytes)
 const reader=response.body.getReader()
 let offset=0
 try{
  for(;;){
   const {done,value}=await reader.read()
   if(signal.aborted)throw new Error('Cancelled')
   if(done)break
   if(offset+value.length>bytes.length)throw new Error('Diary source changed')
   bytes.set(value,offset);offset+=value.length
  }
 }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
 if(offset!==file.bytes||signal.aborted)throw new Error('Diary source changed')
 const digest=await crypto.subtle.digest('SHA-256',bytes.buffer)
 const hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')
 if(hash!==file.sha||signal.aborted)throw new Error('Diary revision mismatch')
 const pdf=await copyDiaryPage(bytes,format,index)
 if(signal.aborted)throw new Error('Cancelled')
 return pdf
}
