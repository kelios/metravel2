import React,{useEffect,useRef,useState} from 'react';
import type {PublishedBook} from '@/services/book/readyBooks/publication';
import {bookArtifactFilename} from '@/services/book/readyBooks/artifactFilename';
import {bookPackPlan} from '@/services/book/readyBooks/bookPackPlan';
import {formatNumber} from '@/i18n';
import {useBookCopy,type bookT} from '../bookCopy';

export function printShopMemo(book:PublishedBook,profileId:string,t:typeof bookT):string|null{
  const profile=book.profiles.find(item=>item.id===profileId);
  const files=book.artifacts.filter(file=>file.profileId===profileId&&file.revision===book.revision&&file.purpose==='print-shop');
  const body=files.find(file=>file.component==='body'),cover=files.find(file=>file.component==='cover');
  if(!profile||!body||!cover||profile.printShopBleedMm===undefined)return null;
  const zip=bookPackPlan(book,profileId,'print-shop');
  const name=(file:typeof body)=>{
    const alias=book.artifacts.find(other=>other.profileId===profileId&&other.revision===book.revision&&other.purpose==='read'&&other.component===file.component&&other.sha256===file.sha256);
    if(!alias)return bookArtifactFilename(book,file);
    const visibleName=bookArtifactFilename(book,alias);
    const zipEntry=zip?.entries.find(entry=>entry.file.id===file.id&&entry.file.sha256===file.sha256);
    return zipEntry?t('memoZipAlias',{visible:visibleName,zip:zipEntry.name}):visibleName;
  };
  return [
    t('memoEdition',{title:book.title,width:formatNumber(profile.widthMm),height:formatNumber(profile.heightMm),bleed:formatNumber(profile.printShopBleedMm)}),
    t('memoFile',{part:t('body'),name:name(body),pages:formatNumber(body.pageCount)}),
    t('memoFile',{part:t('cover'),name:name(cover),pages:formatNumber(cover.pageCount)}),
    t('memoScale'),t('memoPhysicalCheck'),
  ].join('\n');
}
export default function PrintShopMemo({book,profileId}:{book:PublishedBook;profileId:string}){
  const t=useBookCopy();const memo=printShopMemo(book,profileId,t);
  const current=useRef(memo);current.current=memo;
  const [feedback,setFeedback]=useState<'copied'|'manual'|null>(null);
  useEffect(()=>setFeedback(null),[memo]);
  if(!memo)return null;
  const copy=async()=>{try{await navigator.clipboard.writeText(memo);if(current.current===memo)setFeedback('copied');}catch{if(current.current===memo)setFeedback('manual');}};
  return <div>
    <button className="rbe-btn rbe-btn-outline rbe-btn-sm" type="button" onClick={()=>void copy()}>{t('memoCopy')}</button>
    {feedback==='copied'&&<p role="status">{t('memoCopied')}</p>}
    {feedback==='manual'&&<label>{t('memoManual')}<textarea readOnly value={memo} onFocus={event=>event.currentTarget.select()} rows={6}/></label>}
  </div>;
}
