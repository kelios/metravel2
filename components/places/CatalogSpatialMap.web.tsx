import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from '@/i18n/LocaleProvider'
import { fetchCatalogSpatial, fetchCatalogSpatialLeaf } from '@/api/placesSpatial'
import { useCatalogSpatialScope } from '@/hooks/useCatalogSpatialScope'
import { bindLeafletMarkerKeyboard } from '@/utils/leafletMarkerKeyboard'
import { loadLeafletRuntime } from '@/utils/loadLeafletRuntime'
import { getThemedBaseAttribution, getThemedBaseMaxZoom, getThemedBaseTileUrl, getOsmTileCrossOrigin } from '@/config/mapWebLayers'
import { attachTileRetry } from '@/utils/mapWebLayers'
import { CATALOG_WORLD_VIEWPORT, normalizeCatalogViewport, type CatalogViewport, type CatalogSpatialResponse, type CatalogSpatialMarker, type CatalogCluster } from '@/utils/placesCatalogSpatial'
import { toPlacesCatalogMapMarker } from '@/utils/placesCatalogMapMarker'
import type { CatalogPlace } from '@/utils/placesCatalog'
import type { CatalogSpatialMapProps } from './CatalogSpatialMap.types'

type LeafletMap = {setView: (center:[number,number],zoom:number,options?:{animate:boolean})=>LeafletMap; getZoom:()=>number; getBounds:()=>{getWest:()=>number;getSouth:()=>number;getEast:()=>number;getNorth:()=>number}; on:(events:string, callback:()=>void)=>void; fitBounds:(bounds:[[number,number],[number,number]],options:{padding:[number,number];maxZoom:number})=>void;remove:()=>void}
type LayerGroup = {clearLayers:()=>void;addLayer:(layer:unknown)=>void}
const world=CATALOG_WORLD_VIEWPORT
const equal=(a:CatalogViewport|null,b:CatalogViewport|null)=>JSON.stringify(a)===JSON.stringify(b)
type Activation={key:string; isCurrent:()=>boolean; retire:()=>void}
type Receipt={lease:Activation; data?:CatalogSpatialResponse; error?:true}
type Selection={lease:Activation; marker:CatalogSpatialMarker; place?:CatalogPlace; error?:true}
export default function CatalogSpatialMap({filters,locale,height,active}:CatalogSpatialMapProps) {
  const {t}=useTranslation()
  const scope=useCatalogSpatialScope(active && !!filters)
  const canvas=useRef<HTMLDivElement>(null)
  const mapRef=useRef<LeafletMap|null>(null)
  const groupRef=useRef<LayerGroup|null>(null)
  const libraryRef=useRef<typeof import('leaflet')|null>(null)
  const [mapReady,setMapReady]=useState(false)
  const [mapFailed,setMapFailed]=useState(false)
  const [mapRetry,setMapRetry]=useState(0)
  // Initial world coverage is explicit and not an inference from Mercator's
  // clipped visible latitude. Subsequent camera changes use actual viewport.
  const [camera,setCamera]=useState<{viewport:CatalogViewport|null;epoch:number}>({viewport:world,epoch:0})
  const viewport=camera.viewport
  const changeViewport=useCallback((next:CatalogViewport|null)=>setCamera(old=>equal(old.viewport,next)?old:{viewport:next,epoch:old.epoch+1}),[])
  const [retry,setRetry]=useState(0)
  const [receipt,setReceipt]=useState<Receipt|null>(null)
  const [selection,setSelection]=useState<Selection|null>(null)
  const requestKey=scope&&filters&&viewport?JSON.stringify([scope.key,filters,viewport,camera.epoch,retry,locale]):null
  const leaseRef=useRef<Activation|null>(null)
  const current=receipt&&receipt.lease.key===requestKey&&receipt.lease.isCurrent()&&scope?.isCurrent()?receipt:null
  const data=current?.data
  const selected=selection&&selection.lease.key===requestKey&&selection.lease.isCurrent()&&scope?.isCurrent()?selection:null
  const readRef=useRef<AbortController|null>(null)
  const selectRef=useRef<AbortController|null>(null)
  const selectionSerial=useRef(0)
  const retireRead=useCallback(()=>{readRef.current?.abort()},[])
  const retireSelection=useCallback(()=>{selectRef.current?.abort();selectionSerial.current++},[])
  useLayoutEffect(()=>{
    if(!requestKey||!scope)return
    let live=true
    const lease:Activation={key:requestKey,isCurrent:()=>live&&leaseRef.current===lease&&scope.isCurrent(),retire:()=>{live=false}}
    leaseRef.current=lease
    return ()=>{lease.retire();if(leaseRef.current===lease)leaseRef.current=null;retireRead();retireSelection()}
  },[requestKey,scope,retireRead,retireSelection])
  useEffect(()=>{
    let disposed=false
    let instance:LeafletMap|undefined
    setMapReady(false);setMapFailed(false)
    void loadLeafletRuntime().then(({L})=>{
      if(disposed||!canvas.current)return
      libraryRef.current=L
      const map:LeafletMap=L.map(canvas.current,{minZoom:0,maxZoom:Math.min(22,getThemedBaseMaxZoom()),maxBounds:[[-85,-180],[85,180]],maxBoundsViscosity:1,worldCopyJump:false,zoomControl:true}).setView([0,0],0)
      instance=map
      mapRef.current=map
      attachTileRetry(L.tileLayer(getThemedBaseTileUrl(),{attribution:getThemedBaseAttribution(),maxZoom:getThemedBaseMaxZoom(),noWrap:true,bounds:[[-85,-180],[85,180]],crossOrigin:getOsmTileCrossOrigin()})).addTo(instance)
      groupRef.current=L.layerGroup().addTo(instance)
      const camera=()=>{
        if(!instance||disposed)return
        const b=instance.getBounds(), z=instance.getZoom()
        const box=[Math.max(-180,b.getWest()),Math.max(-90,b.getSouth()),Math.min(180,b.getEast()),Math.min(90,b.getNorth())]
        const next=normalizeCatalogViewport(box,z)
        changeViewport(next)
      }
      map.on('moveend zoomend',camera)
      setMapReady(true)
    }).catch(()=>{if(!disposed)setMapFailed(true)})
    return ()=>{disposed=true;instance?.remove();mapRef.current=null;groupRef.current=null;libraryRef.current=null}
  },[mapRetry,changeViewport])
  useEffect(()=>{
    retireSelection();setSelection(null)
    if(!requestKey||!scope||!filters||!viewport)return
    const lease=leaseRef.current
    if(!lease||lease.key!==requestKey||!lease.isCurrent())return
    const scoped={...scope,isCurrent:lease.isCurrent}
    const controller=new AbortController();readRef.current=controller
    const timer=setTimeout(()=>{
      if(!lease.isCurrent()||controller.signal.aborted)return
      void fetchCatalogSpatial(filters,viewport,scoped,controller.signal).then(result=>{
        if(!controller.signal.aborted&&lease.isCurrent())setReceipt({lease,data:result})
      }).catch(()=>{if(!controller.signal.aborted&&lease.isCurrent())setReceipt({lease,error:true})})
    },150)
    return ()=>{clearTimeout(timer);controller.abort();if(readRef.current===controller)readRef.current=null;retireSelection()}
  },[requestKey,scope,filters,viewport,retireSelection])
  const currentLease=current?.lease
  const select=useCallback((item:CatalogSpatialMarker,lease:Activation|undefined=currentLease)=>{
    if(!lease||!lease.isCurrent()||!scope||!data?.markers.includes(item))return
    const scoped={...scope,isCurrent:lease.isCurrent}
    selectRef.current?.abort()
    const serial=++selectionSerial.current, controller=new AbortController();selectRef.current=controller
    setSelection({lease,marker:item})
    const matches=()=>serial===selectionSerial.current&&!controller.signal.aborted&&lease.isCurrent()
    void fetchCatalogSpatialLeaf(item,locale,scoped,controller.signal).then(place=>{
      if(matches())setSelection({lease,marker:item,place})
    }).catch(()=>{if(matches())setSelection({lease,marker:item,error:true})})
  },[currentLease,data,locale,scope])
  const zoom=useCallback((cluster:CatalogCluster,lease:Activation|undefined=currentLease)=>{
    if(!lease?.isCurrent()||!data?.clusters.includes(cluster)||!mapRef.current)return
    const map=mapRef.current,[w,s,e,n]=cluster.bounds
    if(w===e&&s===n)map.setView([cluster.center.lat,cluster.center.lng],Math.min(14,map.getZoom()+2))
    else map.fitBounds([[s,w],[n,e]],{padding:[24,24],maxZoom:14})
  },[currentLease,data])
  // Draw only a current, validated bounded receipt, not cached catalog rows.
  useLayoutEffect(()=>{
    const L=libraryRef.current, group=groupRef.current
    if(!L||!group)return
    group.clearLayers()
    if(!mapReady||!data||!currentLease||data.status!=='complete')return
    let layerCurrent=true
    const keyboardBindings:Array<()=>void>=[]
    const add=(coord:{lat:number;lng:number},label:string,action:()=>void,count?:number)=>{
      const node=document.createElement('span');node.textContent=count===undefined?'•':String(count)
      node.style.cssText='display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;border:2px solid white;color:white;background:#225c9b;font:bold 16px sans-serif;'
      const marker=L.marker([coord.lat,coord.lng],{icon:L.divIcon({html:node,className:'catalog-spatial-marker',iconSize:[34,34],iconAnchor:[17,17]}),title:label,alt:label,keyboard:true})
      const activate=()=>{if(layerCurrent&&currentLease.isCurrent())action()}
      marker.on('click',activate)
      group.addLayer(marker)
      const icon=marker.getElement()
      if(!icon)return
      icon.setAttribute('aria-label',label)
      const unbind=bindLeafletMarkerKeyboard(icon,{onActivate:activate})
      if(unbind)keyboardBindings.push(unbind)
    }
    for(const c of data.clusters)add(c.center,t('map:screens.tabs.PlacesCatalogMap.clusterAction',{count:c.count}),()=>zoom(c,currentLease),c.count)
    for(const m of data.markers)add(m,t('map:screens.tabs.PlacesCatalogMap.placeAction',{id:m.id}),()=>select(m,currentLease))
    // Retire callbacks even if the same request lease survives a redraw, before
    // removing its layers. Locale/receipt/owner changes rebuild exact labels
    // and callbacks; unrelated selection state does not.
    return ()=>{
      layerCurrent=false
      for(const unbind of keyboardBindings)unbind()
      group.clearLayers()
    }
  },[mapReady,data,currentLease,requestKey,locale,t,select,zoom])
  useEffect(()=>{retireSelection();setSelection(null)},[locale,retireSelection])
  const link=selected?.place?toPlacesCatalogMapMarker(selected.place).articleUrl:undefined
  const reset=()=>{mapRef.current?.setView([0,0],0,{animate:false});changeViewport(world)}
  const retryMap=()=>{leaseRef.current?.retire();retireRead();retireSelection();setReceipt(null);setSelection(null);setMapReady(false);setCamera(old=>({viewport:world,epoch:old.epoch+1}));setMapRetry(x=>x+1)}
  return <section>
    <div role="status" data-testid="places-map-count">
      {data?t('map:screens.tabs.PlacesCatalogMap.spatialCount',{shown:data.visible,total:data.total,unknown:data.unknown}):(current?.error?t('map:screens.tabs.PlacesCatalogMap.spatialError'):t('map:screens.tabs.PlacesCatalogMap.spatialLoading'))}
    </div>
    {data?.status==='too-dense'?<p role="status">{t('map:screens.tabs.PlacesCatalogMap.tooDense')}</p>:null}
    {current?.error?<button onClick={()=>setRetry(x=>x+1)}>{t('map:screens.tabs.PlacesCatalogMap.retry')}</button>:null}
    <button onClick={reset}>{t('map:screens.tabs.PlacesCatalogMap.world')}</button>
    {mapFailed?<button onClick={retryMap}>{t('map:screens.tabs.PlacesCatalogMap.retry')}</button>:null}
    <div ref={canvas} aria-label={t('map:screens.tabs.PlacesCatalogMap.title')} style={{height,width:'100%'}}/>
    {data?.status==='complete'&&data.markers.length>0?<select aria-label={t('map:screens.tabs.PlacesCatalogMap.selectPlace')} value={selected?.marker.id??''} onChange={event=>{const marker=data.markers.find(m=>String(m.id)===event.target.value);if(marker)select(marker)}}>
      <option value="" disabled>{t('map:screens.tabs.PlacesCatalogMap.selectPlace')}</option>
      {data.markers.map(m=><option key={m.id} value={m.id}>{t('map:screens.tabs.PlacesCatalogMap.placeAction',{id:m.id})} ({m.lat}, {m.lng})</option>)}
    </select>:null}
    {selected?<aside role="status">
      {selected.place?<><strong>{selected.place.title}</strong><p>{selected.marker.lat}, {selected.marker.lng}</p>{link?<a href={link}>{t('map:screens.tabs.PlacesCatalogMap.article')}</a>:null}</>:(selected.error?t('map:screens.tabs.PlacesCatalogMap.spatialError'):t('map:screens.tabs.PlacesCatalogMap.spatialLoading'))}
      {selected.error?<button onClick={()=>select(selected.marker)}>{t('map:screens.tabs.PlacesCatalogMap.retry')}</button>:null}
    </aside>:null}
  </section>
}
