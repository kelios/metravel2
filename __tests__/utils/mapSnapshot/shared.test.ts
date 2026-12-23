/** @jest-environment jsdom */
import { ensureLeafletSnapshotStyles } from '@/utils/mapSnapshot/shared'

afterEach(()=>{
  document.getElementById('metravel-leaflet-snapshot-styles')?.remove()
  document.body.innerHTML=''
})

it('injects every supplemental rule only inside an initialized hidden snapshot root',()=>{
  ensureLeafletSnapshotStyles()
  ensureLeafletSnapshotStyles()
  expect(document.querySelectorAll('#metravel-leaflet-snapshot-styles')).toHaveLength(1)
  const source=document.getElementById('metravel-leaflet-snapshot-styles') as HTMLStyleElement
  const rules = Array.from(source.sheet?.cssRules ?? []).filter((rule):rule is CSSStyleRule=>rule instanceof CSSStyleRule)
  expect(rules).toHaveLength(6)
  const make=(id:string,initialized=true)=>{
    const map=document.createElement('div');map.id=id
    if(initialized)map.className='leaflet-container'
    const pane=document.createElement('div');pane.className='leaflet-pane leaflet-overlay-pane';map.appendChild(pane)
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('width','480');svg.setAttribute('height','312');pane.appendChild(svg)
    const canvas=document.createElement('canvas');pane.appendChild(canvas)
    const otherPane=document.createElement('div');otherPane.className='leaflet-pane';map.appendChild(otherPane)
    const otherSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');otherPane.appendChild(otherSvg)
    const children=['leaflet-tile','leaflet-marker-icon','leaflet-marker-shadow','leaflet-tile-container',
      'leaflet-zoom-box','leaflet-image-layer','leaflet-layer','leaflet-control-container','leaflet-attribution-flag'].map(name=>{
      const element=document.createElement('div');element.className=name;map.appendChild(element);return element
    })
    document.body.appendChild(map)
    return {map,svg,canvas,otherSvg,children,nodes:[map,...Array.from(map.querySelectorAll('*'))]}
  }
  const owned=make('metravel-map-snapshot-fixture'),live=make('live-map'),notInitialized=make('metravel-map-snapshot-uninitialized',false)
  for(const rule of rules){
    expect(owned.nodes.some(element=>element.matches(rule.selectorText))).toBe(true)
    expect(live.nodes.some(element=>element.matches(rule.selectorText))).toBe(false)
    expect(notInitialized.nodes.some(element=>element.matches(rule.selectorText))).toBe(false)
  }
  const sizing = rules.find(rule=>rule.style.width==='100%'&&rule.style.height==='100%')!
  const positioning = rules.find(rule=>rule.style.position==='absolute')!
  const visibility = rules.find(rule=>rule.style.display==='none')!
  expect(owned.map.matches(rules.find(rule=>rule.style.overflow==='hidden')!.selectorText)).toBe(true)
  expect(owned.svg.matches(sizing.selectorText)).toBe(false)
  expect(owned.svg.matches(positioning.selectorText)).toBe(true)
  expect(owned.otherSvg.matches(sizing.selectorText)).toBe(true)
  expect(owned.canvas.matches(sizing.selectorText)).toBe(true)
  expect(owned.children.at(-2)!.matches(visibility.selectorText)).toBe(true)
  expect(owned.children.at(-1)!.matches(visibility.selectorText)).toBe(true)
  expect(owned.svg.getAttribute('width')).toBe('480')
  expect(owned.svg.getAttribute('height')).toBe('312')
})
