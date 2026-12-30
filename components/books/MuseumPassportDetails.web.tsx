import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import type {MuseumPassport} from '@/data/travelBooks/schema/museumPassports';
import {formatNumber,getActiveLocale} from '@/i18n';
import {getSafeExternalUrl} from '@/utils/safeExternalUrl';
import {trackReadyBookEvent} from '@/utils/growthFunnelAnalytics';
import {BooksFrame} from './BooksFrame';
import {formatArtifactSize} from './bookArtifacts';
import {useBookCopy} from './bookCopy';
import {catalogCss,editionCss} from './booksStyles.web';
import {EditionAccordion,EditionIcon,scrollToAnchor} from './edition/EditionParts.web';
import CatalogueBackLink from './catalog/CatalogueBackLink.web';
import {officialMuseumUrls} from './krakowMuseumOfficialSources';
import {pageCountPhrase} from './edition/editionModel';
import {useMuseumVisitMarks} from './useMuseumVisitMarks.web';

const [readingFile,...printFiles]=[
  ['read','museumRead','museumReadHint'],
  ['booklet','museumBooklet','museumBookletHint'],
  ['wrapCover','museumWrap','museumWrapHint'],
  ['stickers','museumStickers','museumStickersHint'],
  ['envelope','museumEnvelope','museumEnvelopeHint'],
] as const;
type PassportFile=typeof readingFile|typeof printFiles[number];

const normalizeMuseumQuery=(value:string)=>value.toLocaleLowerCase('pl').normalize('NFD')
  .replace(/\p{M}/gu,'').replace(/ł/g,'l').trim().replace(/\s+/g,' ');

