import current from '@/data/travelBooks/manifest.json'
import type {PublishedBook} from '@/services/book/readyBooks/publication'
import {buildScreenPdf,ensureSmallerScreenPdf,screenPdfPlan,screenWebpDimensions} from '@/services/book/readyBooks/screenPdf.web'

const book=current.books.find(item=>item.id==='belarus-photo-memory') as unknown as PublishedBook
it('uses only exact published body preview pages, original count and profile; fails closed on tampered metadata',()=>{
  const plan=screenPdfPlan(book,'album-a5')
  expect(plan.assets).toHaveLength(plan.original.pageCount)
  expect(plan.assets).toHaveLength(book.bodyPageCount)
  expect(plan.inputBytes).toBeLessThan(plan.original.bytes)
  expect(plan.assets.every(asset=>asset.url.endsWith('.webp'))).toBe(true)
  const changed=structuredClone(book)
  changed.preview.find(item=>item.profileId==='album-a5'&&item.component==='body')!.pages[0].uri='https://external.invalid/preview-body-1.webp'
  expect(()=>screenPdfPlan(changed,'album-a5')).toThrow()
  const wrongRevision=structuredClone(book)
  wrongRevision.preview.find(item=>item.profileId==='album-a5'&&item.component==='body')!.sourceSha256='0'.repeat(64)
  expect(()=>screenPdfPlan(wrongRevision,'album-a5')).toThrow()
})
it('strictly requires the actual generated PDF to be smaller than the original',()=>{
  expect(ensureSmallerScreenPdf(new Uint8Array(9),10)).toHaveLength(9)
  expect(()=>ensureSmallerScreenPdf(new Uint8Array(10),10)).toThrow()
  expect(()=>ensureSmallerScreenPdf(new Uint8Array(11),10)).toThrow()
})
it('bounds image decoder dimensions before browser decode (header fixture, not a decoded image)',()=>{
  const bytes=new Uint8Array(30)
  const view=new DataView(bytes.buffer)
  bytes.set([82,73,70,70],0);view.setUint32(4,22,true)
  bytes.set([87,69,66,80,86,80,56,32],8);view.setUint32(16,10,true)
  bytes.set([0,0,0,0x9d,1,0x2a],20);view.setUint16(26,800,true);view.setUint16(28,1100,true)
  expect(screenWebpDimensions(bytes)).toEqual({width:800,height:1100})
  view.setUint16(26,5000,true)
  expect(()=>screenWebpDimensions(bytes)).toThrow()
  expect(()=>screenWebpDimensions(bytes.subarray(0,20))).toThrow()
})
it('cannot start a cancelled generation or fetch any preview',async()=>{
  const controller=new AbortController();controller.abort()
  const fetchSpy=jest.spyOn(global,'fetch')
  try{
    await expect(buildScreenPdf(book,'album-a5',controller.signal,jest.fn())).rejects.toMatchObject({name:'AbortError'})
    expect(fetchSpy).not.toHaveBeenCalled()
  }finally{fetchSpy.mockRestore()}
})
