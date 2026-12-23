/** @jest-environment jsdom */
import { captureOwnedLeafletRaster, collectReadyLeafletTiles, hasOwnedSnapshotStructure, markersInPaintOrder, ownedRoundedBoxGeometry, ownedRangeAlphabeticBaseline, ownedPinShadowFilter, drawOwnedPinShadow, paintOwnedRoundedBox, applyOwnedDarkTileFilter, normalizeOwnedDarkTilePane } from '@/utils/mapSnapshot/leafletRasterCompositor'

const rect = (x:number,y:number,width:number,height:number) => ({x,y,left:x,top:y,right:x+width,bottom:y+height,width,height,toJSON:()=>({})}) as DOMRect
function owned() {
  const container=document.createElement('div')
  container.id='metravel-map-snapshot-test';container.className='leaflet-container'
  jest.spyOn(container,'getBoundingClientRect').mockReturnValue(rect(-10000,-10000,300,200))
  const mapPane=document.createElement('div');mapPane.className='leaflet-pane leaflet-map-pane';mapPane.style.backgroundColor='transparent';container.appendChild(mapPane)
  const panes=['tile','overlay','shadow','marker','tooltip','popup'].map(name=>{
    const pane=document.createElement('div');pane.className='leaflet-pane leaflet-'+name+'-pane'+(name==='shadow'||name==='marker'?' leaflet-zoom-hide':'');pane.style.backgroundColor='transparent';mapPane.appendChild(pane);return pane
  })
  const layer=document.createElement('div');layer.className='leaflet-layer';layer.style.backgroundColor='transparent';panes[0].appendChild(layer)
  const pane=document.createElement('div');pane.className='leaflet-tile-container leaflet-zoom-animated';pane.style.backgroundColor='transparent';layer.appendChild(pane)
  const controls=document.createElement('div');controls.className='leaflet-control-container';controls.style.display='none';container.appendChild(controls)
  const attribution=document.createElement('div');attribution.dataset.testid='map-snapshot-attribution';attribution.textContent='© OpenStreetMap contributors';container.appendChild(attribution)
  document.body.appendChild(container)
  return {container,pane,layer,markers:panes[3],controls,attribution}

}
function tile(pane:HTMLElement,x:number,y:number,loaded:boolean,src='data:image/png;base64,fixture') {
  const img=document.createElement('img');img.className='leaflet-tile';img.style.backgroundColor='transparent';img.src=src;pane.appendChild(img)
  Object.defineProperties(img,{complete:{value:loaded},naturalWidth:{value:loaded?256:0},naturalHeight:{value:loaded?256:0}})
  jest.spyOn(img,'getBoundingClientRect').mockReturnValue(rect(x,y,256,256))
  return img
}
afterEach(()=>{document.body.innerHTML='';jest.restoreAllMocks()})
it('uses actual offscreen viewport offsets and only completed safe tiles, without a second fetch',()=>{
  const {container,pane}=owned()
  const left=tile(pane,-10030,-10020,true)
  tile(pane,-9774,-10020,false)
  tile(pane,-10030,-9764,true,'https://different.invalid/tile.png')
  const result=collectReadyLeafletTiles(container)
  expect(result.requested).toBe(3)
  expect(result.tiles).toEqual([{image:left,x:-30,y:-20,width:256,height:256,opacity:1,z:0}])
})
it('fails closed for missing ready tiles, live travel DOM or interactive popup, never fabricates bitmap',()=>{
  const {container,pane}=owned();tile(pane,-10000,-10000,false)
  expect(captureOwnedLeafletRaster(container,300,200,container)).toBeNull()
  container.id='live-article-map'
  expect(captureOwnedLeafletRaster(container,300,200,container)).toBeNull()
  container.id='metravel-map-snapshot-owned'
  const popup=document.createElement('div');popup.className='leaflet-popup';container.appendChild(popup)
  expect(captureOwnedLeafletRaster(container,300,200,container)).toBeNull()
})

