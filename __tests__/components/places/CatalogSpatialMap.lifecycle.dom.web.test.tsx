/** @jest-environment jsdom */
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import CatalogSpatialMap from '@/components/places/CatalogSpatialMap.web'
import {fetchCatalogSpatial,fetchCatalogSpatialLeaf,type CatalogSpatialFilters} from '@/api/placesSpatial'
import {CATALOG_WORLD_VIEWPORT, type CatalogSpatialResponse} from '@/utils/placesCatalogSpatial'
import type {CatalogSpatialScope} from '@/hooks/useCatalogSpatialScope'
const marker={id:7,placeId:null,lat:50,lng:20}
const other={id:8,placeId:null,lat:49,lng:21}
const mockClear=jest.fn(),mockAdd=jest.fn()
let mockScope:CatalogSpatialScope
let mockCamera:()=>void
let mockFailMapRegistration=false
let mockBounds=[-180,-90,180,90],mockZoom=0
let mockActions:Array<()=>void>=[]
let mockLabels:string[]=[]
const defaultTranslate=(key:string,params?:object)=>key+JSON.stringify(params??{})
let mockTranslate=defaultTranslate
jest.mock('@/hooks/useCatalogSpatialScope',()=>({useCatalogSpatialScope:()=>mockScope}))
jest.mock('@/api/placesSpatial',()=>({fetchCatalogSpatial:jest.fn(),fetchCatalogSpatialLeaf:jest.fn()}))
jest.mock('@/i18n/LocaleProvider',()=>({useTranslation:()=>({t:mockTranslate})}))
jest.mock('@/utils/mapWebLayers',()=>({attachTileRetry:(layer:unknown)=>layer}))
jest.mock('@/config/mapWebLayers',()=>({getThemedBaseAttribution:()=>'',getThemedBaseMaxZoom:()=>19,getThemedBaseTileUrl:()=>'/tiles',getOsmTileCrossOrigin:()=>false}))
jest.mock('@/utils/placesCatalogMapMarker',()=>({toPlacesCatalogMapMarker:()=>({articleUrl:'/travels/piwo'})}))
jest.mock('@/utils/loadLeafletRuntime',()=>({loadLeafletRuntime:async()=>{
  const map={setView:()=>map,getZoom:()=>mockZoom,getBounds:()=>({getWest:()=>mockBounds[0],getSouth:()=>mockBounds[1],getEast:()=>mockBounds[2],getNorth:()=>mockBounds[3]}),on:(_events:string,cb:()=>void)=>{mockCamera=cb;if(mockFailMapRegistration){cb();throw new Error('fixture map registration failed')}},remove:jest.fn(),fitBounds:jest.fn()}
  const group={addTo:()=>group,clearLayers:mockClear,addLayer:mockAdd}
  return {L:{map:()=>map,tileLayer:()=>({addTo:jest.fn()}),layerGroup:()=>group,divIcon:()=>({}),marker:(_coord:unknown,options:{title:string})=>{mockLabels.push(options.title);return {on:(_event:string,cb:()=>void)=>mockActions.push(cb)}}}}
}}))
const result=(viewport=CATALOG_WORLD_VIEWPORT,markers=[marker],total=463):CatalogSpatialResponse=>({viewport,status:'complete',total,valid:total,unknown:0,visible:markers.length,bucketCount:markers.length,clusters:[],markers})
const deferred=<T,>()=>{let resolve!:(value:T)=>void;const promise=new Promise<T>(res=>{resolve=res});return{promise,resolve}}
const firstFilters:CatalogSpatialFilters={categories:[],country:null}
const nextFilters:CatalogSpatialFilters={q:'piwo',country:'PL',categories:[]}
const advance=async()=>{await act(async()=>{jest.advanceTimersByTime(200);await Promise.resolve()})}
let box:HTMLDivElement,root:ReturnType<typeof createRoot>,current=true
beforeEach(()=>{jest.useFakeTimers();jest.clearAllMocks();mockActions=[];mockLabels=[];mockTranslate=defaultTranslate;mockFailMapRegistration=false;mockBounds=[-180,-90,180,90];mockZoom=0;current=true;mockScope={owner:null,key:'A',isCurrent:()=>current};box=document.createElement('div');document.body.appendChild(box);root=createRoot(box)})
afterEach(async()=>{await act(async()=>root.unmount());box.remove();jest.useRealTimers()})
it('debounces filtered viewport, retires old data and old leaf selection',async()=>{
  const old=deferred<CatalogSpatialResponse>(),latest=deferred<CatalogSpatialResponse>()
  jest.mocked(fetchCatalogSpatial).mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)
  const render=async(filters=firstFilters)=>await act(async()=>root.render(<CatalogSpatialMap active filters={filters} locale="en" height={400}/>))
  await render();await advance()
  expect(fetchCatalogSpatial).toHaveBeenCalledWith(firstFilters,CATALOG_WORLD_VIEWPORT,expect.objectContaining({owner:mockScope.owner,key:mockScope.key,isCurrent:expect.any(Function)}),expect.any(AbortSignal))
  await render(nextFilters);await advance()
  await act(async()=>{latest.resolve(result(CATALOG_WORLD_VIEWPORT,[marker],1));old.resolve(result(CATALOG_WORLD_VIEWPORT,[other],463))})
  expect(box.querySelector('[data-testid="places-map-count"]')?.textContent).toContain('"total":1')
  const oldClick=mockActions[mockActions.length-1]
  mockZoom=14;mockBounds=[18,45,24,55]
  const view={bbox:[18,45,24,55] as const,zoom:14}
  jest.mocked(fetchCatalogSpatial).mockResolvedValueOnce(result(view,[marker],1))
  await act(async()=>mockCamera());await advance()
  expect(fetchCatalogSpatial).toHaveBeenLastCalledWith(nextFilters,view,expect.objectContaining({owner:mockScope.owner,key:mockScope.key,isCurrent:expect.any(Function)}),expect.any(AbortSignal))
  await act(async()=>oldClick())
  expect(fetchCatalogSpatialLeaf).not.toHaveBeenCalled()
  const leaf=deferred<Awaited<ReturnType<typeof fetchCatalogSpatialLeaf>>>()
  jest.mocked(fetchCatalogSpatialLeaf).mockReturnValueOnce(leaf.promise)
  await act(async()=>mockActions[mockActions.length-1]())
  expect(fetchCatalogSpatialLeaf).toHaveBeenCalledWith(marker,'en',expect.objectContaining({owner:mockScope.owner,key:mockScope.key,isCurrent:expect.any(Function)}),expect.any(AbortSignal))
  current=false
  mockScope={owner:'104',key:'B',isCurrent:()=>true}
  await render(nextFilters)
  await act(async()=>leaf.resolve({title:'STALE-A'} as Awaited<ReturnType<typeof fetchCatalogSpatialLeaf>>))
  expect(box.textContent).not.toContain('STALE-A')
})