export default function MuseumPassportDetails({passport}:{passport:MuseumPassport}){
  const t=useBookCopy();
  const searchId=useId();
  const [query,setQuery]=useState('');
  const marks=useMuseumVisitMarks(passport);
  const [confirmClear,setConfirmClear]=useState(false);
  const searchInput=useRef<HTMLInputElement>(null);
  const restoreSearchFocus=useRef(false);
  useLayoutEffect(()=>{
    if(query||!restoreSearchFocus.current)return;
    restoreSearchFocus.current=false;
    searchInput.current?.focus({preventScroll:true});
  },[query]);
  const needle=normalizeMuseumQuery(query);
  const matches=needle?passport.museums.filter(museum=>normalizeMuseumQuery(museum.title).includes(needle)):null;
  const contents=(museums:MuseumPassport['museums'])=>museums.map(museum=>{
    const official=passport.slug==='krakow-museum-passport'?getSafeExternalUrl(officialMuseumUrls.get(museum.title),{allowRelative:false,allowProtocolRelative:false}):'';
    return <li key={museum.number} value={museum.number}>
    <span className="rbe-route-n">{formatNumber(museum.number)}</span>
    <div className="rbe-route-t">
      <a className="rbe-link" href={`${passport.read.uri}#page=${museum.page}`} onClick={previewOpened} lang="pl">{museum.title}</a>
      {marks.ready&&<label><input type="checkbox" checked={marks.visited.has(museum.number)} onChange={event=>{setConfirmClear(false);marks.change(museum.number,event.currentTarget.checked);}}/>{t('museumVisited')} · <span lang="pl">{museum.title}</span></label>}
      {official&&<div><a className="rbe-link" href={official}>{t('museumOfficialSource')}<span className="rbe-sr"> · <span lang="pl">{museum.title}</span></span></a></div>}
    </div>
    <span className="rbe-route-p">{t('routePage',{page:formatNumber(museum.page)})}</span>
  </li>;});
  const previewOpened=()=>trackReadyBookEvent('ReadyBookPreviewOpened',passport,getActiveLocale());
  const download=(key:PassportFile[0])=>trackReadyBookEvent('ReadyBookDownloadRequested',passport,getActiveLocale(),{artifactPurpose:key,artifactComponent:key==='stickers'||key==='envelope'?'stickers':key==='wrapCover'?'cover':'body'});
  const fileOption=([key,title,hint]:PassportFile)=>{
    const file=passport[key];
    return file&&<li className="rbe-path" key={key}>
      <h3>{t(title)}</h3><p>{t(hint)}</p>
      <a className="rbe-btn rbe-btn-secondary" href={file.uri} download={file.uri.split('/').pop()} onClick={()=>download(key)}>
        <EditionIcon name="download"/>{t('download')} · {formatArtifactSize(file.bytes,t)}<span className="rbe-sr"> · {t(title)}</span>
      </a>
    </li>;
  };
  useEffect(()=>{trackReadyBookEvent('ReadyBookViewed',passport,getActiveLocale());},[passport]);
  return <BooksFrame title={passport.title} path={`/books/${passport.slug}`} description={passport.summary} heading={false}>
    <div className="rbe rmd">
      <style>{editionCss+catalogCss+'.rmd-search{font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:.5rem;padding:.6rem;min-width:0;max-width:100%}'}</style>
      <section className="rbe-hero rbc-hero" aria-labelledby="museum-passport-title">
        <div className="rbc-hero-art rmd-hero-art">
          <img src={passport.cover.uri} alt={t('coverAlt',{title:passport.title})} width={420} height={594} decoding="async"/>
          <img src={passport.preview.uri} alt={t('museumPreviewAlt')} width={420} height={594} decoding="async"/>
        </div>
        <div className="rbc-hero-copy">
          <p className="rbe-eyebrow">{t('museumPassport')}</p>
          <h1 id="museum-passport-title" lang={passport.contentLocale}>{passport.title}</h1>
          <p className="rbe-promise" lang={passport.contentLocale}>{passport.summary}</p>
          <ul className="rbe-chips">
            <li>{t('museumCount',{count:formatNumber(passport.museumCount)})}</li>
            <li>{pageCountPhrase(passport.logicalPageCount,t)} · A4</li>
            <li>{t('chipFree')}</li><li>{t('language')}</li><li>{t('chipNoSignup')}</li>
          </ul>
          <div className="rbe-cta">
            <a className="rbe-btn rbe-btn-primary" href={passport.read.uri} onClick={previewOpened}><EditionIcon name="book-open"/>{t('museumRead')}</a>
            <a className="rbe-btn rbe-btn-secondary" href="#museum-passport-downloads" onClick={scrollToAnchor('#museum-passport-downloads')}><EditionIcon name="printer"/>{t('museumFiles')}</a>
          </div>
        </div>
      </section>
      <section className="rbe-block" aria-labelledby="museum-reading-title">
        <h2 id="museum-reading-title">{t('read')}</h2>
        <ul className="rbe-paths rmd-reading-files">{fileOption(readingFile)}</ul>
      </section>
      <section className="rbe-block" id="museum-passport-downloads" tabIndex={-1} aria-labelledby="museum-files-title">
        <h2 id="museum-files-title">{t('museumFiles')}</h2>
        <p className="rbe-lead">{t('museumFilesLead')}</p>
        <p className="rbe-small rmd-print-note">{t('printNotCertified')} {t('museumResolution',{ppi:formatNumber(Math.floor(passport.quality.minIllustrationPpi))})}</p>
        <ul className="rbe-paths">{printFiles.map(fileOption)}</ul>
      </section>
      <section className="rbe-block" aria-labelledby="museum-contents-title">
        <h2 id="museum-contents-title">{t('contents')}</h2>
        <p className="rbe-lead">{t('museumAccessNote')}</p>
        {marks.ready&&<div>
          <p>{t('museumMarksLocal')}</p>
          <p role="status">{t('museumMarksCount',{count:formatNumber(marks.visited.size),total:formatNumber(passport.museumCount)})}</p>
          {marks.error&&<p role="alert">{t('museumMarksError')}</p>}
          {confirmClear?<div><p>{t('museumMarksConfirm')}</p><button className="rbe-btn rbe-btn-outline rbe-btn-sm" type="button" onClick={()=>{marks.clear();setConfirmClear(false);}}>{t('museumMarksClear')}</button><button className="rbe-btn rbe-btn-outline rbe-btn-sm" type="button" onClick={()=>setConfirmClear(false)}>{t('bookPackCancel')}</button></div>:<button className="rbe-btn rbe-btn-outline rbe-btn-sm" type="button" disabled={!marks.visited.size} onClick={()=>setConfirmClear(true)}>{t('museumMarksReset')}</button>}
        </div>}
        <ol className="rbe-route">{contents(passport.museums.slice(0,12))}</ol>
        {passport.museums.length>12&&<EditionAccordion title={t('museumShowAll',{count:formatNumber(passport.museumCount)})}>
          <label htmlFor={searchId}>{t('museumSearch')}</label>
          <div className="rbe-cta">
            <input ref={searchInput} id={searchId} className="rmd-search" type="search" value={query} onChange={event=>setQuery(event.currentTarget.value)}/>
            {query&&<button className="rbe-btn rbe-btn-secondary" type="button" onClick={()=>{restoreSearchFocus.current=true;setQuery('');}}>{t('museumSearchClear')}</button>}
          </div>
          <p role="status">{matches?.length===0?t('museumSearchEmpty'):matches?t('museumSearchCount',{count:formatNumber(matches.length)}):''}</p>
          <ol className="rbe-route" start={matches?undefined:13}>{contents(matches??passport.museums.slice(12))}</ol>
        </EditionAccordion>}
      </section>
      <CatalogueBackLink/>
    </div>
  </BooksFrame>;
}