it('recognizes only exact generated owned panes and actual hidden Leaflet control',()=>{
  const {container,pane,controls}=owned()
  expect(hasOwnedSnapshotStructure(container,container)).toBe(true)
  expect(hasOwnedSnapshotStructure(container,document.createElement('div'))).toBe(false)
  controls.style.display='block'
  expect(hasOwnedSnapshotStructure(container,container)).toBe(false)
  controls.style.display='none'
  const unexpected=document.createElement('div');pane.appendChild(unexpected)
  expect(hasOwnedSnapshotStructure(container,container)).toBe(false)
  unexpected.remove()
  const extra=document.createElement('div');container.appendChild(extra)
  expect(hasOwnedSnapshotStructure(container,container)).toBe(false)
})
it('uses effective marker z-index, preserving DOM order only on ties',()=>{
  const {container,markers}=owned()
  const make=(z:string)=>{
    const marker=document.createElement('div');marker.className='metravel-map-marker leaflet-marker-icon';marker.style.zIndex=z;markers.appendChild(marker);return marker
  }
  const front=make('12'),back=make('3'),same=make('12')
  expect(markersInPaintOrder(container)).toEqual([back,front,same])
  make('auto')
  expect(()=>markersInPaintOrder(container)).toThrow('Unsettled marker z-index')
})
it('rejects unsettled overlapping tile group opacity, not per-tile approximation',()=>{
  const {container,pane,layer}=owned()
  const a=tile(pane,-10030,-10020,true)
  tile(pane,-10020,-10010,true)
  layer.style.opacity='0.5'
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Unsettled tile group opacity')
  layer.style.opacity='1';a.style.opacity='0.5'
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Unsettled tile opacity')
})

it('accepts actual zoom-hide on settled marker and empty shadow panes only',()=>{
  const {container,markers}=owned()
  expect(markers.classList.contains('leaflet-zoom-hide')).toBe(true)
  expect(hasOwnedSnapshotStructure(container,container)).toBe(true)
  const tilePane=container.querySelector('.leaflet-tile-pane')!
  tilePane.classList.add('leaflet-zoom-hide')
  expect(hasOwnedSnapshotStructure(container,container)).toBe(false)
  tilePane.classList.remove('leaflet-zoom-hide')
  container.classList.add('leaflet-zoom-anim')
  expect(hasOwnedSnapshotStructure(container,container)).toBe(false)
  container.classList.remove('leaflet-zoom-anim')
  markers.style.visibility='hidden'
  expect(hasOwnedSnapshotStructure(container,container)).toBe(false)
  markers.style.visibility='visible';markers.classList.add('foreign-map')
  expect(hasOwnedSnapshotStructure(container,container)).toBe(false)
})

it('accepts known Leaflet plus-lighter only in one isolated transparent nonoverlapping level',()=>{
  const {container,pane,layer}=owned()
  pane.style.position='absolute';pane.style.zIndex='19';pane.style.backgroundColor='transparent'
  const a=tile(pane,-10030,-10020,true),b=tile(pane,-9774,-10020,true)
  for(const image of [a,b]) {
    image.classList.add('leaflet-tile-loaded');image.style.mixBlendMode='plus-lighter';image.style.backgroundColor='transparent'
  }
  expect(collectReadyLeafletTiles(container).tiles.map(t=>t.image)).toEqual([a,b])
  jest.spyOn(b,'getBoundingClientRect').mockReturnValue(rect(-9775,-10020,256,256))
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Overlapping blended tiles')
  jest.spyOn(b,'getBoundingClientRect').mockReturnValue(rect(-9774,-10020,256,256))
  const extraLevel=document.createElement('div');extraLevel.className='leaflet-tile-container';layer.appendChild(extraLevel)
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Unsupported blended tile group')
  extraLevel.remove()
  pane.style.backgroundColor='red'
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Painted tile ancestor')
  pane.style.backgroundColor='transparent';b.style.mixBlendMode='multiply'
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Unsupported tile effect')
})

