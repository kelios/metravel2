import { getApiOriginConfig } from '@/api/apiOriginConfig'
import { usesWebCookieAuth } from '@/utils/authPlatform'
import { fetchBoundedTextWithTimeout } from '@/utils/fetchWithTimeout'
import { ApiError } from '@/api/clientErrors'
import type { SupportedLocale } from '@/i18n'
import type { CatalogSpatialScope } from '@/hooks/useCatalogSpatialScope'
import { mapPlacesCatalogResponse, type CatalogPlace, type RawPlacesCatalogResponse } from '@/utils/placesCatalog'
import { decodeCatalogSpatialResponse,matchesCatalogSpatialMarker,normalizeCatalogViewport,type CatalogSpatialMarker,type CatalogSpatialResponse,type CatalogViewport } from '@/utils/placesCatalogSpatial'

const {baseUrl}=getApiOriginConfig()
const TIMEOUT=15_000
export type CatalogSpatialFilters=Readonly<{q?:string;categories:readonly string[];country?:string|null}>
const ensureCurrent=(scope:CatalogSpatialScope,signal:AbortSignal)=>{
  if(signal.aborted||!scope.isCurrent())throw new ApiError(409,'Catalog map scope changed.')
}

/** The endpoint returns public data with viewer-specific block visibility.
 * No global API helper fallback/retry, and the body deadline survives headers. */
async function readScopedSpatial(url:string,scope:CatalogSpatialScope,signal:AbortSignal):Promise<{status:number;payload:unknown}> {
  ensureCurrent(scope,signal)
  const abort=new AbortController()
  const cancel=()=>abort.abort()
  signal.addEventListener('abort',cancel,{once:true})
  const timer=setTimeout(cancel,TIMEOUT)
  try {
    ensureCurrent(scope,signal)
    const common={signal:abort.signal,cache:'no-store' as const,redirect:'error' as const,headers:{Accept:'application/json'}}
    // Spatial catalogue is web-only. HttpOnly cookie is the authenticated
    // credential, no async token acquisition or session fallback. A retained
    // scope cannot dispatch under a new mounted view or owner.
    if(scope.owner!==null&&!usesWebCookieAuth())throw new ApiError(400,'Catalog map is web-only.')
    ensureCurrent(scope,abort.signal)
    const response=await fetchBoundedTextWithTimeout(url,scope.owner===null
      ? {...common,credentials:'omit'}
      : {...common,credentials:'include',headers:{...common.headers,'X-MeTravel-Expected-Owner':scope.owner}},TIMEOUT,2*1024*1024,receipt=>{
        ensureCurrent(scope,abort.signal)
        if(receipt.status!==200&&receipt.status!==422)throw new ApiError(receipt.status,'Catalog map request unavailable.')
        const vary=new Set((receipt.headers.get('Vary')??'').toLowerCase().split(',').map(x=>x.trim()))
        if(!receipt.headers.get('Cache-Control')?.toLowerCase().includes('no-store')||
          !['authorization','cookie','x-metravel-expected-owner'].every(v=>vary.has(v)))throw new ApiError(502,'Invalid catalog map privacy receipt.')
      }).catch(error=>{
        if(error instanceof Error&&error.name==='BodyLimitError')throw new ApiError(502,'Catalog map response too large.')
        throw error
      })
    ensureCurrent(scope,abort.signal)
    const payload:unknown=JSON.parse(response.text)
    ensureCurrent(scope,abort.signal)
    return {status:response.status,payload}
  }finally{
    clearTimeout(timer)
    signal.removeEventListener('abort',cancel)
    abort.abort()
  }
}
export async function fetchCatalogSpatial(filters:CatalogSpatialFilters,viewport:CatalogViewport,scope:CatalogSpatialScope,signal:AbortSignal):Promise<CatalogSpatialResponse>{
  if(filters.categories.some(category=>category.includes(',')))throw new ApiError(400,'Unrepresentable catalog category.')
  const normalized=normalizeCatalogViewport(viewport.bbox,viewport.zoom)
  if(!normalized||normalized.zoom!==viewport.zoom)throw new ApiError(400,'Invalid catalog viewport.')
  const params=new URLSearchParams({bbox:normalized.bbox.join(','),zoom:String(normalized.zoom)})
  if(filters.q?.trim())params.set('q',filters.q.trim())
  if(filters.country?.trim())params.set('country',filters.country.trim())
  for(const category of [...new Set(filters.categories.map(x=>x.trim()).filter(Boolean))].sort())params.append('category',category)
  const response=await readScopedSpatial(`${baseUrl}/places/catalog/clusters/?${params}`,scope,signal)
  const decoded=decodeCatalogSpatialResponse(response.payload,normalized,response.status===422?422:200)
  ensureCurrent(scope,signal)
  return decoded
}
export async function fetchCatalogSpatialLeaf(marker:CatalogSpatialMarker,lang:SupportedLocale,scope:CatalogSpatialScope,signal:AbortSignal):Promise<CatalogPlace>{
  if(!Number.isSafeInteger(marker.id)||marker.id<=0)throw new ApiError(400,'Invalid catalog place.')
  const params=new URLSearchParams({lang})
  if(scope.owner!==null)params.set('viewer','session')
  const response=await readScopedSpatial(`${baseUrl}/places/${marker.id}/?${params}`,scope,signal)
  if(response.status!==200||!matchesCatalogSpatialMarker(response.payload,marker,scope.owner))throw new ApiError(409,'Catalog map place changed.')
  const place=mapPlacesCatalogResponse({results:[response.payload]} as unknown as RawPlacesCatalogResponse).places[0]
  ensureCurrent(scope,signal)
  if(!place||place.id!==String(marker.id))throw new ApiError(502,'Invalid catalog place.')
  return place
}
