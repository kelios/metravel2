import {formatNumber} from '@/i18n';
import type {PublishedBook,PublishedArtifact} from '@/services/book/readyBooks/publication';
import {bookStyleKey} from '@/services/book/readyBooks/publicationState';
import type {ReadyBookSummary} from '@/services/book/readyBooks/bookMetadata';
import {formatReadyBookCounts,type bookT} from './bookCopy';

const purposeKey={read:'read','home-rings':'rings','home-sewn':'sewn','print-shop':'shop',control:'control',stickers:'stickers',instructions:'instructions','print-passport':'passport'} as const;
const MEBIBYTE=1024*1024;

/** Style name of a places edition; thematic photo-source editions name their sources (#2854). */
export const bookStyleLabel=(book:Pick<ReadyBookSummary,'visualStyle'>&{sourceContract?:'thematic-v1'},t:typeof bookT)=>t(bookStyleKey(book.visualStyle,book.sourceContract));

/** Service PDFs weigh tens of kilobytes; a megabyte-only label rounded them to «0 МБ» (#2944). */
export function formatArtifactSize(bytes:number,t:typeof bookT){
  return bytes<MEBIBYTE
    ? `${formatNumber(Math.max(1,Math.round(bytes/1024)))} ${t('kilobytes')}`
    : `${formatNumber(bytes/MEBIBYTE,{maximumFractionDigits:1})} ${t('megabytes')}`;
}

/**
 * Paper a downloaded PDF takes (#3676). Home packages and their check sheets are imposed for
 * duplex: each PDF page is one A4 side (publication.ts pins `padPageCount/2`, imposition puts a
 * front and a back on every sheet). Stickers print on one side of each A4. Reading and copy-shop
 * PDFs count book pages only.
 */
export function artifactSheets(file:Pick<PublishedArtifact,'purpose'|'pageCount'>):{sheets:number;duplex:boolean}|null{
  if(file.purpose==='home-rings'||file.purpose==='home-sewn'||file.purpose==='control')return {sheets:Math.ceil(file.pageCount/2),duplex:true};
  if(file.purpose==='stickers')return {sheets:file.pageCount,duplex:false};
  return null;
}
export function artifactSheetsPhrase(file:Pick<PublishedArtifact,'purpose'|'pageCount'>,t:typeof bookT){
  const paper=artifactSheets(file);
  if(!paper)return null;
  const params={count:paper.sheets,value:formatNumber(paper.sheets)};
  return paper.duplex?t('sheetDuplex',params):`${t('sheetCount',params)} A4`;
}

/** Aggregate only this assembly's actual published sheets: a sewn body has no
 * sewn cover in this catalog, and neither control nor alternative sticker file
 * belongs in the required body/cover total. */
export function bookAssemblyPaper(files:readonly PublishedArtifact[],mode:'home-rings'|'home-sewn'){
  const body=files.find(file=>file.purpose===mode&&file.component==='body');
  const cover=files.find(file=>file.purpose===mode&&file.component==='cover');
  if(!body)return null;
  const bodySheets=artifactSheets(body)!.sheets,coverSheets=cover?artifactSheets(cover)!.sheets:null;
  const controls=files.filter(file=>file.purpose==='control'&&file.controlFor===mode).reduce((sum,file)=>sum+artifactSheets(file)!.sheets,0);
  return {bodySheets,coverSheets,total:bodySheets+(coverSheets??0),controls};
}

/** One string serves both the visible file line and the download link's accessible name (#2951). */
export function describeArtifact(file:PublishedArtifact,t:typeof bookT){
  return [
    t(purposeKey[file.purpose]),
    file.controlFor&&t(purposeKey[file.controlFor]),
    (file.component==='body'||file.component==='cover')&&t(file.component),
    file.variant&&t(file.variant==='color'?'color':'noBackground'),
    'PDF',
    t('pageCount',{count:formatNumber(file.pageCount)}),
    artifactSheetsPhrase(file,t),
    formatArtifactSize(file.bytes,t),
  ].filter(Boolean).join(' · ');
}

/** A print-shop file byte-identical to the reading file of the same component is one download, not two (#2944). */
export function visibleArtifacts(book:Pick<PublishedBook,'artifacts'>,profileId:PublishedArtifact['profileId']){
  const files=book.artifacts.filter(file=>file.profileId===profileId);
  return files.filter(file=>file.purpose!=='print-shop'||!files.some(other=>other.purpose==='read'&&other.component===file.component&&other.sha256===file.sha256));
}

/**
 * Search description built from already published copy (title, style, counts, language),
 * so every edition gets its own snippet without new editorial prose (#2950).
 */
export function readyBookDescription(book:ReadyBookSummary,t:typeof bookT){
  const style=book.kind==='quests'?t('themeQuests'):bookStyleLabel(book,t);
  return `${book.title} · ${style} · ${formatReadyBookCounts(book,t)} · ${t('language')}. ${t('intro')}`;
}