it('refuses painted non-root tile ancestors, including layer, pane and map pane',()=>{
  const {container,pane,layer}=owned()
  const image=tile(pane,-10030,-10020,true)
  image.classList.add('leaflet-tile-loaded');image.style.mixBlendMode='plus-lighter'
  pane.style.position='absolute';pane.style.zIndex='19'
  const tilePane=layer.parentElement!,mapPane=tilePane.parentElement!
  expect(collectReadyLeafletTiles(container).tiles.map(t=>t.image)).toEqual([image])
  layer.style.backgroundColor='red'
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Painted tile ancestor')
  layer.style.backgroundColor='transparent';tilePane.style.border='1px solid red'
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Painted tile ancestor')
  tilePane.style.border='0';mapPane.style.boxShadow='0 1px 2px red'
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Painted tile ancestor')
})
it('bounds all requested image nodes, even unloaded ones, before collection',()=>{
  const {container,pane}=owned()
  for(let i=0;i<513;i++)tile(pane,-10000,-10000,false)
  expect(()=>collectReadyLeafletTiles(container)).toThrow('Too many owned tile images')
})

it('derives alphabetic baseline only from matching measured DOM font-box metrics',()=>{
  expect(ownedRangeAlphabeticBaseline(120,14,{fontBoundingBoxAscent:11,fontBoundingBoxDescent:3})).toBe(131)
  expect(ownedRangeAlphabeticBaseline(52,13,{fontBoundingBoxAscent:10,fontBoundingBoxDescent:3})).toBe(62)
  expect(ownedRangeAlphabeticBaseline(244.203125,10,{fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})).toBe(252.203125)
  expect(()=>ownedRangeAlphabeticBaseline(0,14,{fontBoundingBoxAscent:7,fontBoundingBoxDescent:3})).toThrow('Unmatched DOM font box')
  expect(()=>ownedRangeAlphabeticBaseline(0,14,{fontBoundingBoxAscent:NaN,fontBoundingBoxDescent:3})).toThrow('Unmatched DOM font box')
})
it('uses device-pixel scale for exact generated pin group shadow only',()=>{
  expect(ownedPinShadowFilter('drop-shadow(rgba(0, 0, 0, 0.22) 0px 6px 14px)')).toBe('drop-shadow(0px 12px 28px rgba(0, 0, 0, 0.22))')
  expect(ownedPinShadowFilter('drop-shadow(rgba(0, 0, 0, 0.22) 2px 6px 14px)')).toBeNull()
  expect(ownedPinShadowFilter('blur(14px)')).toBeNull()
})
it('uses the exact rounded padding clip one border width inside measured label',()=>{
  const style={borderTopLeftRadius:'10px',borderTopRightRadius:'10px',borderBottomRightRadius:'10px',borderBottomLeftRadius:'10px',
    borderTopWidth:'1px',borderRightWidth:'1px',borderBottomWidth:'1px',borderLeftWidth:'1px',
    borderTopColor:'rgb(220, 220, 220)',borderRightColor:'rgb(220, 220, 220)',borderBottomColor:'rgb(220, 220, 220)',borderLeftColor:'rgb(220, 220, 220)',
    borderTopStyle:'solid',borderRightStyle:'solid',borderBottomStyle:'solid',borderLeftStyle:'solid'} as CSSStyleDeclaration
  const root=rect(-10000,-10000,400,260),label=rect(-9885,-9906,150,26.296875)
  expect(ownedRoundedBoxGeometry(style,label,root)).toEqual({
    outer:{x:115,y:94,width:150,height:26.296875,radius:10},
    inner:{x:116,y:95,width:148,height:24.296875,radius:9},
    border:1,borderColor:'rgb(220, 220, 220)'
  })
  expect(()=>ownedRoundedBoxGeometry({...style,borderLeftWidth:'2px'} as CSSStyleDeclaration,label,root)).toThrow('Unsupported rounded export box')
  expect(()=>ownedRoundedBoxGeometry({...style,borderBottomLeftRadius:'50%'} as CSSStyleDeclaration,label,root)).toThrow('Unsupported rounded export box')
})

