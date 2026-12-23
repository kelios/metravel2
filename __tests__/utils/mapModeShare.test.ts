import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { MODE_RECEIVER, MODE_RECEIVER_SCRIPT, MODE_RECEIVER_STYLE, modeReceiverReady, modeSnapshot } from '@/utils/mapModeShare'
import { selectBuiltModeShare, useRouteStore } from '@/stores/routeStore'
import { routingGeometryKey } from '@/utils/bikeRoutingProfile'
import type { RoutePoint, TransportMode } from '@/types/route'

const html = readFileSync('public/map-share-v2/receiver.html', 'utf8')
const source = (tag:string) => html.split('<'+tag+'>')[1].split('</'+tag+'>')[0]
const hash = (tag:string) => 'sha256-'+createHash('sha256').update(source(tag)).digest('base64')
const points:RoutePoint[] = [
  { id:'private-id', address:'Private start', type:'start', timestamp:1, coordinates:{lat:50,lng:19} },
  { id:'private-end', address:'Private finish', type:'end', timestamp:2, coordinates:{lat:50.01,lng:19.01} },
]
const route = { coordinates:[points[0].coordinates,{lat:50,lng:19.01},points[1].coordinates], distance:1250,duration:210,isOptimal:true }

function open(link:string, language='en') {
  const page = new DOMParser().parseFromString(html, 'text/html')
  const location = new URL(link)
  const replaceState = jest.fn((_state,_title,path) => { location.href = new URL(path,location).href })
  const events:Record<string,()=>void> = {}
  const frame = { addEventListener:(type:string,handler:()=>void)=>{events[type]=handler},top:{} }
  frame.top = frame
  // No network, storage or app capabilities are provided.
  runInNewContext(source('script'), { window:frame, history:{replaceState}, document:page, location, navigator:{language} })
  expect(location.href).toBe(MODE_RECEIVER)
  return { el:(id:string)=>page.getElementById(id) as HTMLElement, events }
}

it.each([
  ['car','Driving route'],['bike','Cycling route'],['foot','Walking route'],
] as const)('shows exact %s mode and only reveals the coordinates after consent', (mode,title) => {
  const link = modeSnapshot(points,{...route,verifiedOrsMode:mode},mode)!
  expect(link.startsWith(MODE_RECEIVER+'#'+mode+'.')).toBe(true)
  expect(link).not.toMatch(/Private|private-id|\?/)
  const { el,events } = open(link)
  expect(el('heading').textContent).toBe(title)
  expect(el('a').textContent).toBe('')
  expect(el('walk').hidden).toBe(true)
  el('show').click()
  expect(el('a').textContent).toBe('50.000000, 19.000000')
  expect(el('walk').hidden).toBe(false)
  events.pagehide()
  expect(el('a').textContent).toBe('')
  expect(el('walk').hidden).toBe(true)
})

it('rejects unknown mode, unsafe URL, unsupported/estimated provenance and mode mismatch', () => {
  const link = modeSnapshot(points,{...route,verifiedOrsMode:'bike'},'bike')!
  for (const bad of [link.replace('#bike','#train'),link.slice(0,-4),link.replace('#','?q=1#')]) {
    expect(open(bad).el('show').hidden).toBe(true)
  }
  expect(modeSnapshot(points, route, 'bike')).toBeNull()
  expect(modeSnapshot(points,{...route,verifiedOrsMode:'car'},'bike')).toBeNull()
  expect(modeSnapshot(points,{...route,verifiedOrsMode:'bike',isOptimal:false},'bike')).toBeNull()
  expect(html).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|XMLHttpRequest|sendBeacon|innerHTML|document\.cookie)\b|\ssrc=|\son\w+=/)
})

it('requires the current successful built route and explicit matching verified provider/mode', () => {
  const mode:TransportMode = 'bike'
  const state = { ...useRouteStore.getState(), mode:'route' as const, transportMode:mode, bikeType:'regular' as const,
    points, route:{...route,verifiedOrsMode:mode}, isBuilding:false, error:null,
    routeKey:routingGeometryKey(mode, points.map(p=>[p.coordinates.lng,p.coordinates.lat]), 'regular') }
  expect(selectBuiltModeShare(state)).toBe(state.route)
  expect(selectBuiltModeShare({...state,route:{...route}})).toBeNull()
  expect(selectBuiltModeShare({...state,transportMode:'car'})).toBeNull()
  expect(selectBuiltModeShare({...state,isBuilding:true})).toBeNull()
  expect(selectBuiltModeShare({...state,bikeType:'road'})).toBeNull()
})

describe('edge readiness', () => {
  const oldFetch = global.fetch
  const headers = () => new Headers({
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-MeTravel-Map-Share':'v2',
    'Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; script-src '"+hash('script')+"'; style-src '"+hash('style')+"'; img-src data:; connect-src 'none'; frame-ancestors 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'",
  })
  afterEach(()=>{ global.fetch=oldFetch })
  it('pins real asset bytes and sends a bare HEAD; rejects unavailable or broadened policies', async () => {
    expect(hash('script')).toBe(MODE_RECEIVER_SCRIPT)
    expect(hash('style')).toBe(MODE_RECEIVER_STYLE)
    const good = { status:200,url:MODE_RECEIVER,redirected:false,headers:headers() }
    global.fetch=jest.fn().mockResolvedValue(good)
    expect(await modeReceiverReady()).toBe(true)
    expect(global.fetch).toHaveBeenCalledWith(MODE_RECEIVER,expect.objectContaining({ method:'HEAD',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error' }))
    const broadened = [
      "connect-src https:", "script-src-elem https:", "script-src-attr 'unsafe-inline'",
      "style-src-elem https:", "style-src-attr 'unsafe-inline'", "img-src https:",
      "child-src https:", "default-src 'none'",
    ].map(directive => {
      const bad=headers()
      bad.set('Content-Security-Policy', bad.get('Content-Security-Policy')+'; '+directive)
      return { headers:bad }
    })
    const wrongImg=headers()
    wrongImg.set('Content-Security-Policy',wrongImg.get('Content-Security-Policy')!.replace('img-src data:', 'img-src https:'))
    for (const bad of [{ status:410 }, { redirected:true }, { headers:new Headers() }, {headers:wrongImg}, ...broadened]) {
      global.fetch=jest.fn().mockResolvedValue({...good,...bad})
      expect(await modeReceiverReady()).toBe(false)
    }
  })
})
