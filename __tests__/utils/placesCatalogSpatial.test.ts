import { CATALOG_WORLD_VIEWPORT, decodeCatalogSpatialResponse, matchesCatalogSpatialMarker, normalizeCatalogViewport } from '@/utils/placesCatalogSpatial'

const world=CATALOG_WORLD_VIEWPORT
const cluster=(id='catalog:0:2:1',count=462,bounds={west:20,east:30,south:48,north:55},center={lat:50,lng:25})=>({id,count,bounds,center})
const leaf=(id=7,lat=50,lng=100,place_id:string|null=null)=>({id,lat,lng,place_id,count:1})
const raw=(markers:unknown[],clusters:unknown[],counts:Record<string,number>={},viewport=world)=>({
  bbox:[...viewport.bbox],zoom:viewport.zoom,total_count:463,valid_count:463,unknown_count:0,visible_count:463,bucket_count:markers.length+clusters.length,max_items:512,markers,clusters,...counts,
})
describe('catalog spatial exact server receipt',()=>{
  it('covers the full 463 filtered groups without page payload',()=>{
    const result=decodeCatalogSpatialResponse(raw([leaf()],[cluster()]),world,200)
    expect(result).toMatchObject({status:'complete',total:463,visible:463,bucketCount:2})
    expect(result.markers).toEqual([{id:7,placeId:null,lat:50,lng:100}])
  })
  it('counts valid and unknown globally, but only visible viewport buckets',()=>{
    const viewport=normalizeCatalogViewport([18,45,24,55],7)!
    const result=decodeCatalogSpatialResponse(raw([leaf(9,50,20)],[],{
      total_count:463,valid_count:460,unknown_count:3,visible_count:1,
    },viewport),viewport,200)
    expect(result).toMatchObject({total:463,valid:460,unknown:3,visible:1})
  })
  it('accepts 1/1 narrow PL piwo geometry and exact canonical UUID',()=>{
    const viewport=normalizeCatalogViewport([18,45,24,55],14)!
    const placeId='12345678-1234-1234-1234-123456789abc'
    const result=decodeCatalogSpatialResponse(raw([leaf(9,50.1234567,20.7654321,placeId)],[],{
      total_count:1,valid_count:1,unknown_count:0,visible_count:1,
    },viewport),viewport,200)
    const marker=result.markers[0]
    expect(matchesCatalogSpatialMarker({id:9,place_id:placeId,lat:50.1234567,lng:20.7654321},marker,null)).toBe(true)
    expect(matchesCatalogSpatialMarker({id:9,place_id:placeId,lat:50.1234567,lng:20.7654321,viewer_id:'104'},marker,'104')).toBe(true)
    expect(matchesCatalogSpatialMarker({id:9,place_id:placeId,lat:50.1234567,lng:20.7654321,viewer_id:'104'},marker,'1')).toBe(false)
    expect(matchesCatalogSpatialMarker({id:9,place_id:placeId,lat:50.1234567,lng:20.7654321,requested_id:11},marker,null)).toBe(false)
    expect(matchesCatalogSpatialMarker({id:9,place_id:placeId,lat:50.1234568,lng:20.7654321},marker,null)).toBe(false)
  })
  it('does not erase absent versus explicit legacy null or alias rebound',()=>{
    const marker={id:7,placeId:null,lat:50,lng:100}
    expect(matchesCatalogSpatialMarker({id:7,place_id:null,lat:50,lng:100},marker,null)).toBe(true)
    for(const response of [{id:7,lat:50,lng:100},{id:7,place_id:null,lat:50,lng:100,canonical_id:7},{id:7,place_id:null,lat:'50',lng:100},{id:7,place_id:null,lat:50,lng:100,viewer_id:'104'}]) {
      expect(matchesCatalogSpatialMarker(response,marker,null)).toBe(false)
    }
  })
  it('accepts co-located groups at singleton zoom but rejects clusters and duplicate canonical identity',()=>{
    const view=normalizeCatalogViewport([18,45,24,55],14)!
    const counts={total_count:2,valid_count:2,unknown_count:0,visible_count:2}
    expect(decodeCatalogSpatialResponse(raw([leaf(1,50,20),leaf(2,50,20)],[],counts,view),view,200).markers).toHaveLength(2)
    expect(()=>decodeCatalogSpatialResponse(raw([],[cluster('catalog:14:0:0',2)],counts,view),view,200)).toThrow()
    const uuid='12345678-1234-1234-1234-123456789abc'
    expect(()=>decodeCatalogSpatialResponse(raw([leaf(1,50,20,uuid),leaf(2,50,20+0.0000001,uuid)],[],counts,view),view,200)).toThrow()
  })
  it('accepts exact co-located cluster bounds; rejects inconsistent occupancy and cell IDs',()=>{
    const counts={total_count:3,valid_count:3,unknown_count:0,visible_count:3}
    const degenerate=cluster('catalog:0:2:1',2,{west:20,east:20,south:50,north:50},{lat:50,lng:20})
    expect(decodeCatalogSpatialResponse(raw([leaf(2,50,100)],[degenerate],counts),world,200).visible).toBe(3)
    expect(()=>decodeCatalogSpatialResponse(raw([leaf(2,50,20)],[degenerate],counts),world,200)).toThrow()
    expect(()=>decodeCatalogSpatialResponse(raw([leaf(2,50,100)],[{...degenerate,id:'catalog:0:3:1'}],counts),world,200)).toThrow()
  })
  it('uses exact Decimal7 boundary cells and inclusive WGS84 extrema',()=>{
    const view=normalizeCatalogViewport([-180,-90,180,90],13)!
    const counts={total_count:2,valid_count:2,unknown_count:0,visible_count:2}
    expect(decodeCatalogSpatialResponse(raw([leaf(1,90,180),leaf(2,89.9999999,179.9999999)],[],counts,view),view,200).markers).toHaveLength(2)
    expect(()=>decodeCatalogSpatialResponse(raw([leaf(1,50.12345678,20),leaf(2,90,180)],[],counts,view),view,200)).toThrow()
  })
  it('permits explicit too-dense 422 totals but never partial markers or malformed finite counts',()=>{
    const counts={total_count:600,valid_count:600,unknown_count:0,visible_count:600,bucket_count:513}
    expect(decodeCatalogSpatialResponse(raw([],[],counts),world,422)).toMatchObject({status:'too-dense',visible:600,bucketCount:513})
    expect(()=>decodeCatalogSpatialResponse(raw([leaf()],[],counts),world,422)).toThrow()
    expect(()=>decodeCatalogSpatialResponse(raw([],[],counts),world,200)).toThrow()
  })
  it.each([
    {total_count:463.5},{valid_count:464},{unknown_count:1},{visible_count:464},{bucket_count:464},{max_items:513},{zoom:1},{bbox:[-179,-90,180,90]},
  ])('rejects malformed or wrong-scope receipt %j',mutation=>{
    expect(()=>decodeCatalogSpatialResponse({...raw([leaf()],[cluster()]),...mutation},world,200)).toThrow()
  })
  it('rejects dateline wrapped, nonfinite, zero area, excessive span, and invalid zoom',()=>{
    for(const bounds of [[170,-30,-150,50],[0,0,0,1],[0,0,Infinity,1],[-190,-90,190,90]])expect(normalizeCatalogViewport(bounds,2,true)).toBeNull()
    expect(normalizeCatalogViewport([-180,-90,180,90],23)).toBeNull()
    expect(normalizeCatalogViewport([-181,-91,100,80],2,true)).toEqual({bbox:[-180,-90,100,80],zoom:2})
  })
})
