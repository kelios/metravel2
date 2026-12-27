/** Exact wire contract for /places/catalog/clusters/. Never reinterpret malformed
 * response data as an empty map or as a different canonical place. */
export type CatalogBBox = readonly [west: number, south: number, east: number, north: number]
export type CatalogViewport = Readonly<{bbox: CatalogBBox; zoom: number}>
export type CatalogCoordinate = Readonly<{lat: number; lng: number}>
export type CatalogCluster = Readonly<{id: string; count: number; center: CatalogCoordinate; bounds: CatalogBBox}>
export type CatalogSpatialMarker = CatalogCoordinate & Readonly<{id: number; placeId: string | null}>
export type CatalogSpatialResponse = Readonly<{
  viewport: CatalogViewport; total: number; valid: number; unknown: number; visible: number; bucketCount: number
  status: 'complete' | 'too-dense'; clusters: readonly CatalogCluster[]; markers: readonly CatalogSpatialMarker[]
}>
export const CATALOG_MAX_ITEMS = 512
export const CATALOG_SINGLETON_ZOOM = 14
export const CATALOG_WORLD_VIEWPORT: CatalogViewport = Object.freeze({bbox: Object.freeze([-180,-90,180,90]) as CatalogBBox,zoom: 0})
const SCALE = 10_000_000
const validCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const validNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const own = (value: object,key: string) => Object.prototype.hasOwnProperty.call(value,key)
const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
const invalid = (): never => { throw new Error('Invalid catalog spatial response') }

function decodeBBox(value: unknown): CatalogBBox | null {
  if (!Array.isArray(value) || value.length !== 4 || !value.every(validNumber)) return null
  const [west,south,east,north]=value
  return west>=-180 && west<east && east<=180 && south>=-90 && south<north && north<=90
    ? [west,south,east,north] : null
}
export function normalizeCatalogViewport(bounds: unknown, zoom: unknown, clip=false): CatalogViewport | null {
  if (!Array.isArray(bounds) || bounds.length!==4 || !bounds.every(validNumber) || !validNumber(zoom) || zoom<0 || zoom>22) return null
  const [w,s,e,n]=bounds
  // Only a genuinely intersecting, non-wrapped viewport may be clipped.
  if (w>=e || s>=n || e-w>360 || n-s>180) return null
  const bbox=decodeBBox(clip?[Math.max(-180,w),Math.max(-90,s),Math.min(180,e),Math.min(90,n)]:bounds)
  return bbox ? {bbox,zoom:Math.floor(zoom)} : null
}
const equalBBox=(a: CatalogBBox,b: CatalogBBox)=>a.every((v,i)=>v===b[i])
const coordinateIn=(value: CatalogCoordinate,bbox: CatalogBBox)=>value.lng>=bbox[0]&&value.lng<=bbox[2]&&value.lat>=bbox[1]&&value.lat<=bbox[3]

/** Backend point columns are Decimal(?,7). Reconstruct the exact integer
 * numerator, not a floating floor near a grid boundary. BigInt avoids the
 * product losing precision at zoom 22. Cluster averages are not Decimal7. */
function decimal7(value: unknown): bigint | null {
  if (!validNumber(value)) return null
  const integer=Math.round(value*SCALE)
  return Number.isSafeInteger(integer)&&integer/SCALE===value ? BigInt(integer) : null
}
function gridCell(point: CatalogCoordinate,zoom: number): string | null {
  const x=decimal7(point.lng), y=decimal7(point.lat)
  if (x===null||y===null) return null
  const cells=BigInt(2**zoom), denom=BigInt(90*SCALE)
  return `${(x+2n*denom)*cells/denom}:${(y+denom)*cells/denom}`
}
function coordinate(value: unknown, bbox: CatalogBBox, exact=false): CatalogCoordinate {
  if (!record(value) || !validNumber(value.lat) || !validNumber(value.lng)) return invalid()
  const point={lat:value.lat,lng:value.lng}
  if (!coordinateIn(point,bbox) || (exact&&(decimal7(point.lat)===null||decimal7(point.lng)===null))) return invalid()
  return point
}
function clusterBounds(value: unknown, bbox: CatalogBBox): CatalogBBox {
  if (!record(value)) return invalid()
  const {west,south,east,north}=value
  if (![west,south,east,north].every(validNumber)) return invalid()
  const bounds=[west,south,east,north] as CatalogBBox
  if (bounds[0]>bounds[2]||bounds[1]>bounds[3]||
      !coordinateIn({lng:bounds[0],lat:bounds[1]},bbox)||!coordinateIn({lng:bounds[2],lat:bounds[3]},bbox)||
      bounds.some(v=>decimal7(v)===null)) return invalid()
  return bounds
}

