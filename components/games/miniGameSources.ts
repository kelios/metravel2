import { buildTravelCanonicalUrl } from '@/utils/routePaths'
import type { GameActivityBinding } from './gameActivity'
import type { MiniGameEdition } from './gameQuestionData'

/** Only IDs actually present in this game's questions/pairs, never a generic activity binding. */
export function miniGameSourceIds(game:MiniGameEdition,index:number|null):number[] {
  if(game.kind==='truefalse')return index===null?game.items.map(item=>item.travelId):game.items[index]?[game.items[index].travelId]:[]
  if(game.kind==='estimate')return index===null?game.questions.map(item=>item.travelId):game.questions[index]?[game.questions[index].travelId]:[]
  if(game.kind==='memory')return index===null?game.pairs.map(item=>item.travelId):[]
  return [game.travelId]
}

/** Server public_bindings supplies only existing published targets. Never guess a slug from an ID/title. */
export function miniGameSourceLinks(bindings:readonly GameActivityBinding[]|null,ids:readonly number[]){
  const links:{id:number;label:string|null;url:string}[]=[]
  for(const id of new Set(ids)){
    const candidates=(bindings??[]).filter(binding=>binding.targetType==='travel'&&binding.targetId===String(id))
    const [binding]=candidates
    if(candidates.length!==1||!binding||!binding.travelSlug||!(/^[a-zA-Z0-9_-]{1,200}$/.test(binding.travelSlug))||/^\d+$/.test(binding.travelSlug))continue
    const url=buildTravelCanonicalUrl(binding.travelSlug)
    if(url)links.push({id,label:binding.label,url})
  }
  return links
}
