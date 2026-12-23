import {captureColoringExportScope,exportColoringPdf} from '@/components/games/coloringPdfExport.web'
import {useAuthStore} from '@/stores/authStore'

it('suppresses a deferred old-owner PDF download even before component cleanup (#4788)',async()=>{
 const original=useAuthStore.getState()
 try{
  useAuthStore.setState({authReady:true,isAuthenticated:true,userId:'1'})
  const current=captureColoringExportScope('u1')
  let resolve!: (bytes:Uint8Array)=>void
  let started!:()=>void
  const building=new Promise<void>(r=>{started=r})
  const download=jest.fn(()=>true)
  const pending=exportColoringPdf({
   current,readPng:async()=>({arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer} as Blob),
   loadBuilder:async()=>()=>{started();return new Promise<Uint8Array>(r=>{resolve=r})},
   download,
  })
  await building
  // Deliberately leave the old component/callback mounted: actual auth already changed.
  useAuthStore.setState({authReady:true,isAuthenticated:true,userId:'2'})
  resolve(new Uint8Array([4,5]))
  await expect(pending).resolves.toBe(false)
  expect(download).not.toHaveBeenCalled()
 }finally{useAuthStore.setState(original)}
})
it('does not start a PDF builder when ownership changes during its lazy import',async()=>{
 let alive=true,release!: (build:(bytes:Uint8Array)=>Promise<Uint8Array>)=>void,requested!:()=>void
 const loading=new Promise<void>(r=>{requested=r})
 const build=jest.fn(async()=>new Uint8Array([4,5]))
 const download=jest.fn(()=>true)
 const pending=exportColoringPdf({
  current:()=>alive,readPng:async()=>({arrayBuffer:async()=>new Uint8Array([1]).buffer} as Blob),
  loadBuilder:()=>{requested();return new Promise(r=>{release=r})},download,
 })
 await loading;alive=false;release(build)
 await expect(pending).resolves.toBe(false)
 expect(build).not.toHaveBeenCalled();expect(download).not.toHaveBeenCalled()
})

it('rejects same-owner old generation PDFs and allows an explicit new session export (#4788)', async () => {
 const original=useAuthStore.getState()
 try{
  useAuthStore.setState({authReady:true,isAuthenticated:true,userId:'1'})
  const old=captureColoringExportScope('u1')
  let resolve!: (bytes:Uint8Array)=>void
  let started!:()=>void
  const building=new Promise<void>(r=>{started=r})
  const download=jest.fn(()=>true)
  const readPng=async()=>({arrayBuffer:async()=>new Uint8Array([1]).buffer} as Blob)
  const pending=exportColoringPdf({current:old,readPng,loadBuilder:async()=>()=>{started();return new Promise<Uint8Array>(r=>{resolve=r})},download})
  await building
  useAuthStore.getState().applyConfirmedAccountSession({userId:'1',userName:'Synthetic'})
  expect(old()).toBe(false)
  const current=captureColoringExportScope('u1')
  resolve(new Uint8Array([1]))
  await expect(pending).resolves.toBe(false)
  expect(download).not.toHaveBeenCalled()
  await expect(exportColoringPdf({current,readPng,loadBuilder:async()=>async()=>new Uint8Array([2]),download})).resolves.toBe(true)
  expect(download).toHaveBeenCalledTimes(1)
 }finally{useAuthStore.setState(original)}
})
