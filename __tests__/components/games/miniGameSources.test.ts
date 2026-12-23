import { miniGameSourceIds, miniGameSourceLinks } from '@/components/games/miniGameSources'
import type { GameActivityBinding } from '@/components/games/gameActivity'
const binding=(id:string,slug:string|null):GameActivityBinding=>({targetType:'travel',targetId:id,travelSlug:slug,label:'Example',questCityId:null})
it('uses only exact published binding slugs, never unresolved or unrelated IDs',()=>{
  expect(miniGameSourceLinks([binding('1','real-place'),binding('2',null),binding('3','3'),binding('4','other')],[1,1,2,3,5]))
    .toEqual([{id:1,label:'Example',url:'https://metravel.by/travels/real-place'}])
})
it('returns only the current answered question source, or deduplicable final sources',()=>{
  const game={kind:'truefalse' as const,items:[{travelId:41,statement:'A',isTrue:true,explain:'A'},{travelId:42,statement:'B',isTrue:false,explain:'B'}]}
  expect(miniGameSourceIds(game,0)).toEqual([41])
  expect(miniGameSourceIds(game,1)).toEqual([42])
  expect(miniGameSourceIds(game,null)).toEqual([41,42])
})
