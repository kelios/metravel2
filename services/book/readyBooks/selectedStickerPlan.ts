import proofs from '@/data/travelBooks/sticker-layout-proof.json'
import type {PublishedBook, PublishedArtifact} from './publication'
import {buildStickerSheets, type StickerVariant} from './stickers'

const MAX_INPUT_BYTES=6*1024*1024
export const SELECTED_STICKERS_TIMEOUT_MS=120_000

/** Only editions whose exact published cell layout was inspected, including
 * both profiles' manifest identity and each original label/order. */
export function verifiedStickerArtifact(book:PublishedBook,profileId:string,variant:StickerVariant):PublishedArtifact|null{
  const proof=proofs.find(p=>p.id===book.id&&p.revision===book.revision)
  if(!proof||book.kind!=='places'||!book.profiles.some(p=>p.id===profileId)||!Array.isArray(book.stops)
    ||book.stops.length!==proof.stops.length||book.stopCount!==proof.stops.length
    ||book.stops.some((stop,i)=>stop.id!==proof.stops[i][0]||stop.title!==proof.stops[i][1]))return null
  const expected=proof.artifacts[variant]
  const file=book.artifacts.find(a=>a.profileId===profileId&&a.purpose==='stickers'&&a.component==='stickers'&&a.variant===variant)
  const uri=`https://metravel.by/travel-books/${book.id}/${book.revision}/${profileId}/stickers-stickers-${variant}.pdf`
  if(!file||!expected||file.revision!==book.revision||file.uri!==uri||file.sha256!==expected.sha256||file.bytes!==expected.bytes
    ||file.bytes>MAX_INPUT_BYTES||file.mime!=='application/pdf'||file.pageCount!==2)return null
  return file
}

export function selectedStickerPlan(book:PublishedBook,profileId:string,variant:StickerVariant,ids:readonly string[]){
  const artifact=verifiedStickerArtifact(book,profileId,variant)
  if(!artifact||book.kind!=='places'||ids.length<1||ids.length>35||new Set(ids).size!==ids.length)throw new Error('STICKER_SELECTION')
  const original=buildStickerSheets(book,variant)[0].stickers
  const wanted=new Set(ids)
  const chosen=original.filter(cell=>cell.stopId&&wanted.has(cell.stopId))
  if(chosen.length!==ids.length)throw new Error('STICKER_SELECTION')
  return {artifact,placements:chosen.map((cell,index)=>({source:cell,destination:original[index]}))}
}
