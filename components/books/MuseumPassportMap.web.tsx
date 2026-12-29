import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {MapCanvas} from '@/components/MapPage/Map/MapCanvas';
import MarkerClusterGroup from '@/components/MapPage/Map/MarkerClusterGroup';
import {EmbeddedLeafletZoomLabelsInContext} from '@/components/MapPage/Map/EmbeddedLeafletZoomLabels';
import {useLeafletIcons} from '@/components/MapPage/Map/useLeafletIcons';
import {useMapPopupKeyboardFocus} from '@/components/MapPage/Map/useMapPopupKeyboardFocus';
import type {Point} from '@/components/MapPage/Map/types';
import {useLeafletLoader} from '@/hooks/useLeafletLoader';
import {useBookCopy} from './bookCopy';
import {EditionIcon} from './edition/EditionParts.web';

export type MuseumMapPoint={number:number;title:string;lat:number;lng:number;pdfHref:string;page:string;officialHref:string};
type Props={points:readonly MuseumMapPoint[];onPdfOpen:()=>void};
type FitMap={fitBounds:(bounds:[number,number][],options:{padding:[number,number];maxZoom:number;animate:boolean})=>void};
type OpenedPopup={popup?:{update:()=>void}};
// The card is filled after Leaflet has measured the empty popup, so measure and pan once more.
const popupProps={minWidth:180,maxWidth:240,eventHandlers:{popupopen:({popup}:OpenedPopup)=>{requestAnimationFrame(()=>popup?.update());}}};

function FitMuseums({points,useMap}:{points:readonly MuseumMapPoint[];useMap:()=>FitMap}){
  const map=useMap();
  useEffect(()=>{
    if(points.length)map.fitBounds(points.map(({lat,lng})=>[lat,lng] as [number,number]),{padding:[32,32],maxZoom:15,animate:false});
  },[map,points]);
  return null;
}

function MuseumMapEngine({points,onPdfOpen,retry}:Props&{retry:()=>void}){
  const t=useBookCopy();
  const {L,RL,ready,error}=useLeafletLoader({useIdleCallback:false,fallbackDelay:0});
  const [map,setMap]=useState<Parameters<typeof useMapPopupKeyboardFocus>[0]>(null);
  useMapPopupKeyboardFocus(map);
  const icons=useLeafletIcons(L);
  const markers=useMemo<Point[]>(()=>points.map(({number,title,lat,lng})=>({id:number,address:title,coord:`${lat},${lng}`} as Point)),[points]);
  const PopupContent=useMemo(()=>{
    const museums=new Map(points.map(point=>[String(point.number),point]));
    return function MuseumPopup({point,closePopup}:{point:Point;closePopup?:()=>void}){
      const museum=museums.get(String(point.id));
      if(!museum)return null;
      return <div className="rmd-popup">
        <div className="rmd-popup-head"><strong lang="pl">{museum.title}</strong><button type="button" aria-label={t('close')} onClick={closePopup}><EditionIcon name="x"/></button></div>
        {museum.officialHref&&<a href={museum.officialHref}>{t('museumOfficialSource')}</a>}
        <a href={museum.pdfHref} onClick={onPdfOpen}>{t('museumPdfPage',{page:museum.page})}</a>
      </div>;
    };
  },[points,onPdfOpen,t]);
  const onMapRef=useCallback((instance:unknown)=>setMap(instance as Parameters<typeof useMapPopupKeyboardFocus>[0]),[]);
  if(error)return <div className="rmd-map-state"><p role="status">{t('museumMapError')}</p><button className="rbe-btn rbe-btn-outline rbe-btn-sm" type="button" onClick={retry}>{t('retry')}</button></div>;
  if(!ready||!L||!RL)return <div className="rmd-map-state"><p role="status">{t('museumMapLoading')}</p></div>;
  // One finger scrolls the page past the map; two fingers and the buttons move the map.
  const touch=window.matchMedia?.('(pointer: coarse)').matches??false;
  return <MapCanvas engine={{L,RL}} center={[50.06,19.94]} zoom={12} mapStyle={{width:'100%',height:'100%'}}
    dragging={!touch} touchZoom scrollWheelZoom={false} ctrlWheelZoom onMapRef={onMapRef}>
    {()=><>
      <EmbeddedLeafletZoomLabelsInContext useMap={RL.useMap as never}/>
      <FitMuseums points={points} useMap={RL.useMap as never}/>
      <MarkerClusterGroup L={L} useMap={RL.useMap} points={markers} markerIcon={icons?.meTravel} Popup={RL.Popup} PopupContent={PopupContent} popupProps={popupProps} enableClusterKeyboard/>
    </>}
  </MapCanvas>;
}

/** Checked entrances of the passport museums (#4620). Mounted only on request, so nobody else pays for Leaflet. */
export default function MuseumPassportMap(props:Props){
  const [attempt,setAttempt]=useState(0);
  return <MuseumMapEngine key={attempt} {...props} retry={()=>setAttempt(value=>value+1)}/>;
}
