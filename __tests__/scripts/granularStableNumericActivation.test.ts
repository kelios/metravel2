/** @jest-environment node */
const loader = require('../../scripts/lib/granularPackingReplayReceipt')
const { createScopedNumericModuleIdFactory } = require('../../scripts/lib/scopedModuleIdFactory')
const { numericPathIdentity } = require('../../scripts/lib/granularNumericIdEvidence')

describe('#5353 opt-in allocator priming (verified loader boundary mocked)', () => {
  const roots = { projectRoot:'/repo', dependencyRoot:'/shared/node_modules' }
  const opaque = numericPathIdentity(roots)
  const client = { platform:'web', environment:'client' }
  const server = { platform:'web', environment:'node' }
  const ios = { platform:'ios', environment:'client' }
  const rows = ['/repo/a.js','/repo/retired.js','/repo/b.js'].map((file,id) => ({ identity:opaque(file),id }))
  const paths = new Set(['/repo/a.js','/repo/b.js','/repo/new.js'])
  const saved = { numeric: process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY, packing:process.env.BUNDLE_PACKING_REPLAY_DRY }
  beforeEach(() => {
    process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = '1'
    delete process.env.BUNDLE_PACKING_REPLAY_DRY
    jest.spyOn(loader,'loadStableNumericReplay').mockReturnValue({ roots, rows,
      referenceSha256:'2'.repeat(64), referenceSource:'3'.repeat(40) })
  })
  afterEach(() => {
    jest.restoreAllMocks()
    if (saved.numeric == null) delete process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY
    else process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = saved.numeric
    if (saved.packing == null) delete process.env.BUNDLE_PACKING_REPLAY_DRY
    else process.env.BUNDLE_PACKING_REPLAY_DRY = saved.packing
  })
  it('is legacy by default and for all non-web-client scopes', () => {
    const allocate = createScopedNumericModuleIdFactory()
    delete process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY
    expect(allocate.unstable_primeWebIds(client,paths,'/repo')).toBeNull()
    expect(allocate('/repo/b.js',client)).toBe(0)
    process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = '1'
    expect(allocate.unstable_primeWebIds(server,paths,'/repo')).toBeNull()
    expect(allocate.unstable_primeWebIds(ios,paths,'/repo')).toBeNull()
    expect(allocate('/repo/b.js',server)).toBe(0)
    expect(allocate('/repo/b.js',ios)).toBe(0)
    expect(loader.loadStableNumericReplay).not.toHaveBeenCalled()
  })
  it('primes once after agreeing earlier IDs, preserves holes and rejects late unknowns without renumbering', () => {
    const allocate = createScopedNumericModuleIdFactory()
    expect(allocate('/repo/a.js',client)).toBe(0)
    const primed = allocate.unstable_primeWebIds(client,paths,'/repo')
    expect([...primed]).toEqual([['/repo/a.js',0],['/repo/b.js',2],['/repo/new.js',3]])
    primed.clear() // actual scope must not be mutable through the returned map
    expect(allocate('/repo/b.js',client)).toBe(2)
    expect(allocate('/repo/new.js',client)).toBe(3)
    expect(() => allocate('/repo/late.js',client)).toThrow('undeclared allocation')
    expect(() => allocate.unstable_primeWebIds(client,paths,'/repo')).toThrow('already sealed or primed')
    expect(allocate('/repo/a.js',client)).toBe(0)
    const recorded = new Map([['/repo/a.js',0],['/repo/b.js',2],['/repo/new.js',3]])
    const proof = allocate.unstable_getWebIdReplayEvidence(client,recorded)
    expect(proof).toMatchObject({ baselineSize:3, tombstones:[1], appendedCount:1,
      referenceSha256:'2'.repeat(64),referenceSource:'3'.repeat(40) })
    expect(proof.ledgerRows.slice(0,3)).toEqual(rows)
    expect(() => allocate.unstable_getWebIdReplayEvidence(client,new Map())).toThrow('scope proof differs')
    expect([...allocate.unstable_sealWebIdEvidence(client,recorded,jest.fn())]).toEqual([...recorded])
  })
  it('unavailable receipt or prior conflict falls back before any state change', () => {
    const allocate = createScopedNumericModuleIdFactory()
    expect(allocate('/repo/b.js',client)).toBe(0) // contradicts reference ID 2
    expect(allocate.unstable_primeWebIds(client,paths,'/repo')).toBeNull()
    expect(allocate('/repo/new.js',client)).toBe(1)
    expect(allocate.unstable_getWebIdReplayEvidence(client,new Map())).toBeNull()
    const unavailable = createScopedNumericModuleIdFactory()
    ;(loader.loadStableNumericReplay as jest.Mock).mockReturnValue(undefined)
    expect(unavailable.unstable_primeWebIds(client,paths,'/repo')).toBeNull()
    expect(unavailable('/repo/new.js',client)).toBe(0)
  })
})
