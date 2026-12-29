import { createHash } from 'node:crypto'
import { haversineMeters } from '../../utils/geoDistance'

const { prepareExpected, validateOrderedFootRouteEvidence: verify } = require('../../scripts/lib/questRouteEvidence')
const limits = { maxReceiptBytes: 100000, maxWaypoints: 20, maxVertices: 100 }
const hex = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const lonDelta = (m: number) => m / 6371000 * 180 / Math.PI
const point = (id: string, role: string, lng: number, lat = 0) => ({ id, role, lat, lng })
const expected = () => ({ questId: 'synthetic', sourceDigest: 'a'.repeat(64), introDigest: 'b'.repeat(64),
  variantId: 'core', mode: 'foot', loop: false, points: [point('a', 'start', 1), point('b', 'required', 1.01), point('c', 'final', 1.02)] })
type Expected = ReturnType<typeof expected>
const receipt = (e: Expected, response: Record<string, unknown> = {}, request: Record<string, unknown> = {}) => {
  const p = prepareExpected(e, limits)
  expect(p.status).toBe('prepared')
  return { schema: 'quest-route-evidence-v1', request: { fingerprint: p.fingerprint, transport_mode: 'foot', points: p.waypoints, ...request },
    response: { status: 200, provider: 'ors', is_optimal: true, warnings: [], distance_m: 2200,
      geometry: p.waypoints, ...response } }
}
const packet = (r: unknown) => { const bytes = Buffer.from(JSON.stringify(r)); return { bytes, approval: { receiptSha256: hex(bytes) } } }
const check = (e: Expected, r: unknown) => { const p = packet(r); return verify(e, p.bytes, p.approval, limits) }

