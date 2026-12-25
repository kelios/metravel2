import { uploadImage, type ImageUploadScope } from './misc'
import { normalizeMediaUrl } from '@/utils/mediaUrl'

export type PhotoUploadResponse =
  | { kind:'uploaded'; url:string; rawUrl:string }
  | { kind:'no-url' }
  | { kind:'error' }

const record=(value:unknown):Record<string,unknown>|null=>
  value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null

function validRemoteOrRelative(raw:string):boolean {
  if (/^[{["]/.test(raw)) return false
  if ([...raw].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) || /[<>]/.test(raw) || raw.startsWith('//') || raw.includes('\\')) return false
  if(/^https?:\/\//i.test(raw)) {
    try {const url=new URL(raw);return !url.username&&!url.password&&!!url.hostname&&url.pathname!=='/'}
    catch{return false}
  }
  // Existing backend aliases may be file paths/keys, not absolute URLs. They
  // must be path-like rather than an arbitrary 200 HTML/text error response.
  return !/^[a-z][a-z0-9+.-]*:/i.test(raw)&&!/[\s?#]/.test(raw)&&
    (raw.includes('/')||/\.[a-z0-9]+$/i.test(raw))&&!raw.split('/').includes('..')
}

/** The one response adapter for front/queued photo uploads. A 2xx without
 * an address is not remote success; malformed or explicitly failed payloads
 * must not be interpreted as a path or automatically POSTed again. */
export function adaptPhotoUploadResponse(input:unknown):PhotoUploadResponse {
  const root=record(input)
  if(!root||root.ok===false||root.success===false)return {kind:'error'}
  const nested=record(root.data)
  if(nested?.ok===false||nested?.success===false)return {kind:'error'}
  for(const candidate of [root.url,nested?.url,root.path,root.file_url]) {
    if(candidate==null||candidate==='')continue
    if(typeof candidate!=='string')return {kind:'error'}
    const rawUrl=candidate.trim()
    if(!rawUrl)continue
    if(!validRemoteOrRelative(rawUrl))return {kind:'error'}
    try {
      const url=normalizeMediaUrl(rawUrl)
      return url&&validRemoteOrRelative(url)?{kind:'uploaded',url,rawUrl}:{kind:'error'}
    } catch {return {kind:'error'}}
  }
  return root.data!=null&&!nested?{kind:'error'}:{kind:'no-url'}
}

export async function uploadPhoto(data:FormData,onProgress:((fraction:number)=>void)|undefined,scope:ImageUploadScope):Promise<PhotoUploadResponse> {
  const response=await uploadImage(data,onProgress,scope,'strict')
  return adaptPhotoUploadResponse(response)
}