it('does not rebuild layers on selection state, but retires a same-lease redraw and binds new locale labels',async()=>{
  jest.mocked(fetchCatalogSpatial).mockResolvedValue(result())
  const leaf=deferred<Awaited<ReturnType<typeof fetchCatalogSpatialLeaf>>>()
  jest.mocked(fetchCatalogSpatialLeaf).mockReturnValueOnce(leaf.promise)
  const render=async(locale:'en'|'pl'='en')=>await act(async()=>root.render(<CatalogSpatialMap active filters={firstFilters} locale={locale} height={400}/>))
  await render();await advance()
  const oldClick=mockActions[mockActions.length-1],initialLayers=mockAdd.mock.calls.length
  expect(initialLayers).toBeGreaterThan(0)
  expect(mockLabels[mockLabels.length-1]).toContain('placeAction')
  await act(async()=>oldClick())
  expect(fetchCatalogSpatialLeaf).toHaveBeenCalledTimes(1)
  expect(mockAdd).toHaveBeenCalledTimes(initialLayers)

  // A translation revision can redraw the same live receipt without a new
  // network request/owner lease. The removed marker must no longer select.
  mockTranslate=(key,params)=>'revision:'+defaultTranslate(key,params)
  await render()
  expect(mockLabels[mockLabels.length-1]).toContain('revision:')
  expect(mockActions[mockActions.length-1]).not.toBe(oldClick)
  const sameLeaseClick=mockActions[mockActions.length-1]
  await act(async()=>oldClick())
  expect(fetchCatalogSpatialLeaf).toHaveBeenCalledTimes(1)

  mockTranslate=(key,params)=>'pl:'+defaultTranslate(key,params)
  await render('pl');await advance()
  expect(mockLabels[mockLabels.length-1]).toContain('pl:')
  await act(async()=>{sameLeaseClick();leaf.resolve({title:'STALE-EN'} as Awaited<ReturnType<typeof fetchCatalogSpatialLeaf>>)})
  expect(fetchCatalogSpatialLeaf).toHaveBeenCalledTimes(1)
  expect(box.textContent).not.toContain('STALE-EN')
  jest.mocked(fetchCatalogSpatialLeaf).mockResolvedValueOnce({title:'CURRENT-PL'} as Awaited<ReturnType<typeof fetchCatalogSpatialLeaf>>)
  await act(async()=>mockActions[mockActions.length-1]())
  expect(fetchCatalogSpatialLeaf).toHaveBeenLastCalledWith(marker,'pl',expect.objectContaining({key:'A'}),expect.any(AbortSignal))
  expect(box.textContent).toContain('CURRENT-PL')
})

