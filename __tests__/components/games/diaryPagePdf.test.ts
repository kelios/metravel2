import {PDFDocument} from '@/services/book/readyBooks/pdfCoverVendor'
import {copyDiaryPage} from '@/components/games/diaryPagePdf.web'
import {DIARY_FILES} from '@/components/games/worksheetDigital'
it.each(['a4','a5'] as const)('copies selected source page and cover exactly, one page in %s',async format=>{
 const {width,height}=DIARY_FILES[format]
 const source=await PDFDocument.create()
 for(let i=0;i<10;i++){const page=source.addPage([width,height]);page.setCropBox(i,0,width-i,height)}
 const bytes=await source.save()
 const cover=await PDFDocument.load(await copyDiaryPage(bytes,format,0))
 const selected=await PDFDocument.load(await copyDiaryPage(bytes,format,7))
 expect(cover.getPageCount()).toBe(1);expect(selected.getPageCount()).toBe(1)
 expect(cover.getPage(0).getCropBox().x).toBe(0)
 expect(selected.getPage(0).getCropBox().x).toBe(7)
 expect(selected.getPage(0).getWidth()).toBeCloseTo(width)
 await expect(copyDiaryPage(bytes,format,10)).rejects.toThrow()
})
