import React,{useCallback,useEffect,useRef,useState} from 'react'
import {useFocusEffect} from 'expo-router'
import type {PublishedBook} from '@/services/book/readyBooks/publication'
import {verifiedStickerArtifact,SELECTED_STICKERS_TIMEOUT_MS} from '@/services/book/readyBooks/selectedStickerPlan'
import type {StickerVariant} from '@/services/book/readyBooks/stickers'
import {formatNumber} from '@/i18n'
import {useBookCopy} from '../bookCopy'

type Job={controller:AbortController}
export default function SelectedStickerAction({book,profileId}:{book:PublishedBook;profileId:string}){
  const t=useBookCopy()
  const color=verifiedStickerArtifact(book,profileId,'color')
  const noBackground=verifiedStickerArtifact(book,profileId,'no-background')
  const [variant,setVariant]=useState<StickerVariant>('color')
  const [selected,setSelected]=useState<ReadonlySet<string>>(()=>new Set())
  const [busy,setBusy]=useState(false)
  const [failed,setFailed]=useState(false)
  const [result,setResult]=useState<string|null>(null)
  const active=useRef<Job|null>(null), mounted=useRef(false), resultRef=useRef<string|null>(null)
  const revoke=useCallback(()=>{
    if(resultRef.current){URL.revokeObjectURL(resultRef.current);resultRef.current=null}
  },[])
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current?.controller.abort();revoke()}},[revoke])
  useFocusEffect(useCallback(()=>()=>{
    active.current?.controller.abort();revoke();if(mounted.current)setResult(null)
  },[revoke]))
  if(!color||!noBackground||book.kind!=='places')return null
  const clearResult=()=>{revoke();setResult(null);setFailed(false)}
  const toggle=(id:string)=>{
    if(active.current)return
    clearResult()
    setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next})
  }
  const generate=async()=>{
    if(active.current||selected.size===0)return
    const job={controller:new AbortController()}
    active.current=job;clearResult();setBusy(true)
    const deadline=performance.now()+SELECTED_STICKERS_TIMEOUT_MS
    const timer=setTimeout(()=>job.controller.abort(),SELECTED_STICKERS_TIMEOUT_MS)
    const current=()=>mounted.current&&active.current===job&&!job.controller.signal.aborted&&performance.now()<deadline
    try{
      const {buildSelectedStickerPdf}=await import('@/services/book/readyBooks/selectedStickers.web')
      const bytes=await buildSelectedStickerPdf(book,profileId,variant,[...selected],job.controller.signal,deadline)
      // Allow a queued cancel/route change to settle before creating any URL.
      await new Promise<void>(resolve=>setTimeout(resolve,0))
      if(!current()){if(mounted.current&&active.current===job&&performance.now()>=deadline)setFailed(true);return}
      const url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/pdf'}))
      resultRef.current=url;setResult(url)
    }catch{
      if(mounted.current&&active.current===job&&(!job.controller.signal.aborted||performance.now()>=deadline))setFailed(true)
    }finally{
      clearTimeout(timer)
      if(active.current===job){active.current=null;if(mounted.current)setBusy(false)}
    }
  }
  return <section className="rbe-note" data-testid="selected-sticker-action" aria-label={t('selectedStickersTitle')}>
    <h3>{t('selectedStickersTitle')}</h3>
    <p className="rbe-small">{t('selectedStickersHint')}</p>
    <fieldset disabled={busy} style={{border:0,padding:0,margin:0}}>
      <legend>{t('selectedStickersVariant')}</legend>
      {(['color','no-background'] as const).map(v=><label key={v} style={{display:'inline-flex',alignItems:'center',gap:6,minHeight:44,marginInlineEnd:16}}>
        <input type="radio" name={`sticker-variant-${book.id}-${profileId}`} checked={variant===v} onChange={()=>{if(!active.current){clearResult();setVariant(v)}}}/>
        {t(v==='color'?'color':'noBackground')}
      </label>)}
    </fieldset>
    <fieldset disabled={busy} style={{border:0,padding:0,margin:0}}>
      <legend>{t('selectedStickersChoose')}</legend>
      <p role="status">{t('selectedStickersCount',{count:formatNumber(selected.size),total:formatNumber(book.stops.length)})}</p>
      <div style={{maxHeight:280,overflowY:'auto',display:'flex',flexDirection:'column'}}>
        {book.stops.map((stop,index)=><label key={stop.id} style={{display:'flex',alignItems:'center',gap:8,minHeight:44,overflowWrap:'anywhere'}}>
          <input type="checkbox" checked={selected.has(stop.id)} onChange={()=>toggle(stop.id)}/>
          {formatNumber(index+1)}. <span lang={book.contentLocale}>{stop.title}</span>
        </label>)}
      </div>
    </fieldset>
    <button className="rbe-btn rbe-btn-secondary" type="button" disabled={busy||selected.size===0} onClick={()=>void generate()}>{t('selectedStickersPrepare')}</button>
    {busy&&<><p role="status">{t('selectedStickersPreparing')}</p><button className="rbe-btn rbe-btn-secondary" type="button" onClick={()=>active.current?.controller.abort()}>{t('screenPdfCancel')}</button></>}
    {failed&&<p role="status">{t('selectedStickersError')}</p>}
    {result&&resultRef.current===result&&<div>
      <p role="status">{t('selectedStickersReady',{count:formatNumber(selected.size)})}</p>
      <a className="rbe-btn rbe-btn-secondary" href={result} target="_blank" rel="noopener noreferrer">{t('selectedStickersPreview')}</a>
      <a className="rbe-btn rbe-btn-secondary" href={result} download={`${book.id}-selected-stickers-${variant}.pdf`}>{t('selectedStickersDownload')}</a>
    </div>}
  </section>
}