describe('#5335 offline exact route shape', () => {
  it('binds exact expected source and ordered shape without asserting physical access or bytes ownership', () => {
    const e = expected(); const r = receipt(e)
    expect(check(e, r)).toEqual({ status: 'verified-shape', fingerprint: r.request.fingerprint, distanceM: 2200 })
    expect(check(e, receipt(e, { geometry: [[1,0],[1.005,0.001],[1.01,0],[1.015,0.001],[1.02,0]] }))).toMatchObject({ status: 'verified-shape' })
  })
  it.each([['start', 0], ['intermediate', 1], ['end', 2]])('preserves actual 25m snap on %s and rejects above', (_name, index) => {
    const e = expected(), i = Number(index), coords = prepareExpected(e, limits).waypoints as number[][]
    for (const offset of [24.999, 25.001]) {
      const geometry = coords.map(p => [...p]); geometry[i][1] = lonDelta(offset)
      expect(haversineMeters(0, coords[i][0], geometry[i][1], geometry[i][0])).toBeCloseTo(offset, 7)
      expect(check(e, receipt(e, { geometry })).status).toBe(offset < 25 ? 'verified-shape' : 'invalid')
    }
  })
  it('preserves inclusive exact thresholds and loop waypoint append', () => {
    const e = expected(); const delta25 = lonDelta(25), delta50 = lonDelta(50)
    // At equator the actual shared metric is exact to the numerical boundary;
    // compare that real predicate rather than rounding it to display metres.
    const geometry = [[1,delta25],[1.01,0],[1.02,0]]
    const snapped = haversineMeters(0, 1, delta25, 1)
    expect(snapped).toBeCloseTo(25, 8)
    expect(check(e, receipt(e, { geometry })).status).toBe(snapped <= 25 ? 'verified-shape' : 'invalid')
    for (const delta of [lonDelta(49.999), delta50, lonDelta(50.001)]) {
      const loop = { ...e, loop: true, points: [point('a','start',1), point('b','required',1.01), point('c','final',1,delta)] }
      const gap = haversineMeters(0,1,delta,1)
      const p = prepareExpected(loop, limits)
      expect(p.waypoints).toHaveLength(gap <= 50 ? 3 : 4)
      expect(check(loop, receipt(loop)).status).toBe('verified-shape')
    }
  })
  it.each([
    [[2,0],[2.01,0],[2.02,0]], [[1,0],[1.02,0]], [[1.02,0],[1.01,0],[1,0]],
    [[1,0],[1.02,0],[1.01,0]], [[1,0],[1.01,0,0],[1.02,0]], [[1,0],[1.01,91],[1.02,0]],
    [[1,0],['1.01',0],[1.02,0]], [[1,0],[1,0],[1,0]], [[1,0],null,[1.02,0]],
  ].map(geometry => ({ geometry })))('rejects wrong or malformed geometry without repairs: %j', ({ geometry }) => {
    const e = expected(); expect(check(e, receipt(e, { geometry }))).toMatchObject({ status: 'invalid' })
  })
  it('reserves first and last vertices, even if an adjacent waypoint lies in their snap area', () => {
    const e = expected(); const near = { ...e, points: [point('a','start',1),point('b','required',1.0001),point('c','final',1.02)] }
    expect(check(near, receipt(near, { geometry: [[1,0],[1,0],[1.02,0]] }))).toEqual({ status:'invalid', reason:'ordered-geometry' })
    const endNear = { ...e, points: [point('a','start',1),point('b','required',1.0199),point('c','final',1.02)] }
    expect(check(endNear, receipt(endNear, { geometry: [[1,0],[1.02,0],[1.02,0]] }))).toEqual({ status:'invalid', reason:'ordered-geometry' })
  })
  it('does not count repeated consecutive vertices as distinct visits, including antimeridian equivalents', () => {
    const e = expected(); const close = { ...e, points: [point('a','start',1),point('b','required',1.01),point('d','optional',1.0101),point('c','final',1.02)] }
    expect(check(close, receipt(close, { geometry:[[1,0],[1.01,0],[1.01,0],[1.02,0]] }))).toMatchObject({ status:'invalid' })
    expect(check(close, receipt(close))).toMatchObject({ status:'verified-shape' })
    const wrapped = { ...e, points:[point('a','start',179.98),point('b','required',180),point('d','optional',-179.9999),point('c','final',-179.98)] }
    expect(check(wrapped, receipt(wrapped,{ geometry:[[179.98,0],[180,0],[-180,0],[-179.98,0]] }))).toMatchObject({status:'invalid'})
    expect(check(wrapped, receipt(wrapped))).toMatchObject({status:'verified-shape'})
  })
  it('collapses pole-equivalent consecutive vertices but accepts distinct subsequent visits', () => {
    const e = expected(); const polar = { ...e, points:[point('a','start',0,89.99),point('b','required',0,90),point('d','optional',90,89.9999),point('c','final',180,89.99)] }
    expect(check(polar, receipt(polar,{geometry:[[0,89.99],[0,90],[180,90],[180,89.99]]}))).toMatchObject({status:'invalid',reason:'ordered-geometry'})
    expect(check(polar, receipt(polar,{geometry:[[0,89.99],[0,90],[180,90],[90,89.9999],[180,89.99]]}))).toMatchObject({status:'verified-shape'})
    const startPole = {...e, points:[point('a','start',0,90),point('b','required',90,89.9999),point('c','final',180,89.99)]}
    expect(check(startPole, receipt(startPole,{geometry:[[0,90],[180,90],[180,89.99]]}))).toMatchObject({status:'invalid',reason:'ordered-geometry'})
  })
  it('requires both final-run representative and raw endpoint at the exact shared boundary', () => {
    const e = expected();
    // Equivalent longitude representations and pole longitudes can produce
    // slightly different floating distances at the same physical position.
    // Match the exact C43 metric for BOTH endpoints, never round or tolerate.
    for (const metres of [24.999, 25, 25.001]) {
      const shift=lonDelta(metres)
      const wrapped={...e,points:[point('a','start',179.98),point('b','required',179.99),point('c','final',180-shift)]}
      const polar={...e,points:[point('a','start',0,89.98),point('b','required',0,89.99),point('c','final',0,90-shift)]}
      for (const [q, vertices] of [
        [wrapped, [[180,0],[-180,0]]], [wrapped, [[-180,0],[180,0]]],
        [polar, [[0,90],[180,90]]], [polar, [[180,90],[0,90]]],
      ] as const) {
        const last=q.points.at(-1)!
        const distances=vertices.map(([lng,lat]) => haversineMeters(lat,lng,last.lat,last.lng))
        distances.forEach(value => expect(value).toBeCloseTo(metres, 6))
        const geometry=[...q.points.slice(0,-1).map(p=>[p.lng,p.lat]),...vertices]
        expect(check(q,receipt(q,{geometry})).status).toBe(distances.every(value=>value<=25)?'verified-shape':'invalid')
      }
    }
  })
  it('rejects malformed unused trailing vertices even after all intermediate matches', () => {
    const e = expected();
    expect(check(e, receipt(e,{geometry:[[1,0],[1.01,0],[1.02,0],[1.02,0,9],[1.02,0]]}))).toMatchObject({status:'invalid',reason:'ordered-geometry'})
    expect(check(e, receipt(e,{geometry:[[1,0],[1.01,0],[1.02,0],[1.02,0],[1.02,0]]}))).toMatchObject({status:'verified-shape'})
  })
  it('allows a later visit to the same position but rejects a missing return visit', () => {
    const e = expected(); const loop = { ...e, loop:true }
    expect(check(loop, receipt(loop))).toMatchObject({status:'verified-shape'})
    expect(check(loop, receipt(loop,{geometry:[[1,0],[1.01,0],[1.02,0]]}))).toMatchObject({status:'invalid'})
    const repeated = {...e, points:[point('a','start',1),point('b','required',1.01),point('d','required',1),point('c','final',1.02)]}
    expect(check(repeated, receipt(repeated))).toMatchObject({status:'verified-shape'})
    expect(check(repeated, receipt(repeated,{geometry:[[1,0],[1.01,0],[1.02,0]]}))).toMatchObject({status:'invalid'})
  })
  it('binds all role, stable ID, order, variant, source, intro and loop fields', () => {
    const e = expected(), r = receipt(e)
    const changes = [{...e, variantId:'fallback'},{...e, sourceDigest:'c'.repeat(64)},{...e, introDigest:'c'.repeat(64)},
      {...e, loop:true},{...e, points:[e.points[0], {...e.points[1], role:'optional'},e.points[2]]},
      {...e, points:[e.points[0], {...e.points[1], id:'different'},e.points[2]]},
      {...e, points:[e.points[0],e.points[2]]}, {...e,points:[e.points[0],point('b','required',1.011),e.points[2]]}]
    for (const changed of changes) expect(check(changed,r)).toMatchObject({status:'invalid',reason:'request-binding'})
    expect(check(e, receipt(e,{}, {transport_mode:'bike'}))).toMatchObject({status:'invalid'})
    expect(check(e, receipt(e,{}, {points:[[1,0],[1.02,0],[1.01,0]]}))).toMatchObject({status:'invalid'})
  })
  it('rejects duplicate IDs, invalid roles and malformed coordinates; refuses unverified co-location/mode', () => {
    const e = expected();
    for (const bad of [point('a','required',1.01),point('b','unknown',1.01),point('b','start',1.01),point('b','final',1.01),point('b','required',0),point('b','required',181),point('b','required',NaN)]) {
      expect(prepareExpected({...e,points:[e.points[0],bad,e.points[2]]},limits)).toMatchObject({status:'invalid'})
    }
    expect(prepareExpected({...e,points:[e.points[0],point('b','required',1),e.points[2]]},limits)).toMatchObject({status:'unknown',reason:'co-located-waypoints'})
    expect(prepareExpected({...e,mode:'bike'},limits)).toMatchObject({status:'unknown'})
  })
  it.each([{status:503},{provider:'direct'},{provider:'other'},{is_optimal:false},{is_optimal:null},{warnings:null},{warnings:['warning']},{distance_m:0},{distance_m:'2200'},{geometry:[]},{geometry:null}])
  ('rejects non-authoritative response %j', change => {const e=expected();expect(check(e,receipt(e,change))).toMatchObject({status:'invalid'})})
  it('requires independently supplied pinned raw receipt bytes and limits; never treats their absence as verified', () => {
    const e=expected(), p=packet(receipt(e));
    expect(verify(e,null,p.approval,limits)).toMatchObject({status:'unknown'})
    expect(verify(e,p.bytes,null,limits)).toMatchObject({status:'unknown'})
    expect(verify(e,p.bytes,{receiptSha256:'0'.repeat(64)},limits)).toEqual({status:'invalid',reason:'receipt-digest'})
    expect(verify(e,Buffer.concat([p.bytes,Buffer.from(' ')]),p.approval,limits)).toEqual({status:'invalid',reason:'receipt-digest'})
    const bad=Buffer.from([0xff]);expect(verify(e,bad,{receiptSha256:hex(bad)},limits)).toEqual({status:'invalid',reason:'receipt-json'})
    const duplicate=Buffer.from(p.bytes.toString().replace('"status":200','"status":503,"status":200'));
    expect(duplicate.equals(p.bytes)).toBe(false);expect(verify(e,duplicate,{receiptSha256:hex(duplicate)},limits)).toEqual({status:'invalid',reason:'receipt-json'})
    const noncanonical=Buffer.concat([p.bytes,Buffer.from(' ')]);expect(verify(e,noncanonical,{receiptSha256:hex(noncanonical)},limits)).toEqual({status:'invalid',reason:'receipt-json'})
    expect(verify(e,p.bytes,p.approval,{...limits,maxReceiptBytes:1})).toMatchObject({status:'invalid'})
    expect(verify(e,p.bytes,p.approval,{...limits,maxWaypoints:2})).toMatchObject({status:'invalid'})
    expect(verify(e,p.bytes,p.approval,{...limits,maxVertices:2})).toMatchObject({status:'invalid'})
    expect(verify(e,p.bytes,p.approval,null)).toMatchObject({status:'unknown'})
  })
})
