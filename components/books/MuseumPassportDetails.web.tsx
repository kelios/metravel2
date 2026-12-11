import React,{useEffect} from 'react';
import type {MuseumPassport} from '@/data/travelBooks/schema/museumPassports';
import {formatNumber,getActiveLocale} from '@/i18n';
import {trackReadyBookEvent} from '@/utils/growthFunnelAnalytics';
import {BooksFrame} from './BooksFrame';
import {formatArtifactSize} from './bookArtifacts';
import {useBookCopy} from './bookCopy';
import {catalogCss,editionCss} from './booksStyles.web';
import {EditionAccordion,EditionIcon,scrollToAnchor} from './edition/EditionParts.web';
import CatalogueBackLink from './catalog/CatalogueBackLink.web';
import {pageCountPhrase} from './edition/editionModel';

const [readingFile,...printFiles]=[
  ['read','museumRead','museumReadHint'],
  ['booklet','museumBooklet','museumBookletHint'],
  ['wrapCover','museumWrap','museumWrapHint'],
  ['stickers','museumStickers','museumStickersHint'],
] as const;
type PassportFile=typeof readingFile|typeof printFiles[number];

export default function MuseumPassportDetails({passport}:{passport:MuseumPassport}){
  const t=useBookCopy();
  const contents=(museums:MuseumPassport['museums'])=>museums.map(museum=><li key={museum.number}>
    <span className="rbe-route-n">{formatNumber(museum.number)}</span>
    <a className="rbe-route-t rbe-link" href={`${passport.read.uri}#page=${museum.page}`} onClick={previewOpened} lang="pl">{museum.title}</a>
    <span className="rbe-route-p">{t('routePage',{page:formatNumber(museum.page)})}</span>
  </li>);
  const previewOpened=()=>trackReadyBookEvent('ReadyBookPreviewOpened',passport,getActiveLocale());
  const download=(key:PassportFile[0])=>trackReadyBookEvent('ReadyBookDownloadRequested',passport,getActiveLocale(),{artifactPurpose:key,artifactComponent:key==='stickers'?'stickers':key==='wrapCover'?'cover':'body'});
  const fileOption=([key,title,hint]:PassportFile)=><li className="rbe-path" key={key}>
    <h3>{t(title)}</h3><p>{t(hint)}</p>
    <a className="rbe-btn rbe-btn-secondary" href={passport[key].uri} download={passport[key].uri.split('/').pop()} onClick={()=>download(key)}>
      <EditionIcon name="download"/>{t('download')} · {formatArtifactSize(passport[key].bytes,t)}<span className="rbe-sr"> · {t(title)}</span>
    </a>
  </li>;
  useEffect(()=>{trackReadyBookEvent('ReadyBookViewed',passport,getActiveLocale());},[passport]);
  return <BooksFrame title={passport.title} path={`/books/${passport.slug}`} description={passport.summary} heading={false}>
    <div className="rbe rmd">
      <style>{editionCss+catalogCss}</style>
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
        <ol className="rbe-route">{contents(passport.museums.slice(0,12))}</ol>
        {passport.museums.length>12&&<EditionAccordion title={t('museumShowAll',{count:formatNumber(passport.museumCount)})}>
          <ol className="rbe-route" start={13}>{contents(passport.museums.slice(12))}</ol>
        </EditionAccordion>}
      </section>
      <CatalogueBackLink/>
    </div>
  </BooksFrame>;
}
