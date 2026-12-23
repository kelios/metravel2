import React,{useId,useRef,useState} from 'react';
import {formatNumber} from '@/i18n';
import type {PublishedBook} from '@/services/book/readyBooks/publication';
import {polandQuestOnlinePath} from './polandQuestOnline';
import {useBookCopy} from './bookCopy';
import {stopCountPhrase} from './edition/editionModel';

export type BookContentsProps = {
  stops: {id:string;title:string;page:number}[];
  contentLocale: PublishedBook['contentLocale'];
  kind?: 'places'|'quests';
  editionSlug?:string;
  profileId?:string;
  onOpenStop?:(stopId:string,anchor:HTMLAnchorElement)=>void;
};

const VISIBLE_STOPS=8;
const normalizePlace=(value:string)=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/ł/g,'l').trim().replace(/\s+/g,' ');

/**
 * «Маршрут книги». Every place is in the first HTML (search and no-JS readers get the full
 * contents); places after the eighth are `hidden` until the button expands the list in place.
 */
export default function BookContents({stops,contentLocale,kind='places',editionSlug,profileId,onOpenStop}:BookContentsProps){
  const t=useBookCopy();
  const id=useId();
  const [expanded,setExpanded]=useState(false);
  const [query,setQuery]=useState('');
  const search=useRef<HTMLInputElement>(null);
  const quests=kind==='quests';
  const collapsible=stops.length>VISIBLE_STOPS;
  const needle=expanded&&!quests?normalizePlace(query):'';
  const matches=needle?stops.filter(stop=>normalizePlace(stop.title).includes(needle)):stops;
  const count={count:stops.length,value:formatNumber(stops.length)};
  const phrase=stopCountPhrase({kind,stopCount:stops.length},t);
  return <section className="rbe-block" aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{t(quests?'routeTitleQuests':'routeTitle')}</h2>
    <p className="rbe-lead">{quests?t('routeLeadQuests',{quests:phrase}):t('routeLead',{places:phrase})}</p>
    {!quests&&collapsible&&expanded&&<div>
      <label htmlFor={`${id}-search`}>{t('routeSearch')}</label>
      <input id={`${id}-search`} ref={search} type="search" value={query} onChange={event=>setQuery(event.currentTarget.value)}/>
      {query&&<button type="button" className="rbe-btn rbe-btn-outline rbe-btn-sm" onClick={()=>{setQuery('');search.current?.focus();}}>{t('routeSearchClear')}</button>}
      {needle&&<p role="status">{matches.length?t('routeSearchCount',{count:formatNumber(matches.length)}):t('routeSearchEmpty')}</p>}
    </div>}
    <ol className="rbe-route" id={`${id}-list`}>
      {stops.map((stop,index)=>{
        const title=<span className="rbe-route-t" lang={contentLocale}>{stop.title}</span>;
        const page=<span className="rbe-route-p">{t('routePage',{page:formatNumber(stop.page)})}</span>;
        const online=quests?polandQuestOnlinePath(editionSlug,stop.id):null;
        const params=new URLSearchParams({stop:stop.id});
        if(profileId)params.set('profile',profileId);
        return <li key={stop.id} hidden={needle?!normalizePlace(stop.title).includes(needle):collapsible&&!expanded&&index>=VISIBLE_STOPS}>
          <span className="rbe-route-n" aria-hidden="true">{formatNumber(index+1)}</span>
          {!quests&&editionSlug?<a className="rbe-route-preview rbe-link" href={`/books/${encodeURIComponent(editionSlug)}?${params}`} onClick={event=>{
            if(!onOpenStop||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
            event.preventDefault();
            onOpenStop(stop.id,event.currentTarget);
          }}>{title}{page}</a>:online?<><div style={{flex:1,minWidth:0}}>
            {title}<div><a className="rbe-link" href={online} hrefLang="ru">{t('questPlayOnlineRu')}<span className="rbe-sr"> · <span lang={contentLocale}>{stop.title}</span></span></a></div>
          </div>{page}</>:<>{title}{page}</>}
        </li>;
      })}
    </ol>
    {collapsible&&<button type="button" className="rbe-btn rbe-btn-outline rbe-btn-sm rbe-route-toggle" aria-expanded={expanded} aria-controls={`${id}-list`} onClick={()=>{setExpanded(value=>!value);setQuery('');}}>
      {expanded?t('routeCollapse'):t(quests?'routeShowAllQuests':'routeShowAll',count)}
    </button>}
  </section>;
}
