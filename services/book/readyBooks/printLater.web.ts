import { useSyncExternalStore } from 'react'

import { sameEdition as sameRevision } from './editionRevision.cjs'

export type PrintLaterEntry = { bookId:string; revision:string; profileId:'pocket-150x100'|'album-a5' }
type Snapshot={ ready:boolean; available:boolean; entries: readonly PrintLaterEntry[] }
const KEY='mt:print-later:v1'
const LIMIT=32
const SERVER:Snapshot={ready:false,available:false,entries:[]}
const UNAVAILABLE:Snapshot={ready:true,available:false,entries:[]}
const listeners=new Set<()=>void>()
let lastRaw: string|null|undefined
let lastSnapshot:Snapshot=SERVER
const identifier=(value:unknown):value is string=>typeof value==='string'&&value.length<=180&&/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(value)
const valid=(value:unknown):value is PrintLaterEntry=>{
  if(!value||typeof value!=='object')return false
  const v=value as Partial<PrintLaterEntry>
  return identifier(v.bookId)&&identifier(v.revision)&&(v.profileId==='pocket-150x100'||v.profileId==='album-a5')
}
const sameSlot=(a:PrintLaterEntry,b:PrintLaterEntry)=>a.bookId===b.bookId&&a.profileId===b.profileId
export const sameEdition=(a:PrintLaterEntry,b:PrintLaterEntry)=>sameSlot(a,b)&&sameRevision(a.revision,b.revision)

function parse(raw:string|null):Snapshot{
  if(raw===null)return {ready:true,available:true,entries:[]}
  if(raw.length>24_000)return UNAVAILABLE
  try{
    const value=JSON.parse(raw)
    if(value?.version!==1||!Array.isArray(value.entries)||value.entries.length>LIMIT||!value.entries.every(valid))return UNAVAILABLE
    const entries:PrintLaterEntry[]=value.entries.map(({bookId,revision,profileId}:PrintLaterEntry)=>({bookId,revision,profileId}))
    if(entries.some((entry,index)=>entries.slice(0,index).some(prior=>sameSlot(prior,entry))))return UNAVAILABLE
    return {ready:true,available:true,entries}
  }catch{return UNAVAILABLE}
}
function snapshot():Snapshot{
  if(typeof window==='undefined')return SERVER
  try{
    const raw=window.localStorage.getItem(KEY)
    if(raw!==lastRaw){lastRaw=raw;lastSnapshot=parse(raw)}
    return lastSnapshot
  }catch{lastRaw=undefined;lastSnapshot=UNAVAILABLE;return UNAVAILABLE}
}
function emit(){listeners.forEach(listener=>listener())}
function subscribe(listener:()=>void){
  listeners.add(listener)
  const onStorage=(event:StorageEvent)=>{if(event.key===KEY||event.key===null)emit()}
  window.addEventListener('storage',onStorage)
  return ()=>{listeners.delete(listener);window.removeEventListener('storage',onStorage)}
}
export function usePrintLater(){return useSyncExternalStore(subscribe,snapshot,()=>SERVER)}
function write(entries:readonly PrintLaterEntry[]):boolean{
  try{window.localStorage.setItem(KEY,JSON.stringify({version:1,entries}));snapshot();emit();return true}catch{return false}
}
export function togglePrintLater(entry:PrintLaterEntry):boolean{
  if(!valid(entry))return false
  const state=snapshot()
  if(!state.available)return false
  if(state.entries.some(item=>sameEdition(item,entry)))return write(state.entries.filter(item=>!sameEdition(item,entry)))
  const next=state.entries.filter(item=>!sameSlot(item,entry))
  if(next.length>=LIMIT)return false
  return write([...next,{bookId:entry.bookId,revision:entry.revision,profileId:entry.profileId}])
}
export function removePrintLater(entry:PrintLaterEntry):boolean{
  const state=snapshot()
  return state.available&&write(state.entries.filter(item=>!sameEdition(item,entry)))
}
export function clearPrintLater():boolean{
  try{window.localStorage.removeItem(KEY);snapshot();emit();return true}catch{return false}
}
