import {buildColoredDrawingPdf} from '@/components/games/coloredDrawingPdf.web'
import {PDFDocument} from '@/services/book/readyBooks/pdfCoverVendor'
import {deflateSync} from 'zlib'
function chunk(name:string,data:Buffer){
 const type=Buffer.from(name)
 let crc=0xffffffff
 for(const byte of Buffer.concat([type,data])){
  crc^=byte
  for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
 }
 const length=Buffer.alloc(4),checksum=Buffer.alloc(4)
 length.writeUInt32BE(data.length);checksum.writeUInt32BE((crc^0xffffffff)>>>0)
 return Buffer.concat([length,type,data,checksum])
}
function redPng(){
 const header=Buffer.alloc(13)
 header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);header[8]=8;header[9]=2
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.from([0,255,0,0]))),chunk('IEND',Buffer.alloc(0))])
}
it('generates one real A4 page embedding local RGB pixels without a source PDF',async()=>{
 const bytes=await buildColoredDrawingPdf(redPng())
 const doc=await PDFDocument.load(bytes)
 expect(doc.getPageCount()).toBe(1)
 expect(doc.getPage(0).getWidth()).toBeCloseTo(595.28)
 expect(doc.getPage(0).getHeight()).toBeCloseTo(841.89)
 expect(Buffer.from(bytes).toString('latin1')).toContain('/Subtype /Image')
})
it('rejects invalid PNG bytes',async()=>{await expect(buildColoredDrawingPdf(new Uint8Array([0,1,2]))).rejects.toThrow()})
