import { asGameRecord } from '@/utils/games/gameProgressMerge'
import type { Paint } from './coloringRegions'

const MAX_DRAFT_REGIONS=10000
export function parseColoringDraft(value:unknown,src:string,count:number):Paint|null{
  const raw=asGameRecord(value)
  if(raw?.kind!=='coloring-v1'||raw.src!==src||raw.count!==count||!Array.isArray(raw.entries)||
    raw.entries.length>Math.min(count,MAX_DRAFT_REGIONS))return null
  const paint=new Map<number,readonly[number,number,number]>()
  for(const entry of raw.entries){
    if(!Array.isArray(entry)||entry.length!==2)return null
    const [region,rgb]=entry
    if(!Number.isSafeInteger(region)||region<=0||region>count||paint.has(region)||!Array.isArray(rgb)||rgb.length!==3||
      !rgb.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=255))return null
    paint.set(region,[rgb[0],rgb[1],rgb[2]])
  }
  return paint
}
export function serializeColoringDraft(paint:Paint,src:string,count:number):unknown{
  if(paint.size>MAX_DRAFT_REGIONS)throw new Error('Drawing draft size limit')
  return paint.size?{kind:'coloring-v1',src,count,entries:[...paint]}:undefined
}
