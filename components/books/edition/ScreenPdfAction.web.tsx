import React,{useCallback,useEffect,useRef,useState} from 'react'
import {useFocusEffect} from 'expo-router'
import type {PublishedBook,PublishedArtifact} from '@/services/book/readyBooks/publication'
import {bookArtifactFilename} from '@/services/book/readyBooks/artifactFilename'
import {formatNumber} from '@/i18n'
import {useBookCopy} from '../bookCopy'
import {formatArtifactSize} from '../bookArtifacts'

const LIMIT_MS=180_000
type Job={controller:AbortController}
export default function ScreenPdfAction({book,profileId,original}:{book:PublishedBook;profileId:string;original:PublishedArtifact}){
  const t=useBookCopy()
  const active=useRef<Job|null>(null)
  const mounted=useRef(false)
  const resultRef=useRef<string|null>(null)
  const [busy,setBusy]=useState(false)
  const [progress,setProgress]=useState({done:0,total:original.pageCount})
  const [result,setResult]=useState<{url:string;bytes:number}|null>(null)
  const [error,setError]=useState<'size'|'timeout'|'other'|null>(null)
  const revoke=useCallback(()=>{
    if(resultRef.current){URL.revokeObjectURL(resultRef.current);resultRef.current=null}
  },[])
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current?.controller.abort();revoke()}},[revoke])
  useFocusEffect(useCallback(()=>()=>{
    active.current?.controller.abort();revoke();if(mounted.current)setResult(null)
  },[revoke]))
  const generate=async()=>{
    if(active.current)return
    const job={controller:new AbortController()}
    active.current=job;revoke();setResult(null);setBusy(true);setError(null);setProgress({done:0,total:original.pageCount})
    const deadline=performance.now()+LIMIT_MS
    const timer=setTimeout(()=>job.controller.abort(),LIMIT_MS)
    const current=()=>mounted.current&&active.current===job&&!job.controller.signal.aborted&&performance.now()<deadline
    try{
      const {buildScreenPdf}=await import('@/services/book/readyBooks/screenPdf.web')
      const bytes=await buildScreenPdf(book,profileId,job.controller.signal,(done,total)=>{if(current())setProgress({done,total})},deadline)
      // Final task queue boundary, no automatic click/download of cancelled data.
      await new Promise<void>(resolve=>setTimeout(resolve,0))
      if(!current()){if(mounted.current&&active.current===job&&performance.now()>=deadline)setError('timeout');return}
      const url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/pdf'}))
      resultRef.current=url;setResult({url,bytes:bytes.length})
    }catch(caught){
      if(mounted.current&&active.current===job){
        const code=(caught as {code?:unknown}|null)?.code
        if(performance.now()>=deadline||code==='timeout')setError('timeout')
        else if(!job.controller.signal.aborted)setError(code==='size'?'size':'other')
      }
    }finally{
      clearTimeout(timer)
      if(active.current===job){active.current=null;if(mounted.current)setBusy(false)}
    }
  }
  return <div className="rbe-note" data-testid="screen-pdf-action">
    <h3>{t('screenPdfTitle')}</h3>
    <p className="rbe-small">{t('screenPdfHint')}</p>
    <button className="rbe-btn rbe-btn-secondary" type="button" disabled={busy} onClick={()=>void generate()}>{t('screenPdfPrepare')}</button>
    {busy&&<>
      <p role="status">{t('screenPdfProgress',{done:formatNumber(progress.done),total:formatNumber(progress.total)})}</p>
      <button className="rbe-btn rbe-btn-secondary" type="button" onClick={()=>active.current?.controller.abort()}>{t('screenPdfCancel')}</button>
    </>}
    {error&&<p role="status">{t(error==='size'?'screenPdfNotSmaller':error==='timeout'?'screenPdfTimeout':'screenPdfError')}</p>}
    {result&&resultRef.current===result.url&&<a className="rbe-btn rbe-btn-secondary" href={result.url} download={bookArtifactFilename(book,original).replace(/\.pdf$/,` — ${t('screenPdfTitle')}.pdf`)}>
      {t('screenPdfDownload',{size:formatArtifactSize(result.bytes,t),pages:formatNumber(original.pageCount)})}
    </a>}
  </div>
}
