import React,{useEffect,useRef,useState} from 'react';
import type {PublishedBook} from '@/services/book/readyBooks/publication';
import {MAX_BOOK_EXTRACT_PAGES,pageExtractPlan,placePageTriplet} from '@/services/book/readyBooks/pageExtractPlan';
import {downloadBlobOnWeb} from '@/utils/downloadUrlOnWeb';
import {formatList,formatNumber} from '@/i18n';
import {useBookCopy} from '../bookCopy';
export default function BookPageExtract({book,profileId,page}:{book:PublishedBook;profileId:string;page:number}){
  const t=useBookCopy(),operation=useRef<AbortController|null>(null);
  const [selected,setSelected]=useState<number[]>([]);
  const [state,setState]=useState<{status:'idle'|'working'|'cancelling'|'error'|'ready';blob?:Blob}>({status:'idle'});
  const cancel=()=>{if(operation.current){operation.current.abort();setState({status:'cancelling'});}else setState({status:'idle'});};
  useEffect(()=>()=>{operation.current?.abort();operation.current=null;},[]);
  const select=(next:number[])=>{cancel();setSelected(next);};
  const plan=pageExtractPlan(book,profileId,selected);
  const triplet=placePageTriplet(book,page);
  const start=async()=>{
    if(!plan||operation.current)return;
    const controller=new AbortController();operation.current=controller;setState({status:'working'});
    const current=()=>operation.current===controller&&!controller.signal.aborted;
    try{const {extractBookPages}=await import('@/services/book/readyBooks/bookGenerationActions');if(!current())return;const blob=await extractBookPages(plan,controller.signal);if(current())setState({status:'ready',blob});}
    catch{if(current())setState({status:'error'});}
    finally{if(operation.current===controller){operation.current=null;if(controller.signal.aborted)setState({status:'idle'});}}
  };
  return <details><summary>{t('extractTitle')}</summary>
    <p>{t('extractHint')}</p>
    <label><input type="checkbox" checked={selected.includes(page)} disabled={selected.length>=MAX_BOOK_EXTRACT_PAGES&&!selected.includes(page)} onChange={event=>select(event.currentTarget.checked?[...selected,page]:selected.filter(item=>item!==page))}/>{t('extractPage',{page:formatNumber(page)})}</label>
    {triplet&&<button type="button" className="rbe-btn rbe-btn-outline rbe-btn-sm" onClick={()=>select(triplet)}>{t('extractPlacePages',{from:formatNumber(triplet[0]),to:formatNumber(triplet[triplet.length-1])})}</button>}
    {selected.length>0&&<><ul>{[...selected].sort((a,b)=>a-b).map(number=><li key={number}>{formatNumber(number)} <button type="button" onClick={()=>select(selected.filter(item=>item!==number))}>{t('extractRemovePage',{page:formatNumber(number)})}</button></li>)}</ul><p role="status">{t('extractSelected',{pages:formatList([...selected].sort((a,b)=>a-b).map(number=>formatNumber(number)))})}</p></>}
    {state.status==='cancelling'?<p role="status">{t('bookGenerationCancelling')}</p>:state.status==='working'?<><span role="status">{t('extractWorking')}</span><button type="button" onClick={cancel}>{t('bookPackCancel')}</button></>:
      state.status==='ready'&&state.blob&&plan?<button type="button" className="rbe-btn rbe-btn-secondary rbe-btn-sm" onClick={()=>{if(!downloadBlobOnWeb(state.blob!,plan.filename))setState({status:'error'});}}>{t('extractDownload')}</button>:
        <button type="button" disabled={!plan} className="rbe-btn rbe-btn-secondary rbe-btn-sm" onClick={()=>void start()}>{t('extractPrepare')}</button>}
    {state.status==='error'&&<p role="alert">{t('extractError')}</p>}
  </details>;
}