it('retained marker callback after unmount and identical remount is retired synchronously',async()=>{
  jest.mocked(fetchCatalogSpatial).mockResolvedValue(result())
  await act(async()=>root.render(<CatalogSpatialMap active filters={firstFilters} locale="en" height={400}/>));await advance()
  const staleClick=mockActions[mockActions.length-1]
  const staleScope=jest.mocked(fetchCatalogSpatial).mock.calls[0][2]
  const staleSignal=jest.mocked(fetchCatalogSpatial).mock.calls[0][3]
  await act(async()=>root.render(null))
  expect(staleScope.isCurrent()).toBe(false)
  expect(staleSignal.aborted).toBe(true)
  await act(async()=>root.render(<CatalogSpatialMap active filters={firstFilters} locale="en" height={400}/>));await advance()
  await act(async()=>staleClick())
  expect(fetchCatalogSpatialLeaf).not.toHaveBeenCalled()
})

it('map runtime retry retires previous camera receipt and restarts world scope',async()=>{
  mockFailMapRegistration=true
  mockBounds=[18,45,24,55];mockZoom=14
  const narrow={bbox:[18,45,24,55] as const,zoom:14}
  jest.mocked(fetchCatalogSpatial).mockResolvedValueOnce(result(narrow,[marker],1)).mockResolvedValueOnce(result())
  await act(async()=>root.render(<CatalogSpatialMap active filters={firstFilters} locale="en" height={400}/>));await advance()
  expect(fetchCatalogSpatial).toHaveBeenLastCalledWith(firstFilters,narrow,expect.anything(),expect.anything())
  const button=Array.from(box.querySelectorAll('button')).find(b=>b.textContent?.includes('retry'))!
  mockFailMapRegistration=false;mockZoom=0;mockBounds=[-180,-90,180,90]
  await act(async()=>button.click());await advance()
  expect(fetchCatalogSpatial).toHaveBeenLastCalledWith(firstFilters,CATALOG_WORLD_VIEWPORT,expect.anything(),expect.anything())
  expect(box.querySelector('[data-testid="places-map-count"]')?.textContent).toContain('"total":463')
})
