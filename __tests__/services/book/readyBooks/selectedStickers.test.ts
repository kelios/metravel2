import current from '@/data/travelBooks/manifest.json'
import type {PublishedBook} from '@/services/book/readyBooks/publication'
import {selectedStickerPlan,verifiedStickerArtifact} from '@/services/book/readyBooks/selectedStickerPlan'
import {buildSelectedStickerPdf} from '@/services/book/readyBooks/selectedStickers.web'

const by=current.books.find(item=>item.id==='belarus-memory') as unknown as PublishedBook
const pl=current.books.find(item=>item.id==='poland-memory') as unknown as PublishedBook

it('pins the two inspected editions and both variants/profiles, preserving exact source and compact destination cells',()=>{
  for(const book of [by,pl])for(const profile of ['album-a5','pocket-150x100'])for(const variant of ['color','no-background'] as const){
    const plan=selectedStickerPlan(book,profile,variant,[book.stops[4].id,book.stops[0].id])
    expect(plan.artifact.pageCount).toBe(2)
    expect(plan.placements.map(p=>p.source.stopId)).toEqual([book.stops[0].id,book.stops[4].id])
    expect(plan.placements.map(p=>p.source.xMm)).toEqual([11.5,163.5])
    expect(plan.placements.map(p=>p.destination.xMm)).toEqual([11.5,49.5])
    expect(plan.placements.every(p=>p.source.widthMm===35&&p.destination.heightMm===35)).toBe(true)
  }
})
it('refuses unknown selections, duplicate ids, changed edition order/title or source identity',()=>{
  expect(()=>selectedStickerPlan(by,'album-a5','color',[])).toThrow()
  expect(()=>selectedStickerPlan(by,'album-a5','color',['unknown'])).toThrow()
  expect(()=>selectedStickerPlan(by,'album-a5','color',[by.stops[0].id,by.stops[0].id])).toThrow()
  expect(verifiedStickerArtifact({...by,revision:'future'},'album-a5','color')).toBeNull()
  const changed=structuredClone(by)
  changed.stops.reverse()
  expect(verifiedStickerArtifact(changed,'album-a5','color')).toBeNull()
  const title=structuredClone(by)
  title.stops[0].title='Changed source label'
  expect(verifiedStickerArtifact(title,'album-a5','color')).toBeNull()
  const file=structuredClone(by)
  file.artifacts.find(a=>a.profileId==='album-a5'&&a.purpose==='stickers'&&a.variant==='color')!.sha256='a'.repeat(64)
  expect(verifiedStickerArtifact(file,'album-a5','color')).toBeNull()
})
it('refuses cancelled jobs before any public artifact fetch',async()=>{
  const controller=new AbortController();controller.abort()
  const fetchSpy=jest.spyOn(global,'fetch')
  try{
    await expect(buildSelectedStickerPdf(by,'album-a5','color',[by.stops[0].id],controller.signal)).rejects.toMatchObject({name:'AbortError'})
    expect(fetchSpy).not.toHaveBeenCalled()
  }finally{fetchSpy.mockRestore()}
})

it.each([
  {ok:true,type:'text/html',length:null},
  {ok:true,type:'application/pdf',length:'999999999'},
  {ok:false,type:'application/pdf',length:null},
])('cancels the rejected network body without reading it: %s',async({ok,type,length})=>{
  const cancel=jest.fn(async()=>undefined),getReader=jest.fn()
  const response={ok,body:{cancel,getReader},headers:{get:(key:string)=>key==='content-type'?type:length}} as unknown as Response
  const fetchSpy=jest.spyOn(global,'fetch').mockResolvedValueOnce(response)
  try{
    await expect(buildSelectedStickerPdf(by,'album-a5','color',[by.stops[0].id],new AbortController().signal)).rejects.toThrow()
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(getReader).not.toHaveBeenCalled()
  }finally{fetchSpy.mockRestore()}
})
