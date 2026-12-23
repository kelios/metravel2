const A4=[595.28,841.89] as const
const MARGIN=36
const PNG_SIGNATURE=[137,80,78,71,13,10,26,10]
/** Runs only on explicit export. Embeds the current local PNG without uploading it. */
export async function buildColoredDrawingPdf(png:Uint8Array):Promise<Uint8Array>{
 if(png.length<PNG_SIGNATURE.length||png.length>4*1024*1024||
  PNG_SIGNATURE.some((byte,i)=>png[i]!==byte))throw new Error('Invalid local PNG')
 const {PDFDocument}=await import('@/services/book/readyBooks/pdfCoverVendor')
 const pdf=await PDFDocument.create()
 const image=await pdf.embedPng(png)
 if(image.width<1||image.height<1||image.width>720||image.height>720)throw new Error('Invalid drawing size')
 const page=pdf.addPage([A4[0],A4[1]])
 const scale=Math.min((A4[0]-MARGIN*2)/image.width,(A4[1]-MARGIN*2)/image.height)
 const width=image.width*scale,height=image.height*scale
 page.drawImage(image,{x:(A4[0]-width)/2,y:(A4[1]-height)/2,width,height})
 return pdf.save()
}
