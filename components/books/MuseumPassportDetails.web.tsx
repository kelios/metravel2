import React,{useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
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
import MuseumPassportFilters,{museumFilterCss} from './MuseumPassportFilters.web';
import {filterMuseums,isMuseumFilterActive,museumPlacesOf,noMuseumFilter} from './museumPlacesFilter';
import {useMuseumVisitMarks} from './useMuseumVisitMarks.web';

const [readingFile,...printFiles]=[
  ['read','museumRead','museumReadHint'],
  ['booklet','museumBooklet','museumBookletHint'],
  ['wrapCover','museumWrap','museumWrapHint'],
  ['stickers','museumStickers','museumStickersHint'],
  ['envelope','museumEnvelope','museumEnvelopeHint'],
] as const;
type PassportFile=typeof readingFile|typeof printFiles[number];

const noMarks:ReadonlySet<number>=new Set();

const officialMuseumHref=(passport:MuseumPassport,title:string)=>passport.slug==='krakow-museum-passport'
  ?getSafeExternalUrl(officialMuseumUrls.get(title),{allowRelative:false,allowProtocolRelative:false}):'';

export default function MuseumPassportDetails({passport}:{passport:MuseumPassport}){
  const t=useBookCopy();
  const listId=useId();
  const [filter,setFilter]=useState(noMuseumFilter);
  const marks=useMuseumVisitMarks(passport);
  const {visited}=marks;
  const places=museumPlacesOf(passport);
  const [confirmClear,setConfirmClear]=useState(false);
  const resetButton=useRef<React.ComponentRef<typeof Button>>(null);
  const cancelButton=useRef<React.ComponentRef<typeof Button>>(null);
  const markCount=useRef<HTMLParagraphElement>(null);
  const restoreMarkFocus=useRef(false);
  useLayoutEffect(()=>{
    if(!restoreMarkFocus.current)return;
    restoreMarkFocus.current=false;
    if(confirmClear)cancelButton.current?.focus();
    else if(visited.size)resetButton.current?.focus();
    else markCount.current?.focus();
  },[confirmClear,visited.size]);
  const toggleConfirmation=(open:boolean)=>{restoreMarkFocus.current=true;setConfirmClear(open);};
  const status=useRef<HTMLParagraphElement>(null);
  const focusAfterMark=useRef<number|null>(null);
  const active=isMuseumFilterActive(filter);
  // Marks matter only to the visit filter: otherwise a new mark would reset the opened map.
  const filterMarks=filter.visit?visited:noMarks;
  const found=useMemo(()=>filterMuseums(passport.museums,filter,places,filterMarks),[passport,filter,places,filterMarks]);
  const mapPoints=useMemo(()=>found.flatMap(({number,title,page})=>{
    const [,lat,lng]=places?.places[number-1]??[];
    return lat!==undefined&&lng!==undefined?[{number,title,lat,lng,page:formatNumber(page),pdfHref:`${passport.read.uri}#page=${page}`,officialHref:officialMuseumHref(passport,title)}]:[];
  }),[found,passport,places]);
  // A mark can take its own row out of the filtered list: keep the keyboard next to it.
  useLayoutEffect(()=>{
    if(focusAfterMark.current===null)return;
    const next=document.getElementById(`${listId}${focusAfterMark.current}`);
    focusAfterMark.current=null;
    (next??status.current)?.focus({preventScroll:!next});
  },[found,listId]);
  const mark=(number:number,checked:boolean)=>{
    setConfirmClear(false);
    if(filter.visit&&checked!==(filter.visit==='visited')){
      const index=found.findIndex(museum=>museum.number===number);
      focusAfterMark.current=(found[index+1]??found[index-1])?.number??0;
    }
    marks.change(number,checked);
  };
  const previewOpened=useCallback(()=>trackReadyBookEvent('ReadyBookPreviewOpened',passport,getActiveLocale()),[passport]);
  const contents=(museums:MuseumPassport['museums'])=>museums.map(museum=>{
    const official=officialMuseumHref(passport,museum.title);
    return <li key={museum.number} value={museum.number}>
    <span className="rbe-route-n">{formatNumber(museum.number)}</span>
    <div className="rbe-route-t">
      <a className="rbe-link" href={`${passport.read.uri}#page=${museum.page}`} onClick={previewOpened} lang="pl">{museum.title}</a>
      {marks.ready&&<label><input id={`${listId}${museum.number}`} type="checkbox" checked={visited.has(museum.number)} onChange={event=>mark(museum.number,event.currentTarget.checked)}/>{t('museumVisited')} · <span lang="pl">{museum.title}</span></label>}
      {official&&<div><a className="rbe-link" href={official}>{t('museumOfficialSource')}<span className="rbe-sr"> · <span lang="pl">{museum.title}</span></span></a></div>}
    </div>
    <span className="rbe-route-p">{t('routePage',{page:formatNumber(museum.page)})}</span>
  </li>;});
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
      <style>{editionCss+catalogCss+museumFilterCss}</style>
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
        {passport.envelope&&<p className="rbe-lead">{t('museumFilesLead')}</p>}
        <p className="rbe-small rmd-print-note">{t('printNotCertified')} {t('museumResolution',{ppi:formatNumber(Math.floor(passport.quality.minIllustrationPpi))})}</p>
        <ul className="rbe-paths">{printFiles.map(fileOption)}</ul>
      </section>
      <section className="rbe-block" aria-labelledby="museum-contents-title">
        <h2 id="museum-contents-title">{t('contents')}</h2>
        <p className="rbe-lead">{t('museumAccessNote')}</p>
        {marks.ready&&<div>
          <p>{t('museumMarksLocal')}</p>
          <p role="status" ref={markCount} tabIndex={-1}>{t('museumMarksCount',{count:formatNumber(visited.size),total:formatNumber(passport.museumCount)})}</p>
          {marks.error&&<p role="alert">{t('museumMarksError')}</p>}
        </div>}
        <MuseumPassportFilters filter={filter} onChange={setFilter} resultCount={found.length} places={places}
          marksReady={marks.ready} mapPoints={mapPoints} onPdfOpen={previewOpened} statusRef={status}/>
        {active?<ol className="rbe-route">{contents(found)}</ol>:<>
          <ol className="rbe-route">{contents(passport.museums.slice(0,12))}</ol>
          {passport.museums.length>12&&<EditionAccordion title={t('museumShowAll',{count:formatNumber(passport.museumCount)})}>
            <ol className="rbe-route" start={13}>{contents(passport.museums.slice(12))}</ol>
          </EditionAccordion>}
        </>}
        {marks.ready&&<div>
          {confirmClear?<div>
            <p>{t('museumMarksConfirm')}</p>
            <ButtonGroup size="sm">
              <Button ref={cancelButton} label={t('bookPackCancel')} variant="secondary" onPress={()=>toggleConfirmation(false)}/>
              <Button label={t('museumMarksClear')} variant="danger" onPress={()=>{marks.clear();toggleConfirmation(false);}}/>
            </ButtonGroup>
          </div>:<Button ref={resetButton} label={t('museumMarksReset')} variant="outline" size="sm"
            disabled={!visited.size} onPress={()=>toggleConfirmation(true)}/>}
        </div>}
      </section>
      <CatalogueBackLink/>
    </div>
  </BooksFrame>;
}
