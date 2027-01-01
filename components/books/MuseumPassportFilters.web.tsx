import React,{Suspense,useId,useLayoutEffect,useRef,useState} from 'react';
import Button from '@/components/ui/Button';
import ButtonGroup from '@/components/ui/ButtonGroup';
import ErrorBoundary from '@/components/ui/ErrorBoundary';
import {DESIGN_TOKENS} from '@/constants/designSystem';
import type {MuseumPlaces} from '@/data/travelBooks/schema/museumPlaces';
import {formatNumber} from '@/i18n';
import {lazyWithRetry} from '@/utils/chunkReload';
import {useBookCopy} from './bookCopy';
import type {MuseumMapPoint} from './MuseumPassportMap.web';
import {isMuseumFilterActive,noMuseumFilter,type MuseumFilter} from './museumPlacesFilter';

const MuseumPassportMap=lazyWithRetry(()=>import('./MuseumPassportMap.web'),{name:'MuseumPassportMap'});
const roman=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII'];
const c=DESIGN_TOKENS.colors,r=DESIGN_TOKENS.radii,sp=DESIGN_TOKENS.spacing;

export const museumFilterCss=`
.rmd-filters{display:grid;gap:${sp.sm}px;margin:0 0 ${sp.lg}px}
.rmd-fields{display:grid;gap:${sp.sm}px;grid-template-columns:minmax(0,1fr);align-items:end}
.rmd-field{display:grid;gap:4px;min-width:0}
.rbe .rmd-field input,.rbe .rmd-field select{box-sizing:border-box;width:100%;min-height:44px;font:inherit;color:${c.text};background:${c.surface};border:1px solid ${c.borderStrong};border-radius:${r.md}px;padding:0 ${sp.sm}px}
.rbe .rmd-field :disabled{opacity:.6}
.rmd-map{height:320px;isolation:isolate;border-radius:${r.md}px;overflow:hidden;background:${c.backgroundTertiary}}
.rmd-map-state{height:100%;display:flex;flex-direction:column;gap:${sp.sm}px;align-items:center;justify-content:center;padding:${sp.md}px;text-align:center}
.rbe .rmd-map .leaflet-control-zoom a{display:flex;justify-content:center;width:44px;height:44px;line-height:1;text-decoration:none}
.rbe .rmd-map .leaflet-control-attribution a{display:inline;min-height:0}
.rmd-popup{display:grid;gap:4px}
.rmd-popup-head{display:flex;gap:${sp.xs}px;align-items:flex-start;justify-content:space-between}
.rbe .rmd-popup-head button{flex:none;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;margin:-${sp.xs}px -${sp.xs}px 0 0;padding:0;border:0;background:none;color:inherit}
.rbe .rmd-popup a{color:${c.primaryText}}
@media(min-width:720px){.rmd-fields{grid-template-columns:repeat(3,minmax(0,1fr))}.rmd-map{height:420px}}
`;

type Props={
  filter:MuseumFilter;onChange:(filter:MuseumFilter)=>void;resultCount:number;
  places:MuseumPlaces|null;marksReady:boolean;mapPoints:readonly MuseumMapPoint[];
  onPdfOpen:()=>void;statusRef:React.RefObject<HTMLParagraphElement|null>;
};

/** One search, district and visit filter for the museum list and its map (#4620, #4676). */
export default function MuseumPassportFilters({filter,onChange,resultCount,places,marksReady,mapPoints,onPdfOpen,statusRef}:Props){
  const t=useBookCopy(),id=useId();
  const [mapOpen,setMapOpen]=useState(false);
  const searchInput=useRef<HTMLInputElement>(null);
  const restoreSearchFocus=useRef(false);
  useLayoutEffect(()=>{
    if(filter.query||!restoreSearchFocus.current)return;
    restoreSearchFocus.current=false;
    searchInput.current?.focus({preventScroll:true});
  },[filter]);
  const hasUnknown=Boolean(places?.places.some(([district])=>!district));
  const clear=(next:MuseumFilter)=>{restoreSearchFocus.current=true;onChange(next);};
  const empty=resultCount===0;
  const hasMap=!empty&&places!==null&&mapPoints.length>0;
  return <div className="rmd-filters">
    <div className="rmd-fields">
      <div className="rmd-field"><label htmlFor={`${id}search`}>{t('museumSearch')}</label>
        <input ref={searchInput} id={`${id}search`} type="search" value={filter.query} onChange={event=>onChange({...filter,query:event.currentTarget.value})}/></div>
      {places&&<div className="rmd-field"><label htmlFor={`${id}district`}>{t('museumDistrict')}</label>
        <select id={`${id}district`} value={filter.district} onChange={event=>onChange({...filter,district:event.currentTarget.value})}>
          <option value="">{t('museumDistrictAll')}</option>
          {Object.entries(places.districts).map(([number,name])=><option key={number} value={number} lang="pl">{roman[Number(number)-1]} {name}</option>)}
          {hasUnknown&&<option value="unknown">{t('museumDistrictUnknown')}</option>}
        </select></div>}
      <div className="rmd-field"><label htmlFor={`${id}visit`}>{t('museumVisitFilter')}</label>
        <select id={`${id}visit`} disabled={!marksReady} value={filter.visit} onChange={event=>onChange({...filter,visit:event.currentTarget.value as MuseumFilter['visit']})}>
          <option value="">{t('museumVisitAll')}</option>
          <option value="visited">{t('museumVisitDone')}</option>
          <option value="unvisited">{t('museumVisitTodo')}</option>
        </select></div>
    </div>
    <p role="status" ref={statusRef} tabIndex={-1}>{!isMuseumFilterActive(filter)?'':empty?t('museumSearchEmpty'):t('museumSearchCount',{count:formatNumber(resultCount)})}</p>
    <ButtonGroup size="sm">
      {empty?<Button label={t('museumShowAllPlaces')} onPress={()=>clear(noMuseumFilter)}/>
        :filter.query&&<Button label={t('museumSearchClear')} variant="secondary" onPress={()=>clear({...filter,query:''})}/>}
      {hasMap&&<Button label={t(mapOpen?'museumMapHide':'museumMapShow')} expanded={mapOpen} onPress={()=>setMapOpen(open=>!open)}/>}
    </ButtonGroup>
    {!empty&&places&&!hasMap&&<p role="status">{t('museumMapNone')}</p>}
    {mapOpen&&hasMap&&<>
      <p className="rbe-small">{t('museumMapCount',{count:formatNumber(mapPoints.length),total:formatNumber(resultCount)})}{mapPoints.length<resultCount&&` ${t('museumMapRest')}`}</p>
      <div className="rmd-map" role="region" aria-label={t('museumMapTitle')}>
        <ErrorBoundary fallback={<div className="rmd-map-state"><p role="status">{t('museumMapError')}</p></div>}>
          <Suspense fallback={<div className="rmd-map-state"><p role="status">{t('museumMapLoading')}</p></div>}>
            <MuseumPassportMap points={mapPoints} onPdfOpen={onPdfOpen}/>
          </Suspense>
        </ErrorBoundary>
      </div>
    </>}
    {places&&<p className="rbe-small">{t('museumPlacesSource')} <a href={places.attributionUrl}>{places.attribution}</a></p>}
  </div>;
}
