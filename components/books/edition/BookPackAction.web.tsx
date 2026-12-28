import React,{useEffect,useRef,useState} from 'react';
import type {BookPackPlan} from '@/services/book/readyBooks/bookPackPlan';
import {downloadBlobOnWeb} from '@/utils/downloadUrlOnWeb';
import {formatNumber} from '@/i18n';
import {useBookCopy} from '../bookCopy';
import {formatArtifactSize} from '../bookArtifacts';

export default function BookPackAction({plan}:{plan:BookPackPlan}){
  const t=useBookCopy();
  const operation=useRef<AbortController|null>(null);
  const [state,setState]=useState<{status:'idle'|'working'|'cancelling'|'error'|'ready';done?:number;blob?:Blob}>({status:'idle'});
  useEffect(()=>()=>{operation.current?.abort();operation.current=null;},[]);
  const cancel=()=>{if(operation.current){operation.current.abort();setState({status:'cancelling'});}else setState({status:'idle'});};
  const start=async()=>{
    if(operation.current)return;
    const controller=new AbortController();operation.current=controller;setState({status:'working',done:0});
    const current=()=>operation.current===controller&&!controller.signal.aborted;
    try{
      const {buildBookPackArchive}=await import('@/services/book/readyBooks/bookGenerationActions');
      if(!current())return;
      const blob=await buildBookPackArchive(plan,controller.signal,done=>{if(current())setState({status:'working',done});});
      if(current())setState({status:'ready',blob});
    }catch{if(current())setState({status:'error'});}
    finally{if(operation.current===controller){operation.current=null;if(controller.signal.aborted)setState({status:'idle'});}}
  };
  return <div>
    <p className="rbe-small">{t('bookPackSize',{size:formatArtifactSize(plan.bytes,t)})}</p>
    {state.status==='cancelling'?<p role="status">{t('bookGenerationCancelling')}</p>:state.status==='working'?<><p role="status">{t('bookPackProgress',{done:formatNumber(state.done??0),total:formatNumber(plan.entries.length)})}</p><button className="rbe-btn rbe-btn-outline rbe-btn-sm" type="button" onClick={cancel}>{t('bookPackCancel')}</button></>:
      state.status==='ready'&&state.blob?<><button className="rbe-btn rbe-btn-secondary rbe-btn-sm" type="button" onClick={()=>{if(!downloadBlobOnWeb(state.blob!,plan.filename))setState({status:'error'});}}>{t('bookPackDownload')}</button><button className="rbe-btn rbe-btn-outline rbe-btn-sm" type="button" onClick={cancel}>{t('bookPackCancel')}</button></>:
        <button className="rbe-btn rbe-btn-secondary rbe-btn-sm" type="button" onClick={()=>void start()}>{t('bookPackPrepare')}</button>}
    {state.status==='error'&&<p role="alert">{t('bookPackError')}</p>}
  </div>;
}