it('refuses an authentic owned map with an empty tile level before allocating any raster',()=>{
  const {container}=owned()
  expect(hasOwnedSnapshotStructure(container,container)).toBe(true)
  expect(collectReadyLeafletTiles(container)).toMatchObject({requested:0,tiles:[]})
  const canvas=jest.spyOn(HTMLCanvasElement.prototype,'getContext')
  expect(captureOwnedLeafletRaster(container,300,200,container)).toBeNull()
  expect(canvas).not.toHaveBeenCalled()
})

it('refuses ready basemap tiles wholly outside or only touching the clipped owned viewport',()=>{
  const {container,pane}=owned()
  // Root rect is -10000,-10000,300×200. Both loaded tiles touch
  // a boundary or lie beyond it, so no successful draw is visible.
  tile(pane,-9700,-10000,true)
  tile(pane,-10000,-9800,true)
  tile(pane,-10256,-10000,true)
  expect(collectReadyLeafletTiles(container).tiles).toHaveLength(3)
  const canvas=jest.spyOn(HTMLCanvasElement.prototype,'getContext')
  expect(captureOwnedLeafletRaster(container,300,200,container)).toBeNull()
  expect(canvas).not.toHaveBeenCalled()
})

it('paints actual white surface and shadow under translucent border, then an inside evenodd ring without shadow',()=>{
  const label=document.createElement('div')
  const root=rect(-10000,-10000,400,260)
  jest.spyOn(label,'getBoundingClientRect').mockReturnValue(rect(-9885,-9906,150,26.296875))
  const border='rgba(58, 58, 58, 0.06)'
  const style={backgroundColor:'rgb(255, 255, 255)',backgroundClip:'border-box',boxShadow:'rgba(0, 0, 0, 0.14) 0px 2px 8px 0px',
    borderTopLeftRadius:'10px',borderTopRightRadius:'10px',borderBottomRightRadius:'10px',borderBottomLeftRadius:'10px',
    borderTopWidth:'1px',borderRightWidth:'1px',borderBottomWidth:'1px',borderLeftWidth:'1px',
    borderTopColor:border,borderRightColor:border,borderBottomColor:border,borderLeftColor:border,
    borderTopStyle:'solid',borderRightStyle:'solid',borderBottomStyle:'solid',borderLeftStyle:'solid'} as CSSStyleDeclaration
  jest.spyOn(window,'getComputedStyle').mockReturnValue(style)
  const fills:unknown[]=[],shadows:Array<{color:string;x:number;y:number;blur:number}>=[],paths:unknown[][]=[]
  const ctx={
    fillStyle:'',shadowColor:'transparent',shadowOffsetX:0,shadowOffsetY:0,shadowBlur:0,
    beginPath:()=>{paths.push([])},
    roundRect:(...args:number[])=>{paths[paths.length-1].push(args)},
    save(){shadows.push({color:this.shadowColor,x:this.shadowOffsetX,y:this.shadowOffsetY,blur:this.shadowBlur})},
    restore(){const state=shadows.pop()!;this.shadowColor=state.color;this.shadowOffsetX=state.x;this.shadowOffsetY=state.y;this.shadowBlur=state.blur},
    fill(rule?:string){fills.push({color:this.fillStyle,rule:rule??'nonzero',shadow:this.shadowColor,offsetY:this.shadowOffsetY,blur:this.shadowBlur})}
  }
  paintOwnedRoundedBox(ctx as unknown as CanvasRenderingContext2D,label,root)
  expect(fills).toEqual([
    {color:'rgb(255, 255, 255)',rule:'nonzero',shadow:'rgba(0, 0, 0, 0.14)',offsetY:4,blur:16},
    {color:border,rule:'evenodd',shadow:'transparent',offsetY:0,blur:0}
  ])
  expect(paths).toEqual([[[115,94,150,26.296875,10]],[[115,94,150,26.296875,10],[116,95,148,24.296875,9]]])
  jest.spyOn(window,'getComputedStyle').mockReturnValue({...style,borderLeftStyle:'dashed'} as CSSStyleDeclaration)
  expect(()=>paintOwnedRoundedBox(ctx as unknown as CanvasRenderingContext2D,label,root)).toThrow('Unsupported export border styles')
  jest.spyOn(window,'getComputedStyle').mockReturnValue({...style,backgroundClip:'content-box'} as CSSStyleDeclaration)
  expect(()=>paintOwnedRoundedBox(ctx as unknown as CanvasRenderingContext2D,label,root)).toThrow('Unsupported export background clip')
  expect(fills).toHaveLength(2)
})

