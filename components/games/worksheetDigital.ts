import { asGameRecord } from '@/utils/games/gameProgressMerge'
import type { GameActivity } from './gameActivity'
import type { WorksheetPayload } from './gameWorksheet'

const ROOT='https://metravel.by/travel-games-media/worksheets-4294-final-01-88d56d32b148'
/** Exact published Russian A4 was read visually via its text layer. New print revisions require fresh editorial verification. */
export function verifiedNavigator(activity:GameActivity,payload:WorksheetPayload):boolean{
 return activity.id==='shturmanskii-list'&&payload.worksheetType==='navigator'&&payload.contentLocale==='ru'&&
  payload.printVariants.a4.url===ROOT+'/shturmanskii-list-a4.pdf'&&payload.printVariants.a4.pageCount===1&&
  ['5244','5245','5246','5247'].every(id=>activity.bindings?.some(binding=>binding.targetType==='point'&&binding.targetId===id))&&
  !!activity.bindings?.some(binding=>binding.targetType==='travel'&&binding.targetId==='201')
}
export const NAVIGATOR_DISTANCES=[null,70,31,37] as const
export type NavigatorDraft={visited:boolean[];forecast:string[];arrived:string[];rest:'stolbtsy'|'nesvizh'|null}
export const newNavigatorDraft=():NavigatorDraft=>({visited:[false,false,false,false],forecast:['','','',''],arrived:['','','',''],rest:null})
export const validWorksheetTime=(value:unknown):value is string=>typeof value==='string'&&(value===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
export function parseNavigatorDraft(value:unknown):NavigatorDraft{
 const raw=asGameRecord(value)
 if(!raw||!Array.isArray(raw.visited)||raw.visited.length!==4||raw.visited.some(v=>typeof v!=='boolean')||
  !Array.isArray(raw.forecast)||raw.forecast.length!==4||raw.forecast.some(v=>!validWorksheetTime(v))||
  !Array.isArray(raw.arrived)||raw.arrived.length!==4||raw.arrived.some(v=>!validWorksheetTime(v))||
  !(raw.rest===null||raw.rest==='stolbtsy'||raw.rest==='nesvizh'))return newNavigatorDraft()
 return {visited:[...raw.visited],forecast:[...raw.forecast],arrived:[...raw.arrived],rest:raw.rest}
}

export function verifiedTasting(activity:GameActivity,payload:WorksheetPayload):boolean{
 return activity.id==='degustatsionnoe-bingo'&&payload.worksheetType==='tasting-bingo'&&payload.contentLocale==='ru'&&
  payload.printVariants.a4.url===ROOT+'/degustatsionnoe-bingo-a4.pdf'&&payload.printVariants.a4.pageCount===1&&
  ['473','511','568'].every(id=>activity.bindings?.some(binding=>binding.targetType==='travel'&&binding.targetId===id))
}
export type TastingCell={tasted:boolean;rating:number|null}
export type TastingDraft={cells:TastingCell[]}
export const newTastingDraft=():TastingDraft=>({cells:Array.from({length:9},()=>({tasted:false,rating:null}))})
export function parseTastingDraft(value:unknown):TastingDraft{
 const raw=asGameRecord(value)
 if(!raw||!Array.isArray(raw.cells)||raw.cells.length!==9)return newTastingDraft()
 const cells:TastingCell[]=[]
 for(const value of raw.cells){
  const cell=asGameRecord(value)
  if(!cell||typeof cell.tasted!=='boolean'||!(cell.rating===null||(cell.tasted&&typeof cell.rating==='number'&&Number.isInteger(cell.rating)&&cell.rating>=1&&cell.rating<=5)))return newTastingDraft()
  cells.push({tasted:cell.tasted,rating:cell.rating as number|null})
 }
 return {cells}
}
export const TASTING_LINES=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]] as const
export const tastingLine=(draft:TastingDraft)=>TASTING_LINES.some(line=>line.every(i=>draft.cells[i].tasted))

const DIARY_ROOT='https://metravel.by/travel-games-media/games-ink-01-07af2e3794c0/dnevnik-iunogo-puteshestvennika'
/** Exact A4/A5 bytes reviewed with nine bookmark destinations (PDF pages 2–10), plus unbookmarked cover. */
export const DIARY_FILES={
 a4:{url:DIARY_ROOT+'-a4.pdf',bytes:419643,sha:'f47642540a863343726f9856e3683207369793bbbfa16a65d32f546282fe60da',width:595.276,height:841.89},
 a5:{url:DIARY_ROOT+'-a5.pdf',bytes:419648,sha:'51a9b857daae09fbb6f2a0d162e50facc5a12bb5b8d5ca17d05afe0c4bd10559',width:419.528,height:595.276},
} as const
export const DIARY_POINT_IDS=['5244','5245','5246','5247','5248','5249','5250','5251','5253'] as const
export function verifiedDiary(activity:GameActivity,payload:WorksheetPayload):boolean{
 return activity.id==='dnevnik-iunogo-puteshestvennika'&&payload.worksheetType==='diary'&&payload.contentLocale==='ru'&&
  (['a4','a5'] as const).every(format=>payload.printVariants[format].pageCount===10&&payload.printVariants[format].url===DIARY_FILES[format].url)&&
  DIARY_POINT_IDS.every(id=>activity.bindings?.some(binding=>binding.targetType==='point'&&binding.targetId===id))&&
  !!activity.bindings?.some(binding=>binding.targetType==='travel'&&binding.targetId==='201')
}
