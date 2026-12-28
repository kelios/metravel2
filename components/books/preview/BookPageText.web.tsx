import React,{useEffect,useId,useRef,useState} from 'react';
import {formatList,formatNumber} from '@/i18n';
import {loadBookPageText,pageTextParts,type BookPageText as PageText} from '@/services/book/readyBooks/pageText';
import type {PageTextDescriptor,PageTextDocument} from '@/services/book/readyBooks/pageTextContract.cjs';
import {useBookCopy} from '../bookCopy';

type Loaded={sha256:string;attempt:number;document:PageTextDocument|null};

function PageArticle({page,locale}:{page:PageText;locale:string}){
  const t=useBookCopy(),headingId=useId();
  return <article aria-labelledby={headingId}>
    <h3 id={headingId} className="rbe-small">{t('pageTextPage',{page:formatNumber(page.number)})}</h3>
    {page.status==='blank'&&<p>{t('pageTextBlank')}</p>}
    {page.status==='unavailable'&&<p>{t('pageTextUnavailable')}</p>}
    {page.status==='verified'&&<div lang={locale}>{pageTextParts(page.blocks).map((part,index)=>
      part.kind==='heading'?(part.level===1?<h4 key={index}>{part.text}</h4>:<h5 key={index}>{part.text}</h5>):
      part.kind==='paragraph'?<p key={index}>{part.text}</p>:
      <ul key={index}>{part.links.map((link,linkIndex)=><li key={linkIndex}><a className="rbe-link" href={link.href}>{link.text}</a></li>)}</ul>)}</div>}
  </article>;
}

/**
 * The published text of the pages on screen as ordinary HTML (#4615); loaded when first opened.
 * `open` lives in the preview, so the block stays open while pages, body and cover change.
 */
export default function BookPageText({layer,pages,open,onOpenChange}:{layer:PageTextDescriptor;pages:readonly number[];open:boolean;onOpenChange:(open:boolean)=>void}){
  const t=useBookCopy(),content=useRef<HTMLDivElement>(null);
  const [attempt,setAttempt]=useState(0),[loaded,setLoaded]=useState<Loaded|null>(null);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    const settle=(document:PageTextDocument|null)=>{if(!controller.signal.aborted)setLoaded({sha256:layer.sha256,attempt,document});};
    loadBookPageText(layer,controller.signal).then(settle,()=>settle(null));
    return()=>controller.abort();
  },[open,layer,attempt]);
  // A result of the other part (body/cover) or of an earlier attempt is not the state of these pages.
  const current=loaded?.sha256===layer.sha256&&loaded.attempt===attempt?loaded:null;
  const labels=formatList(pages.map(page=>t('pageTextPage',{page:formatNumber(page)})));
  return <details open={open} onToggle={event=>onOpenChange(event.currentTarget.open)}><summary>{t('pageTextTitle')}</summary>
    {/* Turning a page replaces the focused link, so the arrow keys first return focus to the text itself. */}
    <div ref={content} tabIndex={-1} role="group" aria-label={t('pageTextTitle')} onKeyDown={event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      if((event.key==='ArrowRight'||event.key==='ArrowLeft')&&event.target!==content.current)content.current?.focus({preventScroll:true});
    }}>
      <span role="status" className={current?'rbe-sr':undefined}>{!current?t('pageTextLoading'):current.document?labels:null}</span>
      {current&&!current.document&&<div role="alert"><p>{t('pageTextError')}</p><button type="button" className="rbe-btn rbe-btn-outline rbe-btn-sm" onClick={()=>{setAttempt(value=>value+1);content.current?.focus();}}>{t('retry')}</button></div>}
      {current?.document&&<div className="rbe-pagetext">{pages.map(number=><PageArticle key={number} page={current.document!.pages[number-1]} locale={current.document!.contentLocale}/>)}</div>}
    </div>
  </details>;
}
