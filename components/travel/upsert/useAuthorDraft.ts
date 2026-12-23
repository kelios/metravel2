/**
 * Состояние запроса к `POST /ai/author-draft` (#2885, #2911): idle → loading → variants |
 * limit (429 limit) | unavailable (503, сеть, таймаут). Один запрос за раз — новый
 * отменяет предыдущий, размонтирование отменяет текущий. Общий для «Помощника автора»
 * в визарде статьи (`AuthorAssistantPanel`) и «Черновика описания» поездки
 * (`TripDescriptionDraftPanel`); модуль живёт под `EXPO_PUBLIC_AI_ASSISTANT`, его
 * тянут только отложенные чанки панелей (#2738).
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import type { AiAuthorDraftKind } from '@/constants/aiFormPolicy'
import { getActiveLocale } from '@/i18n'
import { getAiPicksBaseUrl } from '@/utils/aiPicksConfig'

export type AuthorDraftState =
  | { status: 'idle' }
  | { status: 'loading'; kind: AiAuthorDraftKind }
  | { status: 'variants'; kind: AiAuthorDraftKind; variants: string[]; remaining: number | null }
  | { status: 'limit' }
  | { status: 'unavailable' }
  | { status: 'stale' }

export function useAuthorDraft(text: string) {
  const [record, setRecord] = useState<{ text:string; revision:number; state:AuthorDraftState }>({ text,revision:0,state:{status:'idle'} })
  const active = useRef({text,revision:0,accepted:false})
  const abortRef = useRef<AbortController | null>(null)

  // Commit an input revision before handlers or asynchronous results can use a
  // new text. A→B→A is still a new revision; no automatic API requests.
  useLayoutEffect(() => {
    if(active.current.text!==text){
      active.current={text,revision:active.current.revision+1,accepted:false}
      abortRef.current?.abort()
      setRecord(previous=>({text,revision:active.current.revision,state:previous.state.status==='idle'?previous.state:{status:'stale'}}))
    }
  },[text])
  useLayoutEffect(()=>()=>{abortRef.current?.abort();active.current.accepted=false},[])

  const suggest = useCallback(async (kind:AiAuthorDraftKind)=>{
    if(active.current.text!==text)return
    abortRef.current?.abort()
    const controller=new AbortController()
    abortRef.current=controller
    const revision=active.current.revision+1
    active.current={text,revision,accepted:false}
    const current=()=>!controller.signal.aborted&&active.current.revision===revision&&active.current.text===text
    const update=(state:AuthorDraftState)=>{if(current())setRecord({text,revision,state})}
    update({status:'loading',kind})
    let authorDraft:typeof import('@/api/aiAssist/authorDraft')|null=null
    try{
      authorDraft=process.env.EXPO_PUBLIC_AI_ASSISTANT?await import('@/api/aiAssist/authorDraft'):null
      if(!current())return
      if(!authorDraft){update({status:'idle'});return}
      const result=await authorDraft.requestAuthorDraft({baseUrl:getAiPicksBaseUrl(),text,kind,locale:getActiveLocale(),signal:controller.signal})
      if(!current())return
      active.current.accepted=true
      update({status:'variants',kind,variants:result.variants,remaining:result.remaining})
    }catch(error){
      update({status:authorDraft?.isAuthorDraftError(error)&&error.kind==='limit'?'limit':'unavailable'})
    }
  },[text])

  // Also hide stale output during the render before the layout effect commits.
  const state:AuthorDraftState=record.text===text?record.state:record.state.status==='idle'?record.state:{status:'stale'}
  const variantRevision=state.status==='variants'?record.revision:null
  const canApply=useCallback((revision:number|null)=>revision!==null&&active.current.accepted&&active.current.revision===revision,[])
  return {state,suggest,loading:state.status==='loading',variantRevision,canApply}
}
