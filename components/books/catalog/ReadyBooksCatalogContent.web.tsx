import React,{useEffect,useId,useMemo,useRef,useState} from 'react';
import {bookStyleKey} from '@/services/book/readyBooks/publicationState';
import {miniDiaries,museumPassports,readyBooks} from '@/services/book/readyBooks/catalog';
import {bookSeries,catalogueTheme,groupCatalogue} from '@/services/book/readyBooks/seriesCatalog';
import {useHydrationReady} from '@/hooks/useHydrationReady';
import {formatNumber} from '@/i18n';
import {readWebUrlQuery,replaceWebUrlQuery} from '@/utils/webUrlQuery';
import {catalogueEmptyExits,offeredCatalogueThemes,parseCatalogueQuery,selectCatalogueResults} from './catalogFilters';
import {CATALOGUE_COUNTRIES,catalogueHref,catalogueQueryParams,type CatalogueFilter} from './catalogueLocation';
import {useBookCopy} from '../bookCopy';
import PrintLaterShelf from './PrintLaterShelf.web';
import {EditionIcon,useEditionLink} from '../edition/EditionParts.web';
import {pageCountPhrase,promiseText,stopCountPhrase} from '../edition/editionModel';
type CatalogBook=(typeof readyBooks)[number];
const STYLE_BENEFIT={styleWatercolor:'styleBenefitWatercolor',stylePhoto:'styleBenefitPhoto',stylePhotoSources:'styleBenefitPhotoSources',styleGraphic:'styleBenefitGraphic',styleFantasy:'styleBenefitFantasy'} as const;
const THEMES={all:'themeAll',mixed:'themeMixed',castles:'themeCastles',mountains:'themeMountains',quests:'themeQuests',museums:'themeMuseums'} as const;
const COUNTRIES={all:'countryAll',BY:'countryBY',PL:'countryPL'} as const;
const SOURCES={books:readyBooks,series:bookSeries,diaries:miniDiaries,passports:museumPassports};

/**
 * Editions of one country share a title; the card names country and style so three
 * «Беларусь. Книга воспоминаний» cards stay distinct for people and screen readers (#2953).
 * Quest and thematic titles are already unique and stay in the book language.
 */
export function catalogCard(book:CatalogBook,t:ReturnType<typeof useBookCopy>){
  if(book.kind==='quests')return {title:book.title,titleLang:book.contentLocale,benefit:undefined};
  const styleKey=bookStyleKey(book.visualStyle,book.sourceContract);
  const benefit=STYLE_BENEFIT[styleKey];
  if(book.sourceContract==='thematic-v1')return {title:book.title,titleLang:book.contentLocale,benefit};
  return {title:t('cardTitle',{country:t(book.country==='BY'?'countryBY':'countryPL'),style:t(styleKey)}),titleLang:undefined,benefit};
}

