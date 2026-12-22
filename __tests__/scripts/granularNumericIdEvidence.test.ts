/** @jest-environment node */
const { createScopedNumericModuleIdFactory } = require('../../scripts/lib/scopedModuleIdFactory')
const { describeIds, verifyEmittedFactories } = require('../../scripts/lib/granularNumericIdEvidence')

describe('#5353 sealed numeric evidence without allocator changes', () => {
  const client = { platform: 'web', environment: 'client' }
  const server = { platform: 'web', environment: 'node' }
  const roots = { projectRoot: '/repo', dependencyRoot: '/shared/node_modules' }
  it('covers the whole actual web scope, returns a copy and invalidates on late new IDs only', () => {
    const allocate = createScopedNumericModuleIdFactory()
    const invalidate = jest.fn()
    expect(allocate('/repo/early.js', client)).toBe(0)
    expect(allocate('/repo/a.js', client)).toBe(1)
    expect(allocate('/server.js', server)).toBe(0)
    expect(allocate.unstable_sealWebIdEvidence(client, new Map([['/repo/a.js',1]]), invalidate)).toBeNull()
    const snapshot = allocate.unstable_sealWebIdEvidence(client, new Map([['/repo/early.js',0],['/repo/a.js',1]]), invalidate)
    expect([...snapshot]).toEqual([['/repo/early.js',0],['/repo/a.js',1]])
    snapshot.clear()
    expect(allocate('/repo/early.js',client)).toBe(0)
    expect(allocate('/server2.js',server)).toBe(1)
    expect(invalidate).not.toHaveBeenCalled()
    expect(allocate('/repo/late.js',client)).toBe(2)
    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(allocate('/repo/late.js',client)).toBe(2)
    expect(invalidate).toHaveBeenCalledTimes(1)
  })
  it('preserves opaque stable identities between clone roots and rejects aliases, gaps and unknown relative paths', () => {
    const old = describeIds(new Map([['/repo/a.js',0], ['/repo/node_modules/a.js',1], ['__prelude__',2]]), roots)
    const next = describeIds(new Map([['/else/a.js',0], ['/shared/node_modules/a.js',1], ['__prelude__',2]]),
      { projectRoot: '/else', dependencyRoot: roots.dependencyRoot })
    expect(old).toEqual(next)
    expect(JSON.stringify(old)).not.toContain('/repo')
    expect(() => describeIds(new Map([['/repo/node_modules/a.js',0], ['/shared/node_modules/a.js',1]]),roots)).toThrow()
    expect(() => describeIds(new Map([['/repo/a.js',1]]),roots)).toThrow()
    expect(() => describeIds(new Map([['unknown',0]]),roots)).toThrow()
    expect(() => describeIds(new Map([['/repo/a.js',65536]]),roots)).toThrow()
  })
  it('verifies actual factory IDs and dependency slots, including resolved weak target and separate worker registry', () => {
    const a = { path: '/repo/a.js', output: [{ type:'js/module' }], dependencies:new Map([
      ['weak', { absolutePath:'/repo/weak.js', data:{ name:'weak', data:{ asyncType:'weak' } } }],
    ]) }
    const worker = { path: '/repo/worker.js', output:[{ type:'js/module' }], dependencies:new Map() }
    const fixture = { preModules:[], graph:{ dependencies:new Map([[a.path,a],[worker.path,worker]]) } }
    const ids = new Map([[a.path,0],['/repo/weak.js',1],[worker.path,2]])
    const asset = (modulePaths: string[], source:string) => ({ type:'js', metadata:{ modulePaths },source })
    const main = asset([a.path], '__d(function(){},0,[1]);')
    const copied = asset([a.path,worker.path], '__d(function(){},0,{0:1,paths:{}});__d(function(){},2);')
    expect(verifyEmittedFactories([main,copied],fixture,ids,[worker])).toEqual({ emittedFactoryCount:3,uniqueFactoryCount:2 })
    expect(() => verifyEmittedFactories([main,main],fixture,ids)).toThrow()
    expect(() => verifyEmittedFactories([main,copied,copied],fixture,ids,[worker])).toThrow()
    expect(() => verifyEmittedFactories([main],fixture,ids,[worker])).toThrow()
    expect(() => verifyEmittedFactories([asset([a.path],'__d(function(){},0);')],fixture,ids)).toThrow()
    expect(() => verifyEmittedFactories([asset([a.path],'__d(function(){},0,[2]);')],fixture,ids)).toThrow()
    expect(() => verifyEmittedFactories([asset([a.path],'__d(function(){},2,[1]);')],fixture,ids)).toThrow()
    expect(() => verifyEmittedFactories([asset([a.path],'__d(function(){},0,[]);')],fixture,ids)).toThrow()
    expect(() => verifyEmittedFactories([asset([a.path],'void 0;')],fixture,ids)).toThrow()
  })
})
