import React,{useEffect,useId,useRef,useState} from 'react';
import type { ViewInstance } from 'react-native';
import Button from '@/components/ui/Button';
import type {PublishedBook} from '@/services/book/readyBooks/publication';
import {bookPreview,previewWindow} from '@/services/book/readyBooks/preview';
import {formatNumber} from '@/i18n';
import {useBookCopy} from '../bookCopy';

function PreviewPage({uri,alt,ratio}:{uri:string,alt:string,ratio:number}){
  const bookT=useBookCopy();
  const paper=useRef<HTMLDivElement>(null);
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [attempt,setAttempt]=useState(0);
  return <div ref={paper} tabIndex={-1} className="ready-books-paper" style={{aspectRatio:String(ratio)}}>
    {state==='loading'&&<span role="status" style={{position:'absolute'}}>{bookT('loadingPage')}</span>}
    {state==='error'?<div role="alert"><p>{bookT('pageError')}</p><Button label={bookT('retry')} onPress={()=>{setState('loading');setAttempt(v=>v+1);paper.current?.focus();}}/></div>:<img key={attempt} src={uri} alt={alt} lang="ru" onLoad={()=>setState('ready')} onError={()=>setState('error')} style={{visibility:state==='ready'?'visible':'hidden'}}/>}
  </div>;
}
const STOP_SLOT='\u0000';
/** The place name stays in the book language inside the UI-language caption, so a screen reader switches voice. */
function StopCaption({text,title,lang}:{text:string,title:string,lang:string}){
  const [before,after]=text.split(STOP_SLOT);
  return after===undefined?<>{text}</>:<>{before}<span lang={lang}>{title}</span>{after}</>;
}
/** `stop` opens the body on that place's page and names it (a place link of the catalogue, #3617). */
export default function ReadyBookPreview({book,profileId,stop,onClose}:{book:PublishedBook,profileId:string,stop?:PublishedBook['stops'][number],onClose:()=>void}){
  const bookT=useBookCopy();
  const [positions,setPositions]=useState({body:stop?.page??1,cover:1}),[scale,setScale]=useState(1);
  const [component,setComponent]=useState<'body'|'cover'>('body');
  const page=positions[component];
  const [pageDraft,setPageDraft]=useState<string|null>(null);
  const [pageInvalid,setPageInvalid]=useState(false);
  const rangeId=useId(),scrollHintId=useId();
  const enlargedViewport=useRef<HTMLDivElement>(null);
  const clearPageDraft=()=>{setPageDraft(null);setPageInvalid(false);};
  const setPage=(value:number)=>{
    clearPageDraft();
    setPositions(prior=>({...prior,[component]:value}));
  };
  const [spread,setSpread]=useState(false);
  const title=useRef<HTMLHeadingElement>(null);
  const pageInput=useRef<HTMLInputElement>(null);
  const previousButton=useRef<ViewInstance>(null),nextButton=useRef<ViewInstance>(null);
  useEffect(()=>{const query=matchMedia('(min-width: 800px)');const update=()=>setSpread(query.matches);update();query.addEventListener('change',update);return()=>query.removeEventListener('change',update);},[]);
  useEffect(()=>{title.current?.focus();},[]);
  const preview=bookPreview(book,profileId,component);
  const pageCount=preview.pages.length;
  const pages=previewWindow(page,spread,pageCount);
  const updatePageDraft=(value:string)=>{
    const candidate=Number(value);
    if(value.trim()!==''&&Number.isInteger(candidate)&&candidate>=1&&candidate<=pageCount){
      setPage(candidate);
    }else{
      setPageDraft(value);
    }
  };
  const profile=book.profiles.find(p=>p.id===profileId)!;
  const move=(delta:number)=>{
    const next=Math.max(1,Math.min(preview.pages.length,page+delta));
    const nextPages=previewWindow(next,spread,preview.pages.length);
    const focused=document.activeElement;
    const disablesFocusedButton=Object.is(focused,previousButton.current)&&nextPages[0]===1
      ||Object.is(focused,nextButton.current)&&nextPages.at(-1)===preview.pages.length;
    // Transfer only when a focused pagination button is about to become disabled.
    // Avoid focusing the number input (and opening the keyboard) on a touch tap.
    if(disablesFocusedButton&&focused?.matches(':focus-visible')){
      pageInput.current?.focus({preventScroll:true});
    }
    setPage(next);
  };
  return <section className="ready-books-preview" aria-label={bookT('preview')} onKeyDown={event=>{
    if(event.key==='Escape'){event.preventDefault();onClose();}
    if(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement) return;
    if(scale>1&&event.target===enlargedViewport.current) return; // Let the browser scroll this focused region.
    if(event.key==='ArrowRight'){event.preventDefault();move(spread?2:1);}if(event.key==='ArrowLeft'){event.preventDefault();move(spread?-2:-1);}
  }}><h2 tabIndex={-1} ref={title}>{bookT('preview')}</h2>
    <p>{formatNumber(profile.widthMm)} × {formatNumber(profile.heightMm)} {bookT('millimeters')} · {bookT('language')}</p>
    {stop&&<p><strong><StopCaption text={bookT('previewAtStop',{title:STOP_SLOT,page:formatNumber(stop.page)})} title={stop.title} lang={book.contentLocale}/></strong></p>}
    <Button label={bookT('close')} onPress={onClose}/>
    <div className="ready-books-controls">
      <label>{bookT('previewSection')}<select value={component} onChange={event=>{clearPageDraft();setComponent(event.target.value as 'body'|'cover');}}><option value="body">{bookT('bodyTab')}</option><option value="cover">{bookT('coverTab')}</option></select></label>
      <Button ref={previousButton} label={bookT('previous')} disabled={pages[0]===1} onPress={()=>move(spread?-2:-1)}/>
      <label>{bookT('page')}<input ref={pageInput} type="number" min={1} max={pageCount} value={pageDraft??page}
        aria-invalid={pageInvalid||undefined} aria-describedby={pageInvalid?rangeId:undefined}
        onChange={event=>updatePageDraft(event.currentTarget.value)}
        onBlur={()=>{if(pageDraft!==null)setPageInvalid(true);}}
        onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();if(pageDraft!==null)setPageInvalid(true);}}}
        style={{width:80}}/> / {formatNumber(pageCount)}</label>
      <Button ref={nextButton} label={bookT('next')} disabled={pages[pages.length-1]>=preview.pages.length} onPress={()=>move(spread?2:1)}/>
      <label>{bookT('zoom')}<select value={scale} onChange={event=>setScale(Number(event.target.value))}>{[1,1.5,2].map(value=><option key={value} value={value}>{formatNumber(value,{style:'percent'})}</option>)}</select></label>
    </div>
    <span id={rangeId} role="status" style={{display:'block'}}>{pageInvalid?bookT('previewPageRange',{min:formatNumber(1),max:formatNumber(pageCount)}):null}</span>
    {scale>1&&<span id={scrollHintId} hidden>{bookT('previewZoomScrollHint')}</span>}
    <div ref={enlargedViewport} tabIndex={scale>1?0:undefined} role={scale>1?'region':undefined}
      aria-label={scale>1?bookT('previewEnlargedPage'):undefined} aria-describedby={scale>1?scrollHintId:undefined}
      style={{overflowX:'auto'}}><div className="ready-books-pages" style={{width:`${scale*100}%`}}>{pages.map(number=>{const item=preview.pages[number-1];return <PreviewPage key={`${profileId}:${component}:${number}`} uri={item.uri} alt={item.alt} ratio={profile.widthMm/profile.heightMm}/>;})}</div></div>
    <details><summary>{bookT('contents')}</summary><ol lang={book.contentLocale}>{book.stops.map(item=><li key={item.id}><Button variant="ghost" fullWidth labelNumberOfLines={3} label={`${formatNumber(item.page)} · ${item.title}`} onPress={()=>{clearPageDraft();setComponent('body');setPositions(prior=>({...prior,body:item.page}));title.current?.focus();}}/></li>)}</ol></details>
  </section>;
}