it('composites one known pin group with the existing filter or native shadow, restoring state',()=>{
  const canvas=document.createElement('canvas');canvas.width=56;canvas.height=84
  const filter='drop-shadow(rgba(0, 0, 0, 0.22) 0px 6px 14px)'
  for(const supportsFilter of [true,false]){
    const draws:unknown[]=[]
    const initial={shadowColor:'transparent',shadowOffsetX:0,shadowOffsetY:0,shadowBlur:0,...(supportsFilter?{filter:'none'}:{})}
    const mock={...initial,save:jest.fn(),restore:jest.fn(),drawImage:jest.fn()}
    mock.restore.mockImplementation(()=>Object.assign(mock,initial))
    mock.drawImage.mockImplementation((...args:unknown[])=>{draws.push({args,...Object.fromEntries(Object.keys(initial).map(k=>[k,mock[k as keyof typeof mock]]))})})
    const ctx=mock as unknown as CanvasRenderingContext2D
    expect(drawOwnedPinShadow(ctx,canvas,filter,10,20,28,42)).toBe(true)
    expect(draws).toEqual([{args:[canvas,10,20,28,42],...(supportsFilter?{...initial,filter:'drop-shadow(0px 12px 28px rgba(0, 0, 0, 0.22))'}:{shadowColor:'rgba(0, 0, 0, 0.22)',shadowOffsetX:0,shadowOffsetY:12,shadowBlur:56})}])
    expect(mock.save).toHaveBeenCalledTimes(1);expect(mock.restore).toHaveBeenCalledTimes(1)
    expect(mock).toMatchObject(initial)
    expect(drawOwnedPinShadow(ctx,canvas,filter,10,20,29,42)).toBe(false)
    expect(drawOwnedPinShadow(ctx,canvas,'blur(14px)',10,20,28,42)).toBe(false)
    expect(mock.drawImage).toHaveBeenCalledTimes(1)
  }
})
it('refuses unavailable shadow primitives or rejected filter without painting and restores state',()=>{
  const canvas=document.createElement('canvas');canvas.width=56;canvas.height=84
  const filter='drop-shadow(rgba(0, 0, 0, 0.22) 0px 6px 14px)'
  const mock={save:jest.fn(),restore:jest.fn(),drawImage:jest.fn()}
  expect(drawOwnedPinShadow(mock as unknown as CanvasRenderingContext2D,canvas,filter,0,0,28,42)).toBe(false)
  // Explicit descriptor avoids downlevel object-spread transforms flattening
  // the accessor into a writable data property.
  const rejected=Object.defineProperty({...mock},'filter',{
    get:()=> 'none',
    set:(_value:string)=>{/* rejected by engine */}
  }) as unknown as CanvasRenderingContext2D
  rejected.filter='drop-shadow(0px 12px 28px rgba(0, 0, 0, 0.22))'
  expect(rejected.filter).toBe('none')
  expect(drawOwnedPinShadow(rejected as unknown as CanvasRenderingContext2D,canvas,filter,0,0,28,42)).toBe(false)
  expect(mock.drawImage).not.toHaveBeenCalled()
  expect(mock.restore).toHaveBeenCalledTimes(2)
})

