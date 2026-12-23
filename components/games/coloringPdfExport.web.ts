import {getAuthSessionGeneration,useAuthStore} from '@/stores/authStore'
import {getSessionWriteMark} from '@/utils/authTokenStore'
import {buildGameOwnerKey} from '@/stores/gameProgressStore'

/** Actual auth scope, not the last rendered owner prop. Account switches can
 * happen before React unmounts the old canvas. */
export function captureColoringExportScope(owner:string):()=>boolean{
 const generation=getAuthSessionGeneration(),mark=getSessionWriteMark()
 return ()=>buildGameOwnerKey(useAuthStore.getState())===owner&&
   getAuthSessionGeneration()===generation&&getSessionWriteMark()===mark
}

/** Guard every async stage, especially the final browser download side effect. */
export async function exportColoringPdf({
 current,readPng,loadBuilder,download,
}:{
 current:()=>boolean
 readPng:()=>Promise<Blob>
 loadBuilder:()=>Promise<(bytes:Uint8Array)=>Promise<Uint8Array>>
 download:(bytes:Uint8Array)=>boolean
}):Promise<boolean>{
 if(!current())return false
 const png=await readPng()
 if(!current())return false
 const bytes=new Uint8Array(await png.arrayBuffer())
 if(!current())return false
 const build=await loadBuilder()
 if(!current())return false
 const pdf=await build(bytes)
 if(!current())return false
 if(!download(pdf))throw new Error('PDF download unavailable')
 return true
}