export function decodeCatalogSpatialResponse(raw: unknown, requested: CatalogViewport, httpStatus: 200|422): CatalogSpatialResponse {
  const viewport=normalizeCatalogViewport(requested.bbox,requested.zoom)
  if (!viewport||viewport.zoom!==requested.zoom||!record(raw)) return invalid()
  const {total_count:total,valid_count:valid,unknown_count:unknown,visible_count:visible,bucket_count:bucketCount,max_items:maxItems}=raw
  if (!validCount(total)||!validCount(valid)||!validCount(unknown)||!validCount(visible)||!validCount(bucketCount)||
    maxItems!==CATALOG_MAX_ITEMS||valid>total||unknown!==total-valid||visible>valid||bucketCount>visible||
    (visible>0&&bucketCount===0)||raw.zoom!==viewport.zoom) return invalid()
  const echoed=decodeBBox(raw.bbox)
  if (!echoed||!equalBBox(echoed,viewport.bbox)||!Array.isArray(raw.clusters)||!Array.isArray(raw.markers)) return invalid()
  const base={viewport,total,valid,unknown,visible,bucketCount}
  if (httpStatus===422) {
    if (bucketCount<=CATALOG_MAX_ITEMS||raw.clusters.length||raw.markers.length) return invalid()
    return {...base,status:'too-dense',clusters:[],markers:[]}
  }
  if (httpStatus!==200||bucketCount>CATALOG_MAX_ITEMS||raw.clusters.length+raw.markers.length!==bucketCount||
    (viewport.zoom>=CATALOG_SINGLETON_ZOOM&&raw.clusters.length)) return invalid()
  const occupancy=new Set<string>(), ids=new Set<number>(), canonical=new Set<string>()
  let sum=0
  const add=(count: number)=>{sum+=count;if(!Number.isSafeInteger(sum)||sum>visible)invalid()}
  const occupy=(cell:string)=>{if(occupancy.has(cell))invalid();occupancy.add(cell)}
  const clusters: CatalogCluster[]=raw.clusters.map((row:unknown)=>{
    if(!record(row)||typeof row.id!=='string'||!validCount(row.count)||row.count<2)return invalid()
    const bounds=clusterBounds(row.bounds,viewport.bbox),center=coordinate(row.center,bounds)
    const cell=gridCell({lng:bounds[0],lat:bounds[1]},viewport.zoom)
    if(!cell||cell!==gridCell({lng:bounds[2],lat:bounds[3]},viewport.zoom)||row.id!==`catalog:${viewport.zoom}:${cell}`)return invalid()
    occupy(cell);add(row.count)
    return {id:row.id,count:row.count,center,bounds}
  })
  const markers: CatalogSpatialMarker[]=raw.markers.map((row:unknown)=>{
    if(!record(row)||!validCount(row.id)||row.id===0||row.count!==1||!own(row,'place_id')||(row.place_id!==null&&!isUuid(row.place_id)))return invalid()
    if(ids.has(row.id)||(row.place_id!==null&&canonical.has(row.place_id)))return invalid()
    const point=coordinate(row,viewport.bbox,true),cell=gridCell(point,viewport.zoom)
    if(!cell)return invalid()
    if(viewport.zoom<CATALOG_SINGLETON_ZOOM)occupy(cell)
    ids.add(row.id);if(row.place_id!==null)canonical.add(row.place_id);add(1)
    return {...point,id:row.id,placeId:row.place_id}
  })
  if(sum!==visible)return invalid()
  return {...base,status:'complete',clusters,markers}
}

/** Detail DTO must match exact selected leaf before a permissive public mapper
 * can erase explicit nullable identity, normalize aliases, or infer coordinates. */
export function matchesCatalogSpatialMarker(raw: unknown, marker: CatalogSpatialMarker, expectedViewer: string | null): boolean {
  if(!record(raw)||raw.id!==marker.id||!own(raw,'place_id')||raw.place_id!==marker.placeId||
    raw.lat!==marker.lat||raw.lng!==marker.lng||
    own(raw,'requested_id')||own(raw,'canonical_id')||raw.legacy_visible===true) return false
  return expectedViewer===null?!own(raw,'viewer_id'):raw.viewer_id===expectedViewer
}