export default function ReadyBooksCatalogContent(){
  const bookT=useBookCopy();
  const link=useEditionLink();
  const cardId=useId();
  const themes=useMemo(()=>offeredCatalogueThemes(SOURCES),[]);
  // The static HTML knows no query: the first render is «all», the address is applied after hydration (#3695).
  const [filter,setFilter]=useState<CatalogueFilter>({theme:'all',country:'all'});
  const hydrated=useHydrationReady();
  useEffect(()=>{
    if(hydrated)setFilter(parseCatalogueQuery(readWebUrlQuery(),themes));
  },[hydrated,themes]);
  const themeGroup=useRef<HTMLFieldSetElement>(null);
  const countryGroup=useRef<HTMLFieldSetElement>(null);
  const [focusGroup,setFocusGroup]=useState<'theme'|'country'|null>(null);
  // An exit button disappears with the empty result: focus moves to the control it changed.
  useEffect(()=>{
    if(!focusGroup)return;
    (focusGroup==='theme'?themeGroup:countryGroup).current?.querySelector<HTMLInputElement>('input:checked')?.focus();
    setFocusGroup(null);
  },[focusGroup]);
  const apply=(next:CatalogueFilter)=>{setFilter(next);replaceWebUrlQuery(catalogueQueryParams(next));};
  const {theme,country}=filter;
  const {available,planned,compact,passports,count}=selectCatalogueResults(SOURCES,filter);
  const themeLabel=bookT(THEMES[theme]);
  const countryLabel=bookT(COUNTRIES[country]);
  const exit=(kind:'country'|'theme'|'both')=>{
    apply(kind==='country'?{theme,country:'all'}:kind==='theme'?{theme:'all',country}:{theme:'all',country:'all'});
    // The reset of a single condition returns focus to that condition's group.
    setFocusGroup(kind==='country'||(kind==='both'&&theme==='all')?'country':'theme');
  };
  // Nothing to show even without conditions: the editions are still being prepared.
  const nothingPublished=count===0&&selectCatalogueResults(SOURCES,{theme:'all',country:'all'}).count===0;
  return <>
    <PrintLaterShelf/>
    <fieldset className="rbc-themes" ref={themeGroup}><legend className="rbe-small">{bookT('theme')}</legend>
      {themes.map(value=><label key={value} className="rbc-theme"><input type="radio" name="book-theme" value={value} checked={theme===value} onChange={()=>apply({theme:value,country})}/><span>{bookT(THEMES[value])}</span></label>)}
    </fieldset>
    <fieldset className="rbc-themes" ref={countryGroup}><legend className="rbe-small">{bookT('catalogCountry')}</legend>
      {CATALOGUE_COUNTRIES.map(value=><label key={value} className="rbc-theme"><input type="radio" name="book-country" value={value} checked={country===value} onChange={()=>apply({theme,country:value})}/><span>{bookT(COUNTRIES[value])}</span></label>)}
    </fieldset>
    {count===0&&(nothingPublished
      ?<p className="rbe-h3" role="status">{bookT('preparing')}</p>
      :<div className="rbc-empty" role="status">
        <p className="rbe-h3">{bookT('noBooksFor',{conditions:[theme!=='all'&&themeLabel,country!=='all'&&countryLabel].filter(Boolean).join(' · ')})}</p>
        <div className="rbe-cta">{catalogueEmptyExits(SOURCES,filter).map(kind=><button key={kind} type="button" className="rbe-btn rbe-btn-secondary" onClick={()=>exit(kind)}>
          {kind==='country'?bookT('showThemeAllCountries',{theme:themeLabel}):kind==='theme'?bookT('showCountryAllThemes',{country:countryLabel}):bookT('resetBookFilters')}
        </button>)}</div>
      </div>)}
    {passports.length>0&&<section className="rbc-format" aria-labelledby="museum-passports-title">
      <h3 id="museum-passports-title">{bookT('museumCatalogTitle')}</h3>
      <p className="rbe-lead">{bookT('museumCatalogLead')}</p>
      <ul className="rbc-grid rbc-mini-grid">{passports.map(passport=>{
        const href=catalogueHref(`/books/${passport.slug}`,filter);
        const titleId=`${cardId}-${passport.slug}`;
        return <li key={passport.id}><article className="rbc-card rbc-card-mini">
          <div className="rbc-card-thumb"><img src={passport.cover.uri} alt="" loading="lazy" decoding="async"/></div>
          <div className="rbc-card-body">
            <p className="rbe-eyebrow">{bookT('museumPassport')}</p>
            <h4 id={titleId} lang={passport.contentLocale}>{passport.title}</h4>
            <p className="rbe-small" lang={passport.contentLocale}>{passport.summary}</p>
            <p className="rbe-small">{bookT('museumCount',{count:formatNumber(passport.museumCount)})} · A4 · {bookT('language')}</p>
            <a className="rbc-card-link" href={href} onClick={link(href)} aria-labelledby={`${titleId}-explore ${titleId}`}><span id={`${titleId}-explore`}>{bookT('explore')}</span><EditionIcon name="arrow-right" size={16}/></a>
          </div>
        </article></li>;
      })}</ul>
    </section>}
    {compact.length>0&&<section className="rbc-format" aria-labelledby="mini-diaries-title">
      <h3 id="mini-diaries-title">{bookT('miniCatalogTitle')}</h3>
      <p className="rbe-lead">{bookT('miniCatalogLead')}</p>
      <ul className="rbc-grid rbc-mini-grid">
      {compact.map(diary=>{
        const href=catalogueHref(`/books/${diary.slug}`,filter);
        return <li key={diary.id}><article className="rbc-card rbc-card-mini">
          <div className="rbc-card-thumb"><img src={diary.cover.uri} alt="" loading="lazy" decoding="async"/></div>
          <div className="rbc-card-body">
            <p className="rbe-eyebrow">{bookT('miniDiary')}</p>
            <h4 lang={diary.contentLocale}>{diary.title}</h4>
            <p className="rbe-small" lang={diary.contentLocale}>{diary.summary}</p>
            <p className="rbe-small">{pageCountPhrase(diary.pageCount,bookT)} · A5 · {bookT('language')}</p>
            <a className="rbc-card-link" href={href} onClick={link(href)} aria-label={`${bookT('miniChooseTrip')}: ${diary.title}`}>{bookT('miniChooseTrip')}<EditionIcon name="arrow-right" size={16}/></a>
          </div>
        </article></li>;
      })}
      </ul>
    </section>}
    {(available.length>0||planned.length>0)&&<section className="rbc-format" aria-labelledby="full-books-title">
      <h3 id="full-books-title">{bookT('fullCatalogTitle')}</h3>
      <p className="rbe-lead">{bookT('fullCatalogLead')}</p>
      <ul className="rbc-grid">
      {groupCatalogue(available).map(([book,...variants])=>{
      const card=catalogCard(book,bookT);
      const href=catalogueHref(`/books/${book.slug}`,filter);
      const titleId=`${cardId}-${book.slug}`;
      const grouped=variants.length>0;
      const sizes=book.profiles.map(profile=>bookT(profile.id==='album-a5'?'sizeAlbumShort':'sizePocketShort')).join(' · ');
      return <li key={book.id}><article className="rbc-card">
        <div className="rbc-card-thumb"><img src={book.coverUri} alt={bookT('coverAlt',{title:card.title})} loading="lazy" decoding="async"/></div>
        <div className="rbc-card-body">
          <h4 id={titleId} lang={card.titleLang}>{grouped?bookT(COUNTRIES[book.country]):card.title}</h4>
          {catalogueTheme(book)==='mountains'?<p className="rbe-small">{promiseText(book,bookT)}</p>:!grouped&&card.benefit&&<p className="rbe-small">{bookT(card.benefit)}</p>}
          <ul className="rbe-chips">
            <li><EditionIcon name="map-pin" size={16}/>{stopCountPhrase(book,bookT)}</li>
            <li><EditionIcon name="file-text" size={16}/>{pageCountPhrase(book.bodyPageCount,bookT)}</li>
            <li className="is-accent"><EditionIcon name="gift" size={16}/>{bookT('language')}</li>
          </ul>
          {book.kind==='quests'&&book.volume===1&&<p className="rbe-small">{bookT('questNextPart')}</p>}
          <p className="rbe-small">{bookT('catalogSizes',{sizes})}</p>
          {grouped?<ul className="rbc-style-list" aria-label={bookT('catalogStyles')}>
            {[book,...variants].map(edition=>{
              const editionHref=catalogueHref(`/books/${edition.slug}`,filter);
              const key=bookStyleKey(edition.visualStyle);
              return <li key={edition.id}><a className="rbe-link" href={editionHref} onClick={link(editionHref)} aria-label={catalogCard(edition,bookT).title}>
                {bookT(key)}<EditionIcon name="arrow-right" size={16}/>
              </a><p className="rbe-small">{bookT(STYLE_BENEFIT[key])}</p></li>;
            })}
          </ul>:<a className="rbc-card-link" href={href} onClick={link(href)} aria-labelledby={`${titleId}-explore ${titleId}`}><span id={`${titleId}-explore`}>{bookT('explore')}</span><EditionIcon name="arrow-right" size={16}/></a>}
        </div>
      </article></li>;})}
      {planned.map(series=><li key={series.id}><article className="rbc-card rbc-card-planned">
        <div className="rbc-card-body">
          <h4 lang="ru">{series.title}</h4>
          <p className="rbe-small">{bookT('seriesPlanned')}</p>
          <p className="rbe-small">{bookT('seriesPlaces',{count:formatNumber(series.targetPlaces)})}</p>
          <p className="rbe-small">{bookT('language')}</p>
        </div>
      </article></li>)}
      </ul>
    </section>}
  </>;
}