const darkFilter='invert(1) hue-rotate(180deg) brightness(0.92) contrast(0.88) saturate(0.85)'
it('accepts only the exact dark desktop tile pane filter; preserves unknown filter refusal',()=>{
  const {container,pane,layer}=owned()
  pane.style.position='absolute';pane.style.zIndex='19'
  const tilePane=layer.parentElement!
  const image=tile(pane,-10030,-10020,true)
  const beforeTheme=document.documentElement.dataset.theme
  const width=Object.getOwnPropertyDescriptor(window,'innerWidth')
  Object.defineProperty(window,'innerWidth',{configurable:true,value:1024})
  try {
    document.documentElement.dataset.theme='dark'
    tilePane.style.filter=darkFilter
    expect(collectReadyLeafletTiles(container)).toMatchObject({darkTiles:true,tiles:[{image}]})
    Object.defineProperty(window,'innerWidth',{configurable:true,value:390})
    expect(()=>collectReadyLeafletTiles(container)).toThrow('Unsupported tile effect')
    Object.defineProperty(window,'innerWidth',{configurable:true,value:1024})
    tilePane.style.filter='invert(1)'
    expect(()=>collectReadyLeafletTiles(container)).toThrow('Unsupported tile effect')
    tilePane.style.filter='none';layer.style.filter=darkFilter
    expect(()=>collectReadyLeafletTiles(container)).toThrow('Unsupported tile effect')
    layer.style.filter='none';tilePane.style.filter=darkFilter;document.documentElement.dataset.theme='light'
    expect(()=>collectReadyLeafletTiles(container)).toThrow('Unsupported tile effect')
  } finally {
    if(beforeTheme===undefined)delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme=beforeTheme
    if(width)Object.defineProperty(window,'innerWidth',width)
  }
})
it('sizes only an exact dark owned zero tile pane and rolls back any child movement',()=>{
  const {container,pane,layer}=owned()
  const tilePane=layer.parentElement!
  const image=tile(pane,-10030,-10020,true)
  const beforeTheme=document.documentElement.dataset.theme
  const width=Object.getOwnPropertyDescriptor(window,'innerWidth')
  Object.defineProperty(window,'innerWidth',{configurable:true,value:1024})
  jest.spyOn(tilePane,'getBoundingClientRect').mockImplementation(()=>rect(-10000,-10000,parseFloat(tilePane.style.width)||0,parseFloat(tilePane.style.height)||0))
  try{
    document.documentElement.dataset.theme='dark';tilePane.style.filter=darkFilter
    const original=tilePane.style.cssText
    expect(normalizeOwnedDarkTilePane(container,document.createElement('div'),300,200)).toBe(false)
    expect(tilePane.style.cssText).toBe(original)
    expect(normalizeOwnedDarkTilePane(container,container,300,200)).toBe(true)
    expect([tilePane.style.width,tilePane.style.height]).toEqual(['300px','200px'])
    tilePane.style.cssText=original
    jest.spyOn(image,'getBoundingClientRect').mockImplementation(()=>rect(tilePane.style.width?-10029:-10030,-10020,256,256))
    expect(normalizeOwnedDarkTilePane(container,container,300,200)).toBe(false)
    expect(tilePane.style.cssText).toBe(original)
    Object.defineProperty(window,'innerWidth',{configurable:true,value:767})
    expect(normalizeOwnedDarkTilePane(container,container,300,200)).toBe(true)
    expect(tilePane.style.cssText).toBe(original)
  }finally{
    if(beforeTheme===undefined)delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme=beforeTheme
    if(width)Object.defineProperty(window,'innerWidth',width)
  }
})
it('transforms exact sRGB filter sequence without altering alpha or transparent pixels',()=>{
  const rgba=new Uint8ClampedArray([255,255,255,255,0,0,0,128,255,0,0,255,17,51,99,0])
  applyOwnedDarkTileFilter(rgba)
  expect(Array.from(rgba)).toEqual([15,15,15,255,222,222,222,128,211,137,137,255,17,51,99,0])
})
it.each([false,true])('paints visible owned basemap and attribution into a non-null 2x PNG (dark=%s)',dark=>{
  const {container,pane,layer,attribution}=owned()
  pane.style.position='absolute';pane.style.zIndex='19'
  const image=tile(pane,-10030,-10020,true)
  const beforeTheme=document.documentElement.dataset.theme
  const globalPath=Object.getOwnPropertyDescriptor(globalThis,'Path2D')
  const rangeRect=Object.getOwnPropertyDescriptor(Range.prototype,'getBoundingClientRect')
  const width=Object.getOwnPropertyDescriptor(window,'innerWidth')
  Object.defineProperty(globalThis,'Path2D',{configurable:true,value:class {}})
  Object.defineProperty(Range.prototype,'getBoundingClientRect',{configurable:true,value:()=>rect(-9990,-9990,1,10)})
  Object.defineProperty(window,'innerWidth',{configurable:true,value:1024})
  jest.spyOn(attribution,'getBoundingClientRect').mockReturnValue(rect(-9995,-9995,160,20))
  const contexts=new Map<HTMLCanvasElement,ReturnType<typeof makeContext>>()
  const makeContext=()=>({
    save:jest.fn(),restore:jest.fn(),scale:jest.fn(),fillRect:jest.fn(),beginPath:jest.fn(),rect:jest.fn(),roundRect:jest.fn(),clip:jest.fn(),fill:jest.fn(),
    drawImage:jest.fn(),getImageData:jest.fn(()=>({data:new Uint8ClampedArray([255,255,255,255])})),putImageData:jest.fn((_image:ImageData,_x:number,_y:number)=>undefined),
    measureText:jest.fn(()=>({fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})),fillText:jest.fn(),
  })
  jest.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(function(this:HTMLCanvasElement){
    const c=makeContext();contexts.set(this,c);return c as unknown as CanvasRenderingContext2D
  } as typeof HTMLCanvasElement.prototype.getContext)
  const resultEncoder=jest.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockImplementation(function(this:HTMLCanvasElement){
    expect([this.width,this.height]).toEqual([600,400]);return 'data:image/png;base64,owned-ready'
  })
  try {
    document.documentElement.dataset.theme=dark?'dark':'light'
    layer.parentElement!.style.filter=dark?darkFilter:'none'
    expect(captureOwnedLeafletRaster(container,300,200,container)).toBe('data:image/png;base64,owned-ready')
    const [main,scratch,group]=Array.from(contexts.values())
    expect(scratch.drawImage).toHaveBeenCalledWith(image,0,0,1,1)
    expect(main.fillText).toHaveBeenCalledWith('© OpenStreetMap contributors',10,18)
    expect(resultEncoder).toHaveBeenCalledWith('image/png')
    if(dark){
      expect(group.drawImage).toHaveBeenCalledWith(image,-30,-20,256,256)
      expect(group.putImageData.mock.calls[0][0].data).toEqual(new Uint8ClampedArray([15,15,15,255]))
      expect(main.drawImage).toHaveBeenCalledWith(Array.from(contexts.keys())[2],0,0,300,200)
    }else{
      expect(main.drawImage).toHaveBeenCalledWith(image,-30,-20,256,256)
      expect(group).toBeUndefined()
    }
  }finally{
    if(beforeTheme===undefined)delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme=beforeTheme
    if(globalPath)Object.defineProperty(globalThis,'Path2D',globalPath);else delete (globalThis as Partial<typeof globalThis>).Path2D
    if(rangeRect)Object.defineProperty(Range.prototype,'getBoundingClientRect',rangeRect);else delete (Range.prototype as Partial<Range>).getBoundingClientRect
    if(width)Object.defineProperty(window,'innerWidth',width)
  }
})
